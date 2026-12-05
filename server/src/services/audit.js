import { AuditLog } from '../models.js';
import { clientIp } from '../util/http.js';

export const AUDIT_ACTIONS = [
  'signup',
  'login',
  'login_failed',
  'login_blocked',
  'logout',
  'password_change',
  'user_create',
  'role_change',
  'user_deactivate',
  'user_activate',
  'settings_update',
  'upload',
  'quarantine_approve',
  'quarantine_reject',
];

/**
 * Appends one audit entry. `meta` must never contain secrets (no passwords, tokens, hashes).
 * An audit failure is logged but does not fail the request that triggered it.
 */
export async function audit(req, { orgId, actor, action, target, meta }) {
  try {
    await AuditLog.create({
      orgId,
      actorId: actor?._id ?? actor?.id,
      actorEmail: actor?.email,
      action,
      targetType: target?.type,
      targetId: target?.id ? String(target.id) : undefined,
      targetLabel: target?.label,
      meta,
      ip: clientIp(req),
    });
  } catch (err) {
    console.error('audit write failed:', err.message);
  }
}
