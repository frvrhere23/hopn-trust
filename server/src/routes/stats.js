import mongoose from 'mongoose';
import { Router } from 'express';
import { z } from 'zod';
import { Supplier } from '../models.js';
import { RULES, STALE_DAYS, VERY_STALE_DAYS } from '../services/quality.js';
import { asyncHandler, objectId, parse } from '../util/http.js';

const router = Router();

const VIEWER_STATUSES = ['accepted', 'approved'];
const SCORE_LABELS = ['0-9', '10-19', '20-29', '30-39', '40-49', '50-59', '60-69', '70-79', '80-89', '90-100'];
const ROUTES = ['Pass', 'Pass with flag', 'Quarantine', 'Reject'];
const STATUSES = ['accepted', 'approved', 'quarantined', 'rejected'];
const AGE_BUCKETS = ['within1y', 'between1and3y', 'over3y', 'unknown'];

const routerHandler = asyncHandler(async (req, res) => {
  const match = { orgId: new mongoose.Types.ObjectId(String(req.user.orgId)) };
  if (req.user.role === 'viewer') match.status = { $in: VIEWER_STATUSES };

  const { uploadId } = parse(z.object({ uploadId: objectId.optional() }), req.query);
  if (uploadId) match.uploadId = new mongoose.Types.ObjectId(String(uploadId));

  const now = Date.now();
  const oneYearAgo = new Date(now - STALE_DAYS * 86_400_000);
  const threeYearsAgo = new Date(now - VERY_STALE_DAYS * 86_400_000);

  const [r] = await Supplier.aggregate([
    { $match: match },
    {
      $facet: {
        route: [{ $group: { _id: '$route', count: { $sum: 1 } } }],
        status: [{ $group: { _id: '$status', count: { $sum: 1 } } }],
        summary: [{ $group: { _id: null, avgScore: { $avg: '$score' } } }],
        scores: [
          { $bucket: { groupBy: '$score', boundaries: [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 101], default: 'other', output: { count: { $sum: 1 } } } },
        ],
        countries: [
          { $match: { country: { $nin: [null, ''] } } },
          { $group: { _id: '$country', count: { $sum: 1 } } },
          { $sort: { count: -1, _id: 1 } },
          { $limit: 10 },
        ],
        reasons: [
          { $unwind: '$reasons' },
          { $group: { _id: '$reasons', count: { $sum: 1 } } },
          { $sort: { count: -1, _id: 1 } },
          { $limit: 10 },
        ],
        staleness: [
          {
            $group: {
              _id: {
                $switch: {
                  branches: [
                    { case: { $not: ['$lastUpdatedDate'] }, then: 'unknown' },
                    { case: { $gte: ['$lastUpdatedDate', oneYearAgo] }, then: 'within1y' },
                    { case: { $gte: ['$lastUpdatedDate', threeYearsAgo] }, then: 'between1and3y' },
                  ],
                  default: 'over3y',
                },
              },
              count: { $sum: 1 },
            },
          },
        ],
      },
    },
  ]);

  const toMap = (rows) => new Map(rows.map((x) => [x._id, x.count]));
  const route = toMap(r.route);
  const status = toMap(r.status);
  const age = toMap(r.staleness);
  const scoreByLow = toMap(r.scores);

  res.json({
    scope: req.user.role === 'viewer' ? 'live' : 'all',
    total: [...status.values()].reduce((a, b) => a + b, 0),
    avgScore: r.summary[0] ? Math.round(r.summary[0].avgScore) : 0,
    byRoute: ROUTES.map((k) => ({ route: k, count: route.get(k) ?? 0 })),
    byStatus: STATUSES.map((k) => ({ status: k, count: status.get(k) ?? 0 })),
    scoreHistogram: SCORE_LABELS.map((bucket, i) => ({ bucket, count: scoreByLow.get(i * 10) ?? 0 })),
    topCountries: r.countries.map((c) => ({ country: c._id, count: c.count })),
    topReasons: r.reasons.map((x) => ({ code: x._id, text: RULES[x._id]?.text ?? '', count: x.count })),
    staleness: AGE_BUCKETS.map((bucket) => ({ bucket, count: age.get(bucket) ?? 0 })),
  });
});

router.get('/', routerHandler);

export default router;