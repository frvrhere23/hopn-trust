import { Router } from 'express';
import multer from 'multer';
import { parse as parseCsv } from 'csv-parse/sync';
import { config } from '../config.js';
import { Supplier, Upload } from '../models.js';
import { requireRole } from '../middleware/auth.js';
import { audit } from '../services/audit.js';
import { REQUIRED_COLUMNS, evaluateRow } from '../services/quality.js';
import { HttpError, asyncHandler } from '../util/http.js';
import { getThresholds } from './settings.js';

const router = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.upload.maxBytes, files: 1, fields: 0 },
  fileFilter(_req, file, cb) {
    if (!/\.csv$/i.test(file.originalname)) return cb(new HttpError(400, 'Only .csv files are accepted'));
    cb(null, true);
  },
});

// The stored file name is display data only (never used as a path), but keep it tame anyway.
const safeFileName = (name) =>
  name
    .replace(/^.*[\\/]/, '')
    .replace(/[^\p{L}\p{N}._() -]+/gu, '_')
    .slice(0, 200) || 'upload.csv';

const uploadView = (u) => ({
  id: String(u._id),
  fileName: u.fileName,
  uploadedAt: u.uploadedAt,
  uploadedByEmail: u.uploadedByEmail,
  thresholds: u.thresholds,
  counts: u.counts,
});

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const items = await Upload.find({ orgId: req.user.orgId }).sort({ uploadedAt: -1 }).limit(50).lean();
    res.json({ uploads: items.map(uploadView) });
  }),
);

router.post(
  '/',
  requireRole('admin', 'analyst'),
  upload.single('file'),
  asyncHandler(async (req, res) => {
    if (!req.file) throw new HttpError(400, 'Attach a CSV file in the "file" field');
    if (req.file.buffer.includes(0)) throw new HttpError(400, 'This does not look like a text CSV file');

    let records;
    try {
      records = parseCsv(req.file.buffer, {
        bom: true,
        columns: (header) => header.map((h) => String(h).trim().toLowerCase().replace(/\s+/g, '_')),
        skip_empty_lines: true,
        trim: true,
        relax_column_count: false,
      });
    } catch (err) {
      throw new HttpError(400, `Could not parse CSV: ${err.message}`);
    }
    if (records.length === 0) throw new HttpError(400, 'The CSV has no data rows');
    if (records.length > config.upload.maxRows) {
      throw new HttpError(413, `Too many rows (max ${config.upload.maxRows} per upload)`);
    }
    const missing = REQUIRED_COLUMNS.filter((c) => !(c in records[0]));
    if (missing.length) throw new HttpError(400, `Missing required column(s): ${missing.join(', ')}`);

    const orgId = req.user.orgId;
    const thresholds = await getThresholds(orgId);
    const fileName = safeFileName(req.file.originalname);
    const uploadedAt = new Date();

    // Rows already stored for THIS organisation only (including ones waiting in quarantine).
    const stored = await Supplier.find({ orgId, status: { $in: ['accepted', 'approved', 'quarantined'] } })
      .select('nameKey email')
      .lean();
    const existing = {
      keys: new Set(stored.map((s) => s.nameKey).filter(Boolean)),
      emails: new Set(stored.map((s) => s.email).filter(Boolean)),
    };
    const seen = { keys: new Set(), emails: new Set() };

    const results = records.map((raw) => evaluateRow(raw, { now: uploadedAt, thresholds, existing, seen }));

    const counts = { total: results.length, pass: 0, passWithFlag: 0, quarantine: 0, reject: 0 };
    for (const r of results) {
      if (r.route === 'Pass') counts.pass++;
      else if (r.route === 'Pass with flag') counts.passWithFlag++;
      else if (r.route === 'Quarantine') counts.quarantine++;
      else counts.reject++;
    }

    const uploadDoc = await Upload.create({
      orgId,
      fileName,
      uploadedBy: req.user.id,
      uploadedByEmail: req.user.email,
      uploadedAt,
      thresholds,
      counts,
    });

    try {
      await Supplier.insertMany(
        results.map((r, i) => ({
          orgId,
          uploadId: uploadDoc._id,
          sourceFile: fileName,
          uploadedAt,
          rowNumber: i + 2, // +1 for the header line, +1 because humans count from 1
          ...r.fields,
          score: r.score,
          reasons: r.reasons,
          route: r.route,
          status: r.status,
        })),
      );
    } catch (err) {
      await Upload.deleteOne({ _id: uploadDoc._id });
      throw err;
    }

    await audit(req, {
      orgId,
      actor: req.user,
      action: 'upload',
      target: { type: 'upload', id: uploadDoc._id, label: fileName },
      meta: { counts, thresholds },
    });

    res.status(201).json({
      upload: uploadView(uploadDoc),
      rows: results.map((r, i) => ({
        rowNumber: i + 2,
        name: r.fields.name,
        country: r.fields.country,
        email: r.fields.email,
        tier: r.fields.tier,
        lastUpdated: r.fields.lastUpdated,
        score: r.score,
        reasons: r.reasons,
        route: r.route,
      })),
    });
  }),
);

export default router;
