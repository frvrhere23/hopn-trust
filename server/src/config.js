import dotenv from 'dotenv';

dotenv.config({ quiet: true });

function int(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n)) throw new Error(`${name} must be a number`);
  return n;
}

const env = process.env.NODE_ENV || 'development';
const isProd = env === 'production';

const jwtSecret = process.env.JWT_SECRET || '';
if (jwtSecret.length < 32) {
  throw new Error('JWT_SECRET must be set and at least 32 characters long (see .env.example)');
}
if (!process.env.MONGODB_URI) {
  throw new Error('MONGODB_URI must be set (see .env.example)');
}

const cookieSameSite = (process.env.COOKIE_SAMESITE || 'strict').toLowerCase();
if (!['strict', 'lax', 'none'].includes(cookieSameSite)) {
  throw new Error('COOKIE_SAMESITE must be strict, lax or none');
}
const cookieSecure = process.env.COOKIE_SECURE ? process.env.COOKIE_SECURE === 'true' : isProd;
if (cookieSameSite === 'none' && !cookieSecure) {
  throw new Error('COOKIE_SAMESITE=none requires COOKIE_SECURE=true');
}

export const config = {
  env,
  isProd,
  port: int('PORT', 5000),
  mongoUri: process.env.MONGODB_URI,
  jwtSecret,
  sessionMinutes: int('SESSION_MINUTES', 60),
  clientOrigins: (process.env.CLIENT_ORIGIN || 'http://localhost:5173')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  cookieSameSite,
  cookieSecure,
  trustProxy: int('TRUST_PROXY', 0),
  clientDist: process.env.CLIENT_DIST || '',
  bcryptRounds: int('BCRYPT_ROUNDS', 12),
  limits: {
    loginPer15Min: int('LOGIN_RATE_MAX', 20),
    signupPerHour: int('SIGNUP_RATE_MAX', 10),
    apiPer15Min: int('API_RATE_MAX', 600),
    maxFailedLogins: int('MAX_FAILED_LOGINS', 5),
    lockMinutes: int('LOCK_MINUTES', 15),
  },
  upload: {
    maxBytes: int('UPLOAD_MAX_BYTES', 1024 * 1024),
    maxRows: int('UPLOAD_MAX_ROWS', 2000),
  },
  seed: {
    enabled: process.env.SEED_DEMO === 'true',
    password: process.env.SEED_PASSWORD || '',
  },
};
