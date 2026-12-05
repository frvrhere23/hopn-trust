import { Router } from 'express';
import { z } from 'zod';
import { Supplier } from '../models.js';
import { requireRole } from '../middleware/auth.js';
import { audit } from '../services/audit.js';
import { HttpError, asyncHandler, objectId, parse } from '../util/http.js';

const router = Router();

const view = (s) => ({
  id: String(s._id),
  name: s.name,
  country: s.country,
  email: s.email,
  tier: s.tier,
  lastUpdated: s.lastUpdated,
  score: s.score,
  reasons: s.reasons,
  route: s.route,
  status: s.status,
  sourceFile: s.sourceFile,
  uploadedAt: s.uploadedAt,
  rowNumber: s.rowNumber,
  reviewedByEmail: s.reviewedByEmail ?? null,
  reviewedAt: s.reviewedAt ?? null,
});

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const STATUS_FILTERS = {
  live: ['accepted', 'approved'],
  quarantined: ['quarantined'],
  rejected: ['rejected'],
  all: ['accepted', 'approved', 'quarantined', 'rejected'],
};

const paging = {
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
};

async function list(req, res, statuses) {
  const q = parse(
    z.object({
      ...paging,
      q: z.string().trim().max(100).optional(),
      uploadId: objectId.optional(),
    }),
    req.query,
  );
  const filter = { orgId: req.user.orgId, status: { $in: statuses } };
  if (q.uploadId) filter.uploadId = q.uploadId;
  if (q.q) {
    const rx = new RegExp(escapeRegex(q.q), 'i');
    filter.$or = [{ name: rx }, { email: rx }];
  }
  const [items, total] = await Promise.all([
    Supplier.find(filter).sort({ uploadedAt: -1, rowNumber: 1 }).skip((q.page - 1) * q.limit).limit(q.limit).lean(),
    Supplier.countDocuments(filter),
  ]);
  res.json({ total, page: q.page, limit: q.limit, items: items.map(view) });
}

router.get(
  '/suppliers',
  asyncHandler(async (req, res) => {
    const { view: requested } = parse(z.object({ view: z.enum(['live', 'quarantined', 'rejected', 'all']).default('live') }), req.query);
    // Viewers only ever see accepted records, whatever they ask for.
    const which = req.user.role === 'viewer' ? 'live' : requested;
    await list(req, res, STATUS_FILTERS[which]);
  }),
);

router.get(
  '/quarantine',
  requireRole('admin', 'analyst'),
  asyncHandler((req, res) => list(req, res, ['quarantined'])),
);

router.post(
  '/quarantine/:id/decision',
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    const { decision } = parse(z.object({ decision: z.enum(['approve', 'reject']) }), req.body);
    const id = parse(objectId, req.params.id);
    // Atomic: only a row that is still quarantined, in the caller's organisation, can be decided (once).
    const updated = await Supplier.findOneAndUpdate(
      { _id: id, orgId: req.user.orgId, status: 'quarantined' },
      {
        status: decision === 'approve' ? 'approved' : 'rejected',
        reviewedBy: req.user.id,
        reviewedByEmail: req.user.email,
        reviewedAt: new Date(),
      },
      { returnDocument: "after" },
    );
    if (!updated) throw new HttpError(404, 'Quarantined record not found (it may already have been reviewed)');
    await audit(req, {
      orgId: req.user.orgId,
      actor: req.user,
      action: decision === 'approve' ? 'quarantine_approve' : 'quarantine_reject',
      target: { type: 'supplier', id: updated._id, label: updated.name || `row ${updated.rowNumber}` },
      meta: { sourceFile: updated.sourceFile, score: updated.score, reasons: updated.reasons },
    });
    res.json({ supplier: view(updated) });
  }),
);

export default router;
