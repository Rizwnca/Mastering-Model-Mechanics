const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');

function requireAuth(req, res, next) {
  const authorization = req.get('authorization') || '';
  const match = authorization.match(/^Bearer\s+(.+)$/i);

  if (!match) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  const secret = process.env.JWT_SECRET;
  if (!secret) {
    return next(new Error('JWT_SECRET is not configured'));
  }

  let payload;
  try {
    payload = jwt.verify(match[1], secret, { algorithms: ['HS256'] });
  } catch {
    return res.status(401).json({ error: 'Invalid or expired authentication token' });
  }

  if (
    typeof payload !== 'object' ||
    payload === null ||
    !Number.isInteger(payload.exp)
  ) {
    return res.status(401).json({ error: 'Invalid authentication token' });
  }

  const userId = payload.sub || payload.id;
  if (!mongoose.isObjectIdOrHexString(userId)) {
    return res.status(401).json({ error: 'Invalid authentication token' });
  }

  req.user = { id: userId.toString() };
  return next();
}

module.exports = requireAuth;