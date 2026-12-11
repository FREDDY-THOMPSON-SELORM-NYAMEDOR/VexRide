const { Op } = require('sequelize');
const { User } = require('../models');
const sequelize = require('../config/database');
const { getDbReady, getMemoryStore } = require('../utils/helpers');

const RETRY_BASE_MS = 30 * 1000;
const RETRY_MAX_MS = 6 * 60 * 60 * 1000;
const LOCK_TIMEOUT_MS = 30 * 1000;
const REQUEST_TIMEOUT_MS = 10 * 1000;
const POLL_INTERVAL_MS = 15 * 1000;

function buildUserMirrorPayload(user) {
  return {
    vexRideUserId: String(user.id),
    name: user.name,
    email: user.email,
    phone: user.phone || null,
  };
}

function createUserMirrorSyncWorker({
  userModel = User,
  db = sequelize,
  isDatabaseReady = getDbReady,
  memoryStore = getMemoryStore,
  fetchImpl = global.fetch,
  env = process.env,
  logger = console,
  now = () => new Date(),
} = {}) {
  let interval = null;
  let processing = false;
  let warnedMissingConfig = false;

  function getConfiguration() {
    const url = env.AB_USER_SYNC_URL;
    const secret = env.AB_USER_SYNC_SECRET;
    if (!url || !secret || secret.length < 32) return null;
    return { url, secret };
  }

  async function claimDatabaseUser(timestamp) {
    const transaction = await db.transaction();
    try {
      const user = await userModel.unscoped().findOne({
        where: {
          website_sync_status: 'pending',
          website_sync_next_attempt_at: { [Op.lte]: timestamp },
          [Op.or]: [
            { website_sync_locked_until: null },
            { website_sync_locked_until: { [Op.lt]: timestamp } },
          ],
        },
        order: [['website_sync_next_attempt_at', 'ASC']],
        transaction,
        lock: transaction.LOCK.UPDATE,
        skipLocked: true,
      });

      if (!user) {
        await transaction.commit();
        return null;
      }

      const attempts = Number(user.website_sync_attempts || 0) + 1;
      await user.update({
        website_sync_attempts: attempts,
        website_sync_locked_until: new Date(timestamp.getTime() + LOCK_TIMEOUT_MS),
      }, { transaction });
      const payload = buildUserMirrorPayload(user);
      await transaction.commit();
      return { userId: user.id, attempts, payload };
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  }

  function claimMemoryUser(timestamp) {
    const store = memoryStore();
    const user = (store.users || []).find((entry) => (
      entry.website_sync_status === 'pending'
      && new Date(entry.website_sync_next_attempt_at || 0) <= timestamp
      && (!entry.website_sync_locked_until || new Date(entry.website_sync_locked_until) <= timestamp)
    ));
    if (!user) return null;

    user.website_sync_attempts = Number(user.website_sync_attempts || 0) + 1;
    user.website_sync_locked_until = new Date(timestamp.getTime() + LOCK_TIMEOUT_MS);
    return { userId: user.id, attempts: user.website_sync_attempts, payload: buildUserMirrorPayload(user) };
  }

  async function updateUser(userId, values) {
    if (isDatabaseReady()) {
      await userModel.update(values, { where: { id: userId } });
      return;
    }

    const user = (memoryStore().users || []).find((entry) => Number(entry.id) === Number(userId));
    if (user) Object.assign(user, values);
  }

  async function processOne(configuration) {
    const timestamp = now();
    const claimed = isDatabaseReady()
      ? await claimDatabaseUser(timestamp)
      : claimMemoryUser(timestamp);
    if (!claimed) return false;

    try {
      const response = await fetchImpl(configuration.url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-vexride-sync-secret': configuration.secret,
        },
        body: JSON.stringify(claimed.payload),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (!response.ok) throw new Error(`Website sync returned HTTP ${response.status}`);

      await updateUser(claimed.userId, {
        website_sync_status: 'complete',
        website_sync_locked_until: null,
        website_sync_last_error: null,
        website_sync_completed_at: now(),
      });
    } catch (error) {
      const retryDelay = Math.min(RETRY_BASE_MS * (2 ** Math.min(claimed.attempts - 1, 10)), RETRY_MAX_MS);
      await updateUser(claimed.userId, {
        website_sync_status: 'pending',
        website_sync_locked_until: null,
        website_sync_next_attempt_at: new Date(now().getTime() + retryDelay),
        website_sync_last_error: String(error.message || 'Website sync failed').slice(0, 255),
      });
      logger.error(
        `VexRide website profile sync failed for user ${claimed.userId} (attempt ${claimed.attempts}); retry scheduled in ${retryDelay}ms: ${error.message}`
      );
    }

    return true;
  }

  async function processPending(limit = 10) {
    if (processing) return;
    processing = true;
    try {
      const configuration = getConfiguration();
      if (!configuration) {
        if (!warnedMissingConfig) {
          logger.warn('VexRide website profile sync is paused: configure AB_USER_SYNC_URL and a 32-character AB_USER_SYNC_SECRET.');
          warnedMissingConfig = true;
        }
        return;
      }

      for (let count = 0; count < limit; count += 1) {
        const foundUser = await processOne(configuration);
        if (!foundUser) break;
      }
    } finally {
      processing = false;
    }
  }

  function start() {
    if (interval) return;
    processPending().catch((error) => logger.error('VexRide website profile sync worker failed:', error.message));
    interval = setInterval(() => {
      processPending().catch((error) => logger.error('VexRide website profile sync worker failed:', error.message));
    }, POLL_INTERVAL_MS);
    interval.unref?.();
  }

  return { start, processPending };
}

const userMirrorSyncWorker = createUserMirrorSyncWorker();

module.exports = {
  buildUserMirrorPayload,
  createUserMirrorSyncWorker,
  processUserMirrorQueue: (...args) => userMirrorSyncWorker.processPending(...args),
  startUserMirrorSync: () => {
    userMirrorSyncWorker.start();
    return userMirrorSyncWorker;
  },
};
