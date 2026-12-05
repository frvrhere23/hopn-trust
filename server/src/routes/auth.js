import { Router } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { config } from '../config.js';
import { Organisation, Session, Settings, User } from '../models.js';
import { COOKIE_NAME, authenticate, cookieOptions } from '../middleware/auth.js';
import { audit } from '../services/audit.js';
import { HttpError, asyncHandler, parse } from '../util/http.js';

const router = Router();

const email = z.string().trim().toLowerCase().max(254).pipe(z.email());
// bcrypt only uses the first 72 bytes, so longer passwords are rejected instead of silently truncated.
const password = z
  .string()
  .min(10, 'Password must be at least 10 characters')
  .refine((v) => Buffer.byteLength(v, 'utf8') <= 72, 'Password must be at most 72 bytes');

const loginLimiter = rateLimit({
  windowMs: 15 * 60_000,
  limit: config.limits.loginPer15Min,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many attempts, please try again later' },
});
const signupLimiter = rateLimit({
  windowMs: 60 * 60_000,
  limit: config.limits.signupPerHour,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many sign-ups from this address, please try again later' },
});

// Compared against when the email is unknown, so response time does not reveal which emails exist.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', config.bcryptRounds);

export const hashPassword = (plain) => bcrypt.hash(plain, config.bcryptRounds);

async function startSession(res, user) {
  const jti = crypto.randomUUID();
  await Session.create({
    jti,
    userId: user._id,
    orgId: user.orgId,
    expiresAt: new Date(Date.now() + config.sessionMinutes * 60_000),
  });
  const token = jwt.sign({ sub: String(user._id), jti }, config.jwtSecret, {
    algorithm: 'HS256',
    expiresIn: config.sessionMinutes * 60,
  });
  res.cookie(COOKIE_NAME, token, cookieOptions());
}

async function publicUser(user) {
  const org = await Organisation.findById(user.orgId).lean();
  return {
    id: String(user._id),
    email: user.email,
    role: user.role,
    orgId: String(user.orgId),
    orgName: org?.name ?? '',
    mustChangePassword: Boolean(user.mustChangePassword),
  };
}

router.post(
  '/signup',
  signupLimiter,
  asyncHandler(async (req, res) => {
    const body = parse(
      z.object({ orgName: z.string().trim().min(2).max(100), email, password }),
      req.body,
    );
    if (await User.exists({ email: body.email })) throw new HttpError(409, 'This email is already registered');

    // A sign-up always creates a NEW organisation and its first Admin. Joining an existing
    // organisation is only possible through an Admin creating the user.
    const org = await Organisation.create({ name: body.orgName });
    let user;
    try {
      user = await User.create({
        orgId: org._id,
        email: body.email,
        passwordHash: await hashPassword(body.password),
        role: 'admin',
      });
    } catch (err) {
      await Organisation.deleteOne({ _id: org._id });
      if (err.code === 11000) throw new HttpError(409, 'This email is already registered');
      throw err;
    }
    await Settings.create({ orgId: org._id });
    await startSession(res, user);
    await audit(req, { orgId: org._id, actor: user, action: 'signup', target: { type: 'organisation', id: org._id, label: org.name } });
    res.status(201).json({ user: await publicUser(user) });
  }),
);

router.post(
  '/login',
  loginLimiter,
  asyncHandler(async (req, res) => {
    const body = parse(z.object({ email, password: z.string().min(1).max(200) }), req.body);
    const user = await User.findOne({ email: body.email }).select('+passwordHash');
    const generic = new HttpError(401, 'Invalid email or password');

    if (!user) {
      await bcrypt.compare(body.password, DUMMY_HASH);
      throw generic;
    }

    const locked = user.lockedUntil && user.lockedUntil > new Date();
    const passwordOk = await bcrypt.compare(body.password, user.passwordHash);

    // Locked, deactivated and wrong-password all return the same message and status.
    if (locked || !user.active || !passwordOk) {
      if (!locked && user.active && !passwordOk) {
        user.failedLogins += 1;
        if (user.failedLogins >= config.limits.maxFailedLogins) {
          user.lockedUntil = new Date(Date.now() + config.limits.lockMinutes * 60_000);
          user.failedLogins = 0;
        }
        await user.save();
      }
      await audit(req, {
        orgId: user.orgId,
        actor: user,
        action: locked || !user.active ? 'login_blocked' : 'login_failed',
        meta: { reason: locked ? 'locked' : !user.active ? 'deactivated' : 'bad_password' },
      });
      throw generic;
    }

    user.failedLogins = 0;
    user.lockedUntil = undefined;
    user.lastLoginAt = new Date();
    await user.save();
    await startSession(res, user);
    await audit(req, { orgId: user.orgId, actor: user, action: 'login' });
    res.json({ user: await publicUser(user) });
  }),
);

router.post(
  '/logout',
  authenticate,
  asyncHandler(async (req, res) => {
    await Session.deleteOne({ jti: req.sessionJti });
    await audit(req, { orgId: req.user.orgId, actor: req.user, action: 'logout' });
    res.clearCookie(COOKIE_NAME, { ...cookieOptions(), maxAge: undefined });
    res.json({ ok: true });
  }),
);

router.get(
  '/me',
  authenticate,
  asyncHandler(async (req, res) => {
    const user = await User.findById(req.user.id);
    res.json({ user: await publicUser(user) });
  }),
);

router.post(
  '/change-password',
  authenticate,
  asyncHandler(async (req, res) => {
    const body = parse(
      z.object({ currentPassword: z.string().min(1).max(200), newPassword: password }),
      req.body,
    );
    const user = await User.findById(req.user.id).select('+passwordHash');
    if (!(await bcrypt.compare(body.currentPassword, user.passwordHash))) {
      throw new HttpError(400, 'Current password is incorrect');
    }
    if (body.currentPassword === body.newPassword) throw new HttpError(400, 'Choose a different password');

    user.passwordHash = await hashPassword(body.newPassword);
    user.mustChangePassword = false;
    await user.save();
    // End every other session of this user, then continue with a fresh one.
    await Session.deleteMany({ userId: user._id });
    await startSession(res, user);
    await audit(req, { orgId: user.orgId, actor: user, action: 'password_change' });
    res.json({ user: await publicUser(user) });
  }),
);

export default router;
