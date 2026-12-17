const { ensureUser, findUserByEmail, findUserById, findUserByPhone, getDbReady, getMemoryStore } = require('../utils/helpers');
const { User } = require('../models');
const { createAuthToken } = require('../utils/authTokens');
const { processUserMirrorQueue } = require('../services/userMirrorSync');

function getWebsiteSyncFields() {
  return {
    website_sync_status: 'pending',
    website_sync_attempts: 0,
    website_sync_next_attempt_at: new Date(),
    website_sync_locked_until: null,
    website_sync_last_error: null,
    website_sync_completed_at: null,
  };
}

function serializeUser(user) {
  const safeUser = user.toJSON ? { ...user.toJSON() } : { ...user };
  delete safeUser.password_hash;
  delete safeUser.website_sync_status;
  delete safeUser.website_sync_attempts;
  delete safeUser.website_sync_next_attempt_at;
  delete safeUser.website_sync_locked_until;
  delete safeUser.website_sync_last_error;
  delete safeUser.website_sync_completed_at;
  return safeUser;
}

const userController = {
  async getOrCreateUser(req, res) {
    try {
      const { userName, userEmail } = req.body;
      const user = await ensureUser(userName, userEmail);
      res.json({ success: true, user });
    } catch (error) {
      console.error(error)
      res.status(500).json({ success: false, message: error.message });
    }
  },

  async signup(req, res) {
    try {
      const { name, email, phone, password } = req.body;
      if (typeof name !== 'string' || !name.trim() || !email || typeof password !== 'string' || !password) {
        return res.status(400).json({ success: false, message: 'Name, email and password are required' });
      }

      const normalizedEmail = String(email).trim().toLowerCase();
      const normalizedPhone = phone ? String(phone).trim() : null;
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(normalizedEmail)) {
        return res.status(400).json({ success: false, message: 'Invalid email address' });
      }

      if (String(password).length < 6) {
        return res.status(400).json({ success: false, message: 'Password must be at least 6 characters' });
      }

      if (normalizedPhone) {
        const existingByPhone = await findUserByPhone(normalizedPhone);
        if (existingByPhone) {
          return res.status(409).json({ success: false, message: 'Phone number already in use' });
        }
      }

      const existingUser = await findUserByEmail(normalizedEmail);
      if (existingUser) {
        return res.status(409).json({ success: false, message: 'User already exists' });
      }

      const bcrypt = require('bcryptjs');
      const password_hash = await bcrypt.hash(password, 8);

      if (!getDbReady()) {
        const store = getMemoryStore();
        const newUser = {
          id: store.users.length + 1,
          name: name.trim(),
          email: normalizedEmail,
          phone: normalizedPhone,
          password_hash,
          rating: 5.0,
          ...getWebsiteSyncFields(),
        };
        store.users.push(newUser);
        processUserMirrorQueue().catch((error) => {
          console.error('Could not process VexRide website profile sync queue:', error.message);
        });
        const safeUser = serializeUser(newUser);
        return res.json({ success: true, user: safeUser, accessToken: createAuthToken(safeUser.id), message: 'Account created' });
      }

      const user = await User.create({
        name: name.trim(),
        email: normalizedEmail,
        phone: normalizedPhone,
        password_hash,
        rating: 5.0,
        ...getWebsiteSyncFields(),
      });
      processUserMirrorQueue().catch((error) => {
        console.error('Could not process VexRide website profile sync queue:', error.message);
      });
      const safeUser = serializeUser(user);
      res.json({ success: true, user: safeUser, accessToken: createAuthToken(safeUser.id), message: 'Account created' });
    } catch (error) {
      console.error(error)
      res.status(500).json({ success: false, message: error.message });
    }
  },

  async login(req, res) {
    try {
      const { email, password } = req.body;
      if (!email || !password) {
        return res.status(400).json({ success: false, message: 'Email and password are required' });
      }

      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      const normalizedEmail = String(email).trim().toLowerCase();
      if (!emailRegex.test(normalizedEmail)) {
        return res.status(400).json({ success: false, message: 'Invalid email address' });
      }

      const user = await findUserByEmail(normalizedEmail);
      if (!user) {
        return res.status(404).json({ success: false, message: 'No account found for this email' });
      }

      const bcrypt = require('bcryptjs');
      const match = await bcrypt.compare(password, user.password_hash || '');
      if (!match) {
        return res.status(401).json({ success: false, message: 'Invalid credentials' });
      }

      const safeUser = serializeUser(user);

      res.json({ success: true, user: safeUser, accessToken: createAuthToken(safeUser.id), message: 'Logged in' });
    } catch (error) {
      console.error(error)
      res.status(500).json({ success: false, message: error.message });
    }
  },

  async logout(req, res) {
    try {
      res.json({ success: true, message: 'Logged out successfully' });
    } catch (error) {
      console.error(error)
      res.status(500).json({ success: false, message: error.message });
    }
  },

  async getUserById(req, res) {
    try {
      const { userId } = req.params;
      const user = await findUserById(userId);
      if (!user) {
        return res.status(404).json({ success: false, message: 'User not found' });
      }
      res.json({ success: true, user: serializeUser(user) });
    } catch (error) {
      console.error(error)
      res.status(500).json({ success: false, message: error.message });
    }
  }
};

module.exports = userController;
