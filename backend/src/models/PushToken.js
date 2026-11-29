const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const PushToken = sequelize.define('PushToken', {
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  user_id: { type: DataTypes.INTEGER, allowNull: false },
  device_id: { type: DataTypes.STRING(128), allowNull: false },
  push_token: { type: DataTypes.TEXT, allowNull: false, unique: true },
  platform: {
    type: DataTypes.STRING(16),
    allowNull: false,
    validate: { isIn: [['android', 'ios', 'web']] }
  },
  last_active: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW }
}, {
  tableName: 'push_tokens',
  timestamps: true,
  indexes: [{ unique: true, fields: ['user_id', 'device_id'] }]
});

module.exports = PushToken;
