import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { Session, User } from '../models.js';
import { HttpError, asyncHandler } from '../util/http.js';

export const COOKIE_NAME = 'hopn_session';

export function cookieOptions() {
  return {
    httpOnly: true, // not readable from JavaScript, so XSS cannot steal the session
    secure: config.cookieSecure,
    sameSite: config.cookieSameSite,
    path: '/',
    maxAge: config.sessionMinutes * 60_000,
  };
}

/**
 * Authenticates every request against the database, not just the token:
 *  1. JWT signature and expiry are valid (HS256 only),
 *  2. the session row still exists (logout / deactivation delete it),
 *  3. the user still exists and is active, and the role is read fresh from the database.
 * The organisation id used by every query comes from here, never from the request body.
 */
export const authenticate = asyncHandler(async (req, _res, next) => {
  const token = req.cookies?.[COOKIE_NAME];
  if (!token) throw new HttpError(401, 'Not authenticated');

  let payload;
  try {
    payload = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] });
  } catch {
    throw new HttpError(401, 'Session expired');
  }

  const session = await Session.findOne({ jti: payload.jti, userId: payload.sub }).lean();
  // The TTL index only cleans up old rows (it runs about once a minute), so expiry is checked here as well.
  if (!session || session.expiresAt <= new Date()) throw new HttpError(401, 'Session expired');

  const user = await User.findById(payload.sub).lean();
  if (!user || !user.active || String(user.orgId) !== String(session.orgId)) {
    throw new HttpError(401, 'Not authenticated');
  }

  req.user = {
    id: user._id,
    _id: user._id,
    orgId: user.orgId,
    email: user.email,
    role: user.role,
    mustChangePassword: user.mustChangePassword,
  };
  req.sessionJti = payload.jti;
  next();
});

/** Blocks all business endpoints until a user with a temporary password has chosen their own. */
export function requirePasswordChanged(req, _res, next) {
  if (req.user?.mustChangePassword) {
    return next(new HttpError(403, 'Password change required'));
  }
  next();
}

/** Role check enforced on the server. The UI hiding a button is only a convenience. */
export const requireRole =
  (...roles) =>
  (req, _res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return next(new HttpError(403, 'You do not have permission to do this'));
    }
    next();
  };

/**
 * CSRF defence for cookie auth, on top of SameSite:
 *  - state-changing requests must carry a custom header (browsers cannot add it cross-origin
 *    without a CORS preflight, which only allowed origins pass), and
 *  - if an Origin header is present it must be an allowed origin.
 */
export function csrfGuard(req, _res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (req.get('x-requested-with') !== 'hopn-web') {
    return next(new HttpError(403, 'Missing request header'));
  }
  const origin = req.get('origin');
  if (origin && !config.clientOrigins.includes(origin)) {
    return next(new HttpError(403, 'Origin not allowed'));
  }
  next();
}
