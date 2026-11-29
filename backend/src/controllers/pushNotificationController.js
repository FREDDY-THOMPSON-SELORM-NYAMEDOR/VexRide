const crypto = require('crypto');
const { Op } = require('sequelize');
const { PushToken, User } = require('../models');
const { getDbReady, getMemoryStore } = require('../utils/helpers');
const { notifyAllUsersExcept, notifyUsers, getMemoryTokens } = require('../services/pushNotifications');

async function userExists(userId) {
  if (getDbReady()) return Boolean(await User.findByPk(userId));
  return getMemoryStore().users.some((user) => Number(user.id) === userId);
}

const pushNotificationController = {
  async registerToken(req, res) {
    try {
      const userId = Number(req.body.userId);
      if (userId !== req.authenticatedUserId) {
        return res.status(403).json({ success: false, message: 'Cannot register a device for another user' });
      }
      const deviceId = typeof req.body.deviceId === 'string' ? req.body.deviceId.trim() : '';
      const token = typeof req.body.token === 'string' ? req.body.token.trim() : '';
      const platform = req.body.platform;
      if (!Number.isSafeInteger(userId) || userId < 1 || !deviceId || deviceId.length > 128 ||
        !token || token.length > 8192 || !['android', 'ios', 'web'].includes(platform)) {
        return res.status(400).json({ success: false, message: 'Valid userId, deviceId, token, and platform are required' });
      }
      if (!await userExists(userId)) return res.status(404).json({ success: false, message: 'User not found' });

      const values = { user_id: userId, device_id: deviceId, push_token: token, platform, last_active: new Date() };
      if (getDbReady()) {
        const existing = await PushToken.findOne({
          where: { [Op.or]: [{ push_token: token }, { user_id: userId, device_id: deviceId }] }
        });
        if (existing) await existing.update(values);
        else await PushToken.create(values);
      } else {
        const tokens = getMemoryTokens();
        const existing = tokens.find((entry) =>
          entry.push_token === token || (Number(entry.user_id) === userId && entry.device_id === deviceId)
        );
        if (existing) Object.assign(existing, values, { updatedAt: new Date() });
        else tokens.push({ id: tokens.length + 1, ...values, createdAt: new Date(), updatedAt: new Date() });
      }
      return res.json({ success: true });
    } catch (error) {
      console.error('Error registering push token:', error);
      return res.status(500).json({ success: false, message: error.message });
    }
  },

  async removeToken(req, res) {
    try {
      const userId = Number(req.body.userId);
      if (userId !== req.authenticatedUserId) {
        return res.status(403).json({ success: false, message: 'Cannot remove another user’s device' });
      }
      const deviceId = typeof req.body.deviceId === 'string' ? req.body.deviceId.trim() : '';
      if (!Number.isSafeInteger(userId) || userId < 1 || !deviceId) {
        return res.status(400).json({ success: false, message: 'Valid userId and deviceId are required' });
      }
      if (getDbReady()) await PushToken.destroy({ where: { user_id: userId, device_id: deviceId } });
      else {
        const tokens = getMemoryTokens();
        for (let index = tokens.length - 1; index >= 0; index -= 1) {
          if (Number(tokens[index].user_id) === userId && tokens[index].device_id === deviceId) tokens.splice(index, 1);
        }
      }
      return res.json({ success: true });
    } catch (error) {
      console.error('Error removing push token:', error);
      return res.status(500).json({ success: false, message: error.message });
    }
  },

  async sendSystemUpdate(req, res) {
    const configuredKey = process.env.SYSTEM_NOTIFICATION_SECRET;
    const providedKey = req.get('x-system-notification-key') || '';
    if (!configuredKey) {
      return res.status(503).json({ success: false, message: 'System notifications are not configured' });
    }
    const expectedBuffer = Buffer.from(configuredKey);
    const providedBuffer = Buffer.from(providedKey);
    if (expectedBuffer.length !== providedBuffer.length || !crypto.timingSafeEqual(expectedBuffer, providedBuffer)) {
      return res.status(403).json({ success: false, message: 'Not authorized to send system notifications' });
    }
    const { title, body, url = '/', userIds } = req.body;
    if (typeof title !== 'string' || !title.trim() || title.length > 120 ||
      typeof body !== 'string' || !body.trim() || body.length > 500 ||
      typeof url !== 'string' || !url.startsWith('/') || url.startsWith('//') ||
      (userIds !== undefined && (!Array.isArray(userIds) || userIds.some((id) => !Number.isSafeInteger(Number(id)) || Number(id) < 1)))) {
      return res.status(400).json({ success: false, message: 'Valid title, body, app-relative url, and optional userIds are required' });
    }
    try {
      const result = userIds
        ? await notifyUsers(userIds, { type: 'systemUpdate', title: title.trim(), body: body.trim(), url })
        : await notifyAllUsersExcept([], { type: 'systemUpdate', title: title.trim(), body: body.trim(), url });
      return res.json({ success: true, ...result });
    } catch (error) {
      console.error('Error sending system notification:', error);
      return res.status(500).json({ success: false, message: error.message });
    }
  }
};

module.exports = { pushNotificationController };
