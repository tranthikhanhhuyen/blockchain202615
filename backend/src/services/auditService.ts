import crypto from "crypto";
import { db, DbExecutor } from "../db/client";

export interface AuditEntry {
  actorUserId?: string | null;
  actorEmail?: string | null;
  actorRole: string;
  action: string;
  entityType: string;
  entityId?: string | null;
  summary: string;
  metadata?: Record<string, unknown>;
  ipAddress?: string | null;
}

export async function logAudit(entry: AuditEntry, executor: DbExecutor = db): Promise<void> {
  await executor.query(
    `INSERT INTO audit_logs (
      id, actor_user_id, actor_email, actor_role, action,
      entity_type, entity_id, summary, metadata, ip_address
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10)`,
    [
      crypto.randomUUID(),
      entry.actorUserId ?? null,
      entry.actorEmail ?? null,
      entry.actorRole,
      entry.action,
      entry.entityType,
      entry.entityId ?? null,
      entry.summary,
      JSON.stringify(entry.metadata ?? {}),
      entry.ipAddress ?? null
    ]
  );
}
