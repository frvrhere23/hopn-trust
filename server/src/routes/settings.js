import { Router } from 'express';
import { z } from 'zod';
import { Settings } from '../models.js';
import { requireRole } from '../middleware/auth.js';
import { RULES } from '../services/quality.js';
import { audit } from '../services/audit.js';
import { HttpError, asyncHandler, parse } from '../util/http.js';

const router = Router();

export async function getThresholds(orgId) {
  const s = await Settings.findOneAndUpdate({ orgId }, { $setOnInsert: { orgId } }, { upsert: true, returnDocument: "after" });
  return { pass: s.passThreshold, quarantine: s.quarantineThreshold };
}

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const t = await getThresholds(req.user.orgId);
    res.json({ passThreshold: t.pass, quarantineThreshold: t.quarantine });
  }),
);

router.put(
  '/',
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    const body = parse(
      z.object({
        passThreshold: z.number().int().min(1).max(100),
        quarantineThreshold: z.number().int().min(0).max(99),
      }),
      req.body,
    );
    if (body.quarantineThreshold >= body.passThreshold) {
      throw new HttpError(400, 'The Quarantine minimum must be lower than the Pass minimum');
    }
    const before = await getThresholds(req.user.orgId);
    await Settings.updateOne(
      { orgId: req.user.orgId },
      { passThreshold: body.passThreshold, quarantineThreshold: body.quarantineThreshold },
    );
    await audit(req, {
      orgId: req.user.orgId,
      actor: req.user,
      action: 'settings_update',
      meta: {
        from: { pass: before.pass, quarantine: before.quarantine },
        to: { pass: body.passThreshold, quarantine: body.quarantineThreshold },
      },
    });
    res.json(body);
  }),
);

// The scoring rules, so the UI can explain every reason code without duplicating the table.
router.get('/rules', (_req, res) => {
  res.json({
    rules: Object.entries(RULES).map(([code, r]) => ({ code, penalty: r.penalty, hard: Boolean(r.hard), text: r.text })),
  });
});

export default router;
