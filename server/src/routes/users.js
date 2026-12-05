import { Router } from 'express';
import crypto from 'node:crypto';
import { z } from 'zod';
import { ROLES, Session, User } from '../models.js';
import { requireRole } from '../middleware/auth.js';
import { audit } from '../services/audit.js';
import { HttpError, asyncHandler, objectId, parse } from '../util/http.js';
import { hashPassword } from './auth.js';

const router = Router();
router.use(requireRole('admin'));

const view = (u) => ({
  id: String(u._id),
  email: u.email,
  role: u.role,
  active: u.active,
  mustChangePassword: u.mustChangePassword,
  lastLoginAt: u.lastLoginAt ?? null,
  createdAt: u.createdAt,
});

// Every query below is filtered by req.user.orgId, so an id from another organisation is simply "not found".
const findInOrg = async (req, id) => {
  const user = await User.findOne({ _id: parse(objectId, id), orgId: req.user.orgId });
  if (!user) throw new HttpError(404, 'User not found');
  return user;
};

async function otherActiveAdmins(req, excludeId) {
  return User.countDocuments({ orgId: req.user.orgId, role: 'admin', active: true, _id: { $ne: excludeId } });
}

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const users = await User.find({ orgId: req.user.orgId }).sort({ createdAt: 1 }).lean();
    res.json({ users: users.map(view) });
  }),
);

router.post(
  '/',
  asyncHandler(async (req, res) => {
    const body = parse(
      z.object({
        email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
        role: z.enum(ROLES),
      }),
      req.body,
    );
    if (await User.exists({ email: body.email })) throw new HttpError(409, 'This email is already registered');

    // The Admin receives a one-time temporary password to hand over; the user must change it at first login.
    const temporaryPassword = crypto.randomBytes(12).toString('base64url');
    const user = await User.create({
      orgId: req.user.orgId,
      email: body.email,
      role: body.role,
      passwordHash: await hashPassword(temporaryPassword),
      mustChangePassword: true,
    });
    await audit(req, {
      orgId: req.user.orgId,
      actor: req.user,
      action: 'user_create',
      target: { type: 'user', id: user._id, label: user.email },
      meta: { role: user.role },
    });
    res.status(201).json({ user: view(user), temporaryPassword });
  }),
);

router.patch(
  '/:id/role',
  asyncHandler(async (req, res) => {
    const { role } = parse(z.object({ role: z.enum(ROLES) }), req.body);
    const user = await findInOrg(req, req.params.id);
    if (String(user._id) === String(req.user.id)) throw new HttpError(409, 'You cannot change your own role');
    if (user.role === role) return res.json({ user: view(user) });
    if (user.role === 'admin' && user.active && (await otherActiveAdmins(req, user._id)) === 0) {
      throw new HttpError(409, 'The organisation must keep at least one active Admin');
    }
    const from = user.role;
    user.role = role;
    await user.save();
    await audit(req, {
      orgId: req.user.orgId,
      actor: req.user,
      action: 'role_change',
      target: { type: 'user', id: user._id, label: user.email },
      meta: { from, to: role },
    });
    res.json({ user: view(user) });
  }),
);

router.patch(
  '/:id/active',
  asyncHandler(async (req, res) => {
    const { active } = parse(z.object({ active: z.boolean() }), req.body);
    const user = await findInOrg(req, req.params.id);
    if (String(user._id) === String(req.user.id)) throw new HttpError(409, 'You cannot deactivate yourself');
    if (user.active === active) return res.json({ user: view(user) });
    if (!active && user.role === 'admin' && (await otherActiveAdmins(req, user._id)) === 0) {
      throw new HttpError(409, 'The organisation must keep at least one active Admin');
    }
    user.active = active;
    await user.save();
    if (!active) await Session.deleteMany({ userId: user._id }); // logs them out immediately
    await audit(req, {
      orgId: req.user.orgId,
      actor: req.user,
      action: active ? 'user_activate' : 'user_deactivate',
      target: { type: 'user', id: user._id, label: user.email },
    });
    res.json({ user: view(user) });
  }),
);

export default router;
