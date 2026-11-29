const crypto = require('crypto');

const TOKEN_LIFETIME_SECONDS = 30 * 24 * 60 * 60;
const ephemeralSecret = crypto.randomBytes(32).toString('hex');
let warnedAboutEphemeralSecret = false;

function getSecret() {
  if (process.env.AUTH_TOKEN_SECRET) return process.env.AUTH_TOKEN_SECRET;
  if (!warnedAboutEphemeralSecret) {
    console.warn('AUTH_TOKEN_SECRET is not configured; issued push-registration tokens will be invalid after restart.');
    warnedAboutEphemeralSecret = true;
  }
  return ephemeralSecret;
}

function base64Url(value) {
  return Buffer.from(value).toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function sign(value) {
  return crypto.createHmac('sha256', getSecret()).update(value).digest('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function createAuthToken(userId) {
  const header = base64Url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = base64Url(JSON.stringify({
    sub: String(userId),
    exp: Math.floor(Date.now() / 1000) + TOKEN_LIFETIME_SECONDS
  }));
  const unsignedToken = `${header}.${payload}`;
  return `${unsignedToken}.${sign(unsignedToken)}`;
}

function authenticateToken(req, res, next) {
  const authorization = req.get('authorization') || '';
  const match = authorization.match(/^Bearer ([A-Za-z0-9._-]+)$/);
  if (!match) return res.status(401).json({ success: false, message: 'Authentication required' });

  const [header, payload, providedSignature] = match[1].split('.');
  if (!header || !payload || !providedSignature) {
    return res.status(401).json({ success: false, message: 'Invalid authentication token' });
  }
  const expectedSignature = sign(`${header}.${payload}`);
  const expectedBuffer = Buffer.from(expectedSignature);
  const providedBuffer = Buffer.from(providedSignature);
  if (expectedBuffer.length !== providedBuffer.length || !crypto.timingSafeEqual(expectedBuffer, providedBuffer)) {
    return res.status(401).json({ success: false, message: 'Invalid authentication token' });
  }

  try {
    const tokenPayload = JSON.parse(Buffer.from(payload.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
    const userId = Number(tokenPayload.sub);
    if (!Number.isSafeInteger(userId) || userId < 1 || Number(tokenPayload.exp) <= Math.floor(Date.now() / 1000)) {
      return res.status(401).json({ success: false, message: 'Expired or invalid authentication token' });
    }
    req.authenticatedUserId = userId;
    return next();
  } catch (error) {
    return res.status(401).json({ success: false, message: 'Invalid authentication token' });
  }
}

module.exports = { createAuthToken, authenticateToken };
