import type { UserRole } from '../../src/shared/types.ts';

export interface ServerAuditEntry {
  id: string;
  timestamp: string;
  actorUid: string;
  actorRole: UserRole;
  action: string;
  targetResource: string;
  outcome: 'allowed' | 'denied' | 'recorded';
  summary: string;
}

const MAX_AUDIT_ENTRIES = 100;
const recentServerAuditEntries: ServerAuditEntry[] = [];

export function recordSecurityAuditEvent(params: {
  actorUid: string;
  actorRole: UserRole;
  action: string;
  targetResource: string;
  outcome: 'allowed' | 'denied' | 'recorded';
  summary: string;
}): ServerAuditEntry {
  const entry: ServerAuditEntry = {
    id: `sec_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    actorUid: params.actorUid.slice(0, 128),
    actorRole: params.actorRole,
    action: params.action.slice(0, 80),
    targetResource: params.targetResource.slice(0, 140),
    outcome: params.outcome,
    summary: params.summary.slice(0, 260),
  };

  recentServerAuditEntries.unshift(entry);
  if (recentServerAuditEntries.length > MAX_AUDIT_ENTRIES) {
    recentServerAuditEntries.length = MAX_AUDIT_ENTRIES;
  }
  return entry;
}

export function getRecentSecurityAuditEvents(): ServerAuditEntry[] {
  return [...recentServerAuditEntries];
}
