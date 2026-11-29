const admin = require('firebase-admin');
const { Op } = require('sequelize');
const { PushToken } = require('../models');
const { getDbReady, getMemoryStore } = require('../utils/helpers');

let firebaseMessaging;
let configurationWarningLogged = false;

function getFirebaseMessaging() {
  if (firebaseMessaging) return firebaseMessaging;
  if (admin.apps.length) {
    firebaseMessaging = admin.messaging();
    return firebaseMessaging;
  }

  const projectId = process.env.FIREBASE_PROJECT_ID;
  const serviceAccountJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  const applicationCredentials = process.env.GOOGLE_APPLICATION_CREDENTIALS;
  if (!projectId || (!serviceAccountJson && !applicationCredentials)) {
    if (!configurationWarningLogged) {
      console.warn('Push notifications are disabled: configure FIREBASE_PROJECT_ID and Firebase Admin credentials.');
      configurationWarningLogged = true;
    }
    return null;
  }

  const credential = serviceAccountJson
    ? admin.credential.cert(JSON.parse(serviceAccountJson))
    : admin.credential.applicationDefault();
  const app = admin.initializeApp({ credential, projectId });
  firebaseMessaging = admin.messaging(app);
  return firebaseMessaging;
}

function getMemoryTokens() {
  const store = getMemoryStore();
  if (!Array.isArray(store.pushTokens)) store.pushTokens = [];
  return store.pushTokens;
}

async function getTokensForUsers(userIds) {
  const uniqueUserIds = [...new Set(userIds.map(Number).filter((id) => Number.isSafeInteger(id) && id > 0))];
  if (!uniqueUserIds.length) return [];
  if (getDbReady()) {
    return PushToken.findAll({ where: { user_id: { [Op.in]: uniqueUserIds } } });
  }
  return getMemoryTokens().filter((token) => uniqueUserIds.includes(Number(token.user_id)));
}

function toPlainToken(token) {
  return token.get ? token.get({ plain: true }) : token;
}

async function removeInvalidTokens(tokens) {
  if (!tokens.length) return;
  if (getDbReady()) {
    await PushToken.destroy({ where: { push_token: { [Op.in]: tokens } } });
    return;
  }
  const invalidTokens = new Set(tokens);
  const memoryTokens = getMemoryTokens();
  for (let index = memoryTokens.length - 1; index >= 0; index -= 1) {
    if (invalidTokens.has(memoryTokens[index].push_token)) memoryTokens.splice(index, 1);
  }
}

async function notifyUsers(userIds, notification) {
  const tokens = await getTokensForUsers(userIds);
  if (!tokens.length) return { sent: 0, failed: 0 };
  const messaging = getFirebaseMessaging();
  if (!messaging) return { sent: 0, failed: tokens.length, disabled: true };

  const payloadData = {
    type: String(notification.type),
    title: String(notification.title),
    body: String(notification.body),
    url: String(notification.url || '/')
  };
  Object.entries(notification.data || {}).forEach(([key, value]) => {
    if (value !== undefined && value !== null) payloadData[key] = String(value);
  });
  const tokenRecords = tokens.map(toPlainToken);
  let successCount = 0;
  let failureCount = 0;
  const invalidTokens = [];

  for (let offset = 0; offset < tokenRecords.length; offset += 500) {
    const batch = tokenRecords.slice(offset, offset + 500);
    try {
      const result = await messaging.sendEachForMulticast({
        tokens: batch.map((token) => token.push_token),
        data: payloadData,
        android: {
          priority: 'high',
          notification: {
            title: payloadData.title,
            body: payloadData.body,
            channelId: 'default'
          }
        },
        apns: {
          headers: { 'apns-priority': '10' },
          payload: { aps: { alert: { title: payloadData.title, body: payloadData.body }, sound: 'default' } }
        },
        webpush: { headers: { TTL: '86400', Urgency: 'high' } }
      });
      successCount += result.successCount;
      failureCount += result.failureCount;
      result.responses.forEach((response, index) => {
        if (response.success) return;
        if (response.error?.code === 'messaging/registration-token-not-registered') {
          invalidTokens.push(batch[index].push_token);
        } else {
          console.error('Push delivery failed:', {
            userId: batch[index].user_id,
            code: response.error?.code,
            message: response.error?.message
          });
        }
      });
    } catch (error) {
      failureCount += batch.length;
      console.error('Push batch delivery failed:', error.message);
    }
  }

  await removeInvalidTokens(invalidTokens);
  return { sent: successCount, failed: failureCount };
}

async function notifyAllUsersExcept(excludedUserIds, notification) {
  const excluded = new Set(excludedUserIds.map(Number));
  const userIds = getDbReady()
    ? (await PushToken.findAll({ attributes: ['user_id'], group: ['user_id'] })).map((token) => Number(token.user_id))
    : [...new Set(getMemoryTokens().map((token) => Number(token.user_id)))];
  return notifyUsers(userIds.filter((userId) => !excluded.has(userId)), notification);
}

function dispatchPush(userIds, notification) {
  notifyUsers(userIds, notification).catch((error) => {
    console.error(`Could not deliver ${notification.type} push notification:`, error.message);
  });
}

module.exports = { notifyUsers, notifyAllUsersExcept, dispatchPush, getMemoryTokens };
