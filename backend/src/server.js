require('dotenv').config();
const express = require('express');
const cors = require('cors');
const axios = require('axios');
const http = require('http');
const { Server } = require('socket.io');
const sequelize = require('./config/database');
const { User, RideRequest, Match, ChatMessage, Payment, Group, GroupMember, ConnectionRequest } = require('./models');
const { setDbReady, setMemoryStore, getMemoryStore, getDbReady } = require('./utils/helpers');
const { formatNominatimPlace, sortBySpecificity } = require('./utils/places');
const { startUserMirrorSync } = require('./services/userMirrorSync');
const { dispatchPush } = require('./services/pushNotifications');
const { authenticateToken } = require('./utils/authTokens');
const {
  canAccessGroupChat,
  resolveChatRoomContext,
  persistAndBroadcastChatMessage,
  markChatMessageSeen,
  getGroupChatHistory,
  getMatchChatHistory,
  getUnreadMessagesForUser
} = require('./services/chatService');

// Controllers
const userController = require('./controllers/userController');
const { rideController, setIO: setRideIO, expireUnmatchedRequests } = require('./controllers/rideController');
const { matchController, setIO: setMatchIO } = require('./controllers/matchController');
const { paymentController, setIO: setPaymentIO } = require('./controllers/paymentController');
const { groupController, setIO: setGroupIO } = require('./controllers/groupController');
const { pushNotificationController } = require('./controllers/pushNotificationController');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

app.use(cors());
app.use(express.json());

// Initialize Socket.io for all controllers
setRideIO(io);
setMatchIO(io);
setPaymentIO(io);
setGroupIO(io);

// Socket.io connection handler
io.on('connection', (socket) => {
  socket.on('joinUser', (userId, acknowledge) => {
    const numericUserId = Number(userId);
    if (!numericUserId) {
      acknowledge?.({ success: false });
      return;
    }
    if (socket.data.userId && socket.data.userId !== numericUserId) socket.leave(`user:${socket.data.userId}`);
    socket.data.userId = numericUserId;
    socket.join(`user:${numericUserId}`);
    acknowledge?.({ success: true, userId: numericUserId });
  });

  socket.on('leaveUser', (userId) => {
    const numericUserId = Number(userId);
    if (!numericUserId || socket.data.userId !== numericUserId) return;
    socket.leave(`user:${numericUserId}`);
    socket.data.userId = null;
  });

  socket.on('joinChat', async ({ matchId, rideRequestId, userId } = {}, acknowledge) => {
    try {
      const effectiveUserId = Number(socket.data.userId || userId);
      if (!effectiveUserId) {
        acknowledge?.({ success: false });
        return;
      }
      if (!socket.data.userId) {
        socket.data.userId = effectiveUserId;
        socket.join(`user:${effectiveUserId}`);
      }
      const context = await resolveChatRoomContext({ matchId, rideRequestId, userId: effectiveUserId });
      if (!context) {
        acknowledge?.({ success: false });
        return;
      }
      socket.join(context.roomName);
      acknowledge?.({
        success: true,
        matchId: context.matchId,
        rideRequestId: context.rideRequestId,
        roomId: context.roomId
      });
    } catch (error) {
      console.error('Error joining chat room:', error);
      acknowledge?.({ success: false });
    }
  });

  socket.on('sendChatMessage', async ({ matchId, rideRequestId, message, userId, clientTempId } = {}, acknowledge) => {
    try {
      const senderId = Number(socket.data.userId || userId);
      if (!senderId) {
        acknowledge?.({ success: false, message: 'User session is required to send messages' });
        return;
      }
      if (socket.data.userId && userId && Number(socket.data.userId) !== Number(userId)) {
        acknowledge?.({ success: false, message: 'Sender mismatch' });
        return;
      }
      if (!socket.data.userId) {
        socket.data.userId = senderId;
        socket.join(`user:${senderId}`);
      }
      const result = await persistAndBroadcastChatMessage({
        io,
        matchId,
        rideRequestId,
        senderId,
        message,
        clientTempId
      });
      acknowledge?.(result);
    } catch (error) {
      console.error('Error sending chat message:', error);
      acknowledge?.({ success: false, message: error.message || 'Could not send message' });
    }
  });

  socket.on('messageSeen', async ({ matchId, messageId, userId } = {}) => {
    try {
      const effectiveUserId = Number(socket.data.userId || userId);
      if (!messageId || !effectiveUserId) return;
      await markChatMessageSeen({ io, messageId, matchId, userId: effectiveUserId });
    } catch (error) {
      console.error('Error marking socket message seen:', error);
    }
  });

  socket.on('typing:start', async ({ matchId, rideRequestId, userId } = {}) => {
    const senderId = Number(socket.data.userId || userId);
    if ((!matchId && !rideRequestId) || !senderId) return;
    const context = await resolveChatRoomContext({ matchId, rideRequestId, userId: senderId });
    if (!context) return;
    socket.to(context.roomName).emit('onTypingStart', {
      matchId: context.matchId,
      rideRequestId: context.rideRequestId,
      userId: senderId
    });
  });

  socket.on('typing:stop', async ({ matchId, rideRequestId, userId } = {}) => {
    const senderId = Number(socket.data.userId || userId);
    if ((!matchId && !rideRequestId) || !senderId) return;
    const context = await resolveChatRoomContext({ matchId, rideRequestId, userId: senderId });
    if (!context) return;
    socket.to(context.roomName).emit('onTypingStop', {
      matchId: context.matchId,
      rideRequestId: context.rideRequestId,
      userId: senderId
    });
  });
});

app.get('/match/:matchId/chat', async (req, res) => {
  try {
    const matchId = Number(req.params.matchId);
    const userId = req.query.userId ? Number(req.query.userId) : null;
    if (!matchId) {
      return res.status(400).json({ success: false, message: 'matchId is required' });
    }

    const history = await getMatchChatHistory(matchId, userId);
    if (history.forbidden) {
      return res.status(403).json({ success: false, message: 'You are not a rider in this chat' });
    }

    res.json({ success: true, ...history });
  } catch (error) {
    console.error('Error loading chat messages:', error);
    res.status(500).json({ success: false, message: error.message });
  }
});

app.post('/match/:matchId/chat', async (req, res) => {
  try {
    const matchId = Number(req.params.matchId);
    const userId = Number(req.body?.userId);
    const { message, clientTempId } = req.body || {};
    if (!matchId || !userId) {
      return res.status(400).json({ success: false, message: 'matchId and userId are required' });
    }
    const result = await persistAndBroadcastChatMessage({
      io,
      matchId,
      senderId: userId,
      message,
      clientTempId
    });
    if (!result.success) {
      return res.status(result.status || 400).json({ success: false, message: result.message });
    }
    res.status(201).json(result);
  } catch (error) {
    console.error('Error sending match chat message:', error);
    res.status(500).json({ success: false, message: error.message });
  }
});

app.get('/api/requests/:id/chat', async (req, res) => {
  try {
    const rideRequestId = Number(req.params.id);
    const userId = Number(req.query.userId);
    if (!rideRequestId || !userId) return res.status(400).json({ success: false, message: 'rideRequestId and userId are required' });
    if (!await canAccessGroupChat(rideRequestId, userId)) return res.status(403).json({ success: false, message: 'You are not an active rider in this group' });

    const history = await getGroupChatHistory(rideRequestId, userId);
    res.json({ success: true, ...history });
  } catch (error) {
    console.error('Error loading group chat messages:', error);
    res.status(500).json({ success: false, message: error.message });
  }
});

app.post('/api/requests/:id/chat', async (req, res) => {
  try {
    const rideRequestId = Number(req.params.id);
    const userId = Number(req.body?.userId);
    const { message, matchId, clientTempId } = req.body || {};
    if (!rideRequestId || !userId) {
      return res.status(400).json({ success: false, message: 'rideRequestId and userId are required' });
    }
    const result = await persistAndBroadcastChatMessage({
      io,
      matchId,
      rideRequestId,
      senderId: userId,
      message,
      clientTempId
    });
    if (!result.success) {
      return res.status(result.status || 400).json({ success: false, message: result.message });
    }
    res.status(201).json(result);
  } catch (error) {
    console.error('Error sending group chat message:', error);
    res.status(500).json({ success: false, message: error.message });
  }
});

app.patch('/messages/:messageId/seen', async (req, res) => {
  try {
    const messageId = Number(req.params.messageId);
    const userId = Number(req.body?.userId);
    if (!messageId || !userId) return res.status(400).json({ success: false, message: 'messageId and userId are required' });

    const result = await markChatMessageSeen({ io, messageId, userId });
    if (!result.found) {
      return res.status(404).json({ success: false, message: 'Message not found' });
    }

    res.json({ success: true, messageId: result.messageId, seen: result.seen, seenBy: result.seenBy });
  } catch (error) {
    console.error('Error marking message seen:', error);
    res.status(500).json({ success: false, message: error.message });
  }
});

app.get('/messages/unread/:userId', async (req, res) => {
  try {
    const userId = Number(req.params.userId);
    if (!userId) return res.status(400).json({ success: false, message: 'userId is required' });

    const unread = await getUnreadMessagesForUser(userId);
    res.json({ success: true, ...unread });
  } catch (error) {
    console.error('Error loading unread messages:', error);
    res.status(500).json({ success: false, message: error.message });
  }
});

app.get('/places/search', async (req, res) => {
  const query = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  if (query.length < 2) return res.json({ success: true, locations: [] });

  const proximityLat = Number(req.query.lat);
  const proximityLon = Number(req.query.lon);
  const hasProximity = Number.isFinite(proximityLat) && Number.isFinite(proximityLon);
  const params = {
    q: `${query}, Ghana`,
    format: 'jsonv2',
    addressdetails: 1,
    namedetails: 1,
    countrycodes: 'gh',
    limit: 10
  };
  if (hasProximity) {
    const delta = 0.25;
    params.viewbox = `${proximityLon - delta},${proximityLat + delta},${proximityLon + delta},${proximityLat - delta}`;
    params.bounded = 0;
  }

  try {
    const response = await axios.get('https://nominatim.openstreetmap.org/search', {
      params,
      headers: { 'User-Agent': 'VexRide/1.0 location search' },
      timeout: 5000
    });
    const formatted = sortBySpecificity(
      (response.data || []).map((place) => formatNominatimPlace(place))
    );
    const specificOnly = formatted.filter((place) => !place.isBroadCityOnly);
    const locations = (specificOnly.length > 0 ? specificOnly : formatted).slice(0, 7);
    res.json({ success: true, locations });
  } catch (error) {
    console.error('Location search failed:', error.message);
    res.status(502).json({ success: false, message: 'Location search is temporarily unavailable.' });
  }
});

app.get('/places/reverse', async (req, res) => {
  const latitude = Number(req.query.lat);
  const longitude = Number(req.query.lon);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return res.status(400).json({ success: false, message: 'Valid latitude and longitude are required.' });
  }

  try {
    const response = await axios.get('https://nominatim.openstreetmap.org/reverse', {
      params: { lat: latitude, lon: longitude, format: 'jsonv2', addressdetails: 1, namedetails: 1, zoom: 18 },
      headers: { 'User-Agent': 'VexRide/1.0 location search' },
      timeout: 5000
    });
    const formatted = formatNominatimPlace(response.data || {}, { lat: latitude, lon: longitude, isReverse: true });
    res.json({
      success: true,
      location: {
        ...formatted,
        latitude,
        longitude,
        lat: latitude,
        lon: longitude
      }
    });
  } catch (error) {
    console.error('Reverse location search failed:', error.message);
    res.status(502).json({ success: false, message: 'Could not identify the selected location.' });
  }
});

app.get('/places/ip', async (req, res) => {
  try {
    const forwardedFor = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    const clientIp = forwardedFor || req.socket.remoteAddress;
    const isLocalIp = !clientIp || clientIp.includes('127.0.0.1') || clientIp.includes('::1');
    const lookupUrl = !isLocalIp
      ? `https://ipapi.co/${clientIp}/json/`
      : 'https://ipapi.co/json/';
    const response = await axios.get(lookupUrl, { timeout: 5000 });
    const location = response.data || {};
    if (!Number.isFinite(Number(location.latitude)) || !Number.isFinite(Number(location.longitude))) {
      return res.status(404).json({ success: false, message: 'Could not determine approximate location.' });
    }
    const cityLabel = [location.city, location.region].filter(Boolean).join(', ');
    res.json({ success: true, location: {
      lat: Number(location.latitude),
      lon: Number(location.longitude),
      latitude: Number(location.latitude),
      longitude: Number(location.longitude),
      city: location.city || null,
      region: location.region || null,
      country: location.country_name || null,
      isApproximate: true,
      source: 'ip',
      label: cityLabel ? `${cityLabel} (approx. area)` : 'Approximate current area'
    } });
  } catch (error) {
    console.error('GeoIP lookup failed:', error.message);
    res.status(502).json({ success: false, message: 'Approximate location is unavailable.' });
  }
});

// Health check
app.get('/health', (_req, res) => {
  res.json({ success: true, message: 'VEX backend is running' });
});

// User routes 
app.post('/auth/signup', userController.signup);
app.post('/auth/login', userController.login);
app.post('/auth/logout', userController.logout);
app.post('/user/getOrCreate', userController.getOrCreateUser);
app.get('/user/:userId', userController.getUserById);

// Ride routes
app.post('/findRide', rideController.findRide);
app.get('/api/marketplace', rideController.marketplace);
app.post('/api/connections', rideController.sendConnectionRequest);
app.get('/api/connections', rideController.listConnectionRequests);
app.patch('/api/connections/:id', rideController.updateConnectionRequest);
app.post('/api/push-tokens', authenticateToken, pushNotificationController.registerToken);
app.delete('/api/push-tokens', authenticateToken, pushNotificationController.removeToken);
app.post('/api/system-notifications', pushNotificationController.sendSystemUpdate);
app.post('/cancelRide', rideController.cancelRide);
app.get('/api/requests', rideController.listRequests);
app.get('/api/requests/:id', rideController.getRequest);
app.get('/api/requests/:id/live', rideController.getGroupLiveLocation);
app.patch('/api/requests/:id', rideController.updateRequestStatus);
app.post('/api/requests/:id/confirm', rideController.confirmGroupMatch);
app.post('/location/update', rideController.updateLocation);
app.get('/match/:matchId/live', rideController.getMatchLiveState);

// Match routes
app.post('/confirmMatch', matchController.confirmMatch);
app.post('/confirmRideCompleted', matchController.confirmRideCompleted);
app.post('/updatePaymentStatus', matchController.updatePaymentStatus);
app.get('/activeRides/:userId', matchController.getActiveRides);

// Payment routes
app.post('/processPayment', paymentController.processPayment);
app.post('/transaction/initialize', paymentController.processPayment);
app.get('/verifyPayment/:reference', paymentController.verifyPayment);
app.get('/transaction/verify/:reference', paymentController.verifyPayment);
app.get('/paystack/callback', paymentController.paystackCallback);

// Group routes
app.post('/createGroup', groupController.createGroup);
app.get('/browseGroups', groupController.browseGroups);
app.post('/joinGroup', groupController.joinGroup);
app.post('/bookGroupRide', groupController.bookGroupRide);

app.post('/reset-app-data', async (req, res) => {
  if (!process.env.CLEARDATAKEY || req.body?.key !== process.env.CLEARDATAKEY) {
    return res.status(403).json({ success: false, message: 'Forbidden' });
  }
  try {
    const dbReady = getDbReady();
    const memoryStore = getMemoryStore();

    if (dbReady) {
      await sequelize.query('TRUNCATE TABLE chat_messages, payments, push_tokens, connection_requests, matches, ride_requests, group_members, groups RESTART IDENTITY CASCADE;');
    } else {
      memoryStore.rideRequests = [];
      memoryStore.matches = [];
      memoryStore.chatMessages = [];
      memoryStore.payments = [];
      memoryStore.groups = [];
      memoryStore.groupMembers = [];
      memoryStore.connectionRequests = [];
      memoryStore.pushTokens = [];
    }

    res.json({ success: true, message: 'App data cleared' });
  } catch (error) {
    console.error('Error resetting app data:', error);
    res.status(500).json({ success: false, message: error.message });
  }
});

// Database initialization and seeding
async function seedData() {
  const userCount = await User.count();
  if (userCount === 0) {
    await User.bulkCreate([
      { name: 'Mia', email: 'mia@vex.app', rating: 4.9 },
      { name: 'Tunde', email: 'tunde@vex.app', rating: 4.7 },
      { name: 'Demo Rider', email: 'demo@vex.app', rating: 5.0 }
    ]);
  }
}

async function init() {
  try {
    await sequelize.authenticate();
    await sequelize.sync({ alter: true });
    await sequelize.query('ALTER TABLE "chat_messages" ALTER COLUMN "match_id" DROP NOT NULL');
    setDbReady(true);
    console.log('Database connected');
    await seedData();
  } catch (error) {
    console.log('Database unavailable, using in-memory fallback:', error.message);
    // Initialize memory store for fallback
    setMemoryStore({
      users: [],
      rideRequests: [],
      matches: [],
      chatMessages: [],
      payments: [],
      groups: [],
      groupMembers: [],
      connectionRequests: [],
      pushTokens: []
    });
  }

  startUserMirrorSync();

  const expireRequests = () => {
    expireUnmatchedRequests().catch((error) => console.error('Error expiring unmatched ride requests:', error));
  };
  expireRequests();
  setInterval(expireRequests, 60 * 1000).unref();

  const port = process.env.PORT || 4000;
  server.listen(port, () => console.log(`VEX backend listening on ${port}`));
}

init();
module.exports = { app, server, io };


