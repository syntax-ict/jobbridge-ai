import { useMemo, useState } from 'react';
import type { AuditLogRecord, UserRole } from '../../shared/types.ts';
import { SectionCard } from '../common/StatePanels.tsx';

interface AdminAuditLogsPanelProps {
  auditLogs: AuditLogRecord[];
}

export function AdminAuditLogsPanel({ auditLogs }: AdminAuditLogsPanelProps) {
  const [roleFilter, setRoleFilter] = useState<'all' | UserRole>('all');
  const [collectionFilter, setCollectionFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const availableCollections = useMemo(() => {
    const set = new Set<string>();
    for (const log of auditLogs) {
      if (log.targetCollection) set.add(log.targetCollection);
    }
    return Array.from(set).sort();
  }, [auditLogs]);

  const filteredLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return auditLogs.filter((log) => {
      if (roleFilter !== 'all' && log.actorRole !== roleFilter) return false;
      if (collectionFilter !== 'all' && log.targetCollection !== collectionFilter) return false;
      if (!q) return true;
      return (
        log.action.toLowerCase().includes(q) ||
        log.summary.toLowerCase().includes(q) ||
        log.targetId.toLowerCase().includes(q) ||
        log.actorUid.toLowerCase().includes(q)
      );
    });
  }, [auditLogs, roleFilter, collectionFilter, searchQuery]);

  return (
    <SectionCard
      title="Audit Log Review"
      subtitle="Immutable compliance trail across account governance, source registration, 12-point verification, duplicate archival, and application workflows."
    >
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 mb-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(['all', 'admin', 'applicant'] as const).map((role) => (
              <button
                key={role}
                type="button"
                onClick={() => setRoleFilter(role)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  roleFilter === role
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {role === 'all'
                  ? `All Actors (${auditLogs.length})`
                  : role === 'admin'
                    ? 'Administrators'
                    : 'Applicants'}
              </button>
            ))}
          </div>
          <select
            value={collectionFilter}
            onChange={(e) => setCollectionFilter(e.target.value)}
            aria-label="Filter audit logs by collection"
            className="px-3 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
          >
            <option value="all">All Target Collections</option>
            {availableCollections.map((col) => (
              <option key={col} value={col}>
                {col}
              </option>
            ))}
          </select>
        </div>

        <input
          type="search"
          aria-label="Search audit logs"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search action, target ID, actor UID, or summary..."
          className="px-3 py-1.5 text-xs border border-slate-300 rounded-md w-full lg:w-80"
        />
      </div>

      {filteredLogs.length === 0 ? (
        <p className="text-xs text-slate-600">
          No audit log entries match the active filters.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2 pr-4 font-medium">Role</th>
                <th className="py-2 pr-4 font-medium">Action</th>
                <th className="py-2 pr-4 font-medium">Collection &amp; Target</th>
                <th className="py-2 pr-4 font-medium">Summary</th>
                <th className="py-2 font-medium text-right">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredLogs.map((log) => (
                <tr key={log.id} className="hover:bg-slate-50 align-top">
                  <td className="py-2.5 pr-4 font-mono text-slate-700 whitespace-nowrap">
                    {log.actorRole}
                  </td>
                  <td className="py-2.5 pr-4 font-mono font-medium text-slate-900 whitespace-nowrap">
                    {log.action}
                  </td>
                  <td className="py-2.5 pr-4 font-mono text-slate-600">
                    <div>{log.targetCollection}</div>
                    <div className="text-[11px] text-slate-600">{log.targetId.slice(0, 18)}</div>
                  </td>
                  <td className="py-2.5 pr-4 text-slate-700 max-w-md">{log.summary}</td>
                  <td className="py-2.5 text-right text-slate-500 tabular-nums whitespace-nowrap">
                    {new Date(log.createdAt).toLocaleString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </SectionCard>
  );
}
