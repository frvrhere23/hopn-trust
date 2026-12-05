import { Router } from 'express';
import { z } from 'zod';
import { AuditLog } from '../models.js';
import { requireRole } from '../middleware/auth.js';
import { AUDIT_ACTIONS } from '../services/audit.js';
import { asyncHandler, parse } from '../util/http.js';

const router = Router();
router.use(requireRole('admin'));

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const q = parse(
      z.object({
        page: z.coerce.number().int().min(1).max(10_000).default(1),
        limit: z.coerce.number().int().min(1).max(100).default(25),
        action: z.enum(AUDIT_ACTIONS).optional(),
      }),
      req.query,
    );
    const filter = { orgId: req.user.orgId, ...(q.action ? { action: q.action } : {}) };
    const [items, total] = await Promise.all([
      AuditLog.find(filter).sort({ at: -1 }).skip((q.page - 1) * q.limit).limit(q.limit).lean(),
      AuditLog.countDocuments(filter),
    ]);
    res.json({
      total,
      page: q.page,
      limit: q.limit,
      actions: AUDIT_ACTIONS,
      items: items.map((e) => ({
        id: String(e._id),
        at: e.at,
        actorEmail: e.actorEmail ?? null,
        action: e.action,
        targetType: e.targetType ?? null,
        targetLabel: e.targetLabel ?? null,
        meta: e.meta ?? null,
        ip: e.ip ?? null,
      })),
    });
  }),
);

export default router;
