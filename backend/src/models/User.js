const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const User = sequelize.define('User', {
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  name: { type: DataTypes.STRING, allowNull: false },
  email: { type: DataTypes.STRING, allowNull: false, unique: true },
  phone: { type: DataTypes.STRING, allowNull: true },
  password_hash: { type: DataTypes.STRING, allowNull: true },
  profile_image: { type: DataTypes.TEXT, allowNull: true },
  current_latitude: { type: DataTypes.FLOAT, allowNull: true },
  current_longitude: { type: DataTypes.FLOAT, allowNull: true },
  location_updated_at: { type: DataTypes.DATE, allowNull: true },
  website_sync_status: { type: DataTypes.STRING, allowNull: false, defaultValue: 'not_required' },
  website_sync_attempts: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  website_sync_next_attempt_at: { type: DataTypes.DATE, allowNull: true },
  website_sync_locked_until: { type: DataTypes.DATE, allowNull: true },
  website_sync_last_error: { type: DataTypes.STRING(255), allowNull: true },
  website_sync_completed_at: { type: DataTypes.DATE, allowNull: true },
  rating: { type: DataTypes.FLOAT, defaultValue: 5.0 }
}, {
  tableName: 'users',
  timestamps: true,
  defaultScope: {
    attributes: {
      exclude: [
        'website_sync_status',
        'website_sync_attempts',
        'website_sync_next_attempt_at',
        'website_sync_locked_until',
        'website_sync_last_error',
        'website_sync_completed_at',
      ],
    },
  },
});

const websiteSyncFields = [
  'website_sync_status',
  'website_sync_attempts',
  'website_sync_next_attempt_at',
  'website_sync_locked_until',
  'website_sync_last_error',
  'website_sync_completed_at',
];

User.prototype.toJSON = function () {
  const values = { ...this.get({ plain: true }) };
  websiteSyncFields.forEach((field) => delete values[field]);
  return values;
};

module.exports = User;
