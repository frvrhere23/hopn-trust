import mongoose from 'mongoose';

const { Schema } = mongoose;
const ObjectId = Schema.Types.ObjectId;

export const ROLES = ['admin', 'analyst', 'viewer'];
export const SUPPLIER_STATUSES = ['accepted', 'quarantined', 'approved', 'rejected'];
export const ROUTES = ['Pass', 'Pass with flag', 'Quarantine', 'Reject'];

export const Organisation = mongoose.model(
  'Organisation',
  new Schema({ name: { type: String, required: true, trim: true, maxlength: 100 } }, { timestamps: true }),
);

export const User = mongoose.model(
  'User',
  new Schema(
    {
      orgId: { type: ObjectId, ref: 'Organisation', required: true, index: true },
      email: { type: String, required: true, unique: true, lowercase: true, trim: true },
      passwordHash: { type: String, required: true, select: false },
      role: { type: String, enum: ROLES, required: true },
      active: { type: Boolean, default: true },
      mustChangePassword: { type: Boolean, default: false },
      failedLogins: { type: Number, default: 0 },
      lockedUntil: { type: Date },
      lastLoginAt: { type: Date },
    },
    { timestamps: true },
  ),
);

// Server-side sessions: the JWT only proves "this jti was issued"; the row proves it is still valid.
// Deleting rows = instant logout / deactivation. The TTL index removes expired rows.
export const Session = mongoose.model(
  'Session',
  new Schema({
    jti: { type: String, required: true, unique: true },
    userId: { type: ObjectId, required: true, index: true },
    orgId: { type: ObjectId, required: true },
    expiresAt: { type: Date, required: true, index: { expires: 0 } },
  }),
);

export const Settings = mongoose.model(
  'Settings',
  new Schema(
    {
      orgId: { type: ObjectId, required: true, unique: true },
      passThreshold: { type: Number, required: true, default: 80, min: 1, max: 100 },
      quarantineThreshold: { type: Number, required: true, default: 50, min: 0, max: 99 },
    },
    { timestamps: true },
  ),
);

export const Upload = mongoose.model(
  'Upload',
  new Schema({
    orgId: { type: ObjectId, required: true, index: true },
    fileName: { type: String, required: true, maxlength: 200 },
    uploadedBy: { type: ObjectId, required: true },
    uploadedByEmail: { type: String, required: true },
    uploadedAt: { type: Date, default: Date.now },
    thresholds: { pass: Number, quarantine: Number },
    counts: {
      total: Number,
      pass: Number,
      passWithFlag: Number,
      quarantine: Number,
      reject: Number,
    },
  }),
);

const supplierSchema = new Schema({
  orgId: { type: ObjectId, required: true },
  uploadId: { type: ObjectId, required: true },
  sourceFile: { type: String, required: true },
  uploadedAt: { type: Date, required: true },
  rowNumber: { type: Number, required: true },
  name: String,
  country: String,
  email: String,
  tier: String,
  lastUpdated: String,
  lastUpdatedDate: Date,
  nameKey: String, // normalised "name|country" used for duplicate detection
  score: { type: Number, required: true },
  reasons: [String],
  route: { type: String, enum: ROUTES, required: true },
  status: { type: String, enum: SUPPLIER_STATUSES, required: true },
  reviewedBy: ObjectId,
  reviewedByEmail: String,
  reviewedAt: Date,
});
supplierSchema.index({ orgId: 1, status: 1, uploadedAt: -1 });
supplierSchema.index({ orgId: 1, uploadId: 1 });
export const Supplier = mongoose.model('Supplier', supplierSchema);

const auditSchema = new Schema({
  orgId: { type: ObjectId, required: true },
  at: { type: Date, default: Date.now },
  actorId: ObjectId,
  actorEmail: String,
  action: { type: String, required: true },
  targetType: String,
  targetId: String,
  targetLabel: String,
  meta: Schema.Types.Mixed,
  ip: String,
});
auditSchema.index({ orgId: 1, at: -1 });
export const AuditLog = mongoose.model('AuditLog', auditSchema);
