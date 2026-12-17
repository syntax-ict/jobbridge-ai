import { Activity, ExternalLink, RefreshCw } from 'lucide-react';
import type {
  AdminMonitoringSnapshot,
  GeminiCapabilityReport,
} from '../../shared/types.ts';
import { SectionCard } from '../common/StatePanels.tsx';

interface AdminTelemetryPanelProps {
  monitoring: AdminMonitoringSnapshot | null;
  monitoringLoading: boolean;
  monitoringError: string | null;
  onRefreshMonitoring: () => Promise<void>;
  capabilityReport: GeminiCapabilityReport | null;
  diagLoading: boolean;
  diagError: string | null;
  onRunDiagnostics: () => Promise<void>;
}

function formatQuotaHealthLabel(
  status: AdminMonitoringSnapshot['quotaHealthStatus'] | undefined
): { label: string; toneClass: string } {
  switch (status) {
    case 'healthy':
      return { label: 'Healthy (Nominal)', toneClass: 'text-emerald-800' };
    case 'quota_warning':
      return { label: 'Quota Warning (429 Detected)', toneClass: 'text-amber-800' };
    case 'degraded':
      return { label: 'Degraded (Elevated Failures)', toneClass: 'text-red-700' };
    default:
      return { label: 'Idle Since Server Boot', toneClass: 'text-slate-700' };
  }
}

export function AdminTelemetryPanel({
  monitoring,
  monitoringLoading,
  monitoringError,
  onRefreshMonitoring,
  capabilityReport,
  diagLoading,
  diagError,
  onRunDiagnostics,
}: AdminTelemetryPanelProps) {
  const healthMeta = formatQuotaHealthLabel(monitoring?.quotaHealthStatus);

  const probeRows = capabilityReport
    ? [
        capabilityReport.probes.modelList,
        capabilityReport.probes.gemini25Flash,
        capabilityReport.probes.structuredJson,
        capabilityReport.probes.functionCalling,
        capabilityReport.probes.googleSearchGrounding,
      ]
    : [];

  return (
    <div className="space-y-6">
      <SectionCard
        title="API Quota & Runtime Error Monitor"
        subtitle="Real runtime request counters and HTTP status tallies recorded since the current server process started."
        action={
          <button
            type="button"
            disabled={monitoringLoading}
            onClick={() => void onRefreshMonitoring()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 disabled:bg-slate-100 rounded-md whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${monitoringLoading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>{monitoringLoading ? 'Refreshing...' : 'Refresh Telemetry'}</span>
          </button>
        }
      >
        {monitoringError && (
          <div
            role="alert"
            className="mb-4 bg-red-50 border border-red-200 rounded-md p-3 text-xs text-red-900"
          >
            {monitoringError}
          </div>
        )}

        {!monitoring ? (
          <p className="text-xs text-slate-600">
            {monitoringLoading
              ? 'Loading live server telemetry snapshot...'
              : 'No server telemetry snapshot loaded yet. Click Refresh Telemetry.'}
          </p>
        ) : (
          <div className="space-y-5">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 pb-4 border-b border-slate-200 text-xs">
              <div>
                <div className="text-slate-500">Quota Health</div>
                <div className={`mt-1 font-semibold ${healthMeta.toneClass}`}>
                  {healthMeta.label}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Active Gemini Model</div>
                <div className="mt-1 font-mono font-semibold text-slate-900">
                  {monitoring.geminiConfigured ? monitoring.configuredModel : 'Key Not Set'}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Average AI Latency</div>
                <div className="mt-1 font-semibold text-slate-900 tabular-nums">
                  {monitoring.totals.averageLatencyMs} ms
                </div>
              </div>
              <div>
                <div className="text-slate-500">Server Process Uptime Since</div>
                <div className="mt-1 text-slate-800 tabular-nums">
                  {new Date(monitoring.serverStartedAt).toLocaleString()}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-4 text-xs">
              <div>
                <div className="text-slate-500">Total Gemini Calls</div>
                <div className="mt-1 text-base font-semibold text-slate-900 tabular-nums">
                  {monitoring.totals.totalGeminiRequests}
                </div>
                <div className="text-[11px] text-slate-500 tabular-nums">
                  {monitoring.totals.succeededGeminiRequests} ok ·{' '}
                  {monitoring.totals.failedGeminiRequests} failed
                </div>
              </div>
              <div>
                <div className="text-slate-500">HTTP 429 (Quota)</div>
                <div
                  className={`mt-1 text-base font-semibold tabular-nums ${
                    monitoring.httpErrorCounts.http429 > 0 ? 'text-amber-800' : 'text-slate-900'
                  }`}
                >
                  {monitoring.httpErrorCounts.http429}
                </div>
              </div>
              <div>
                <div className="text-slate-500">HTTP 403 (Forbidden)</div>
                <div
                  className={`mt-1 text-base font-semibold tabular-nums ${
                    monitoring.httpErrorCounts.http403 > 0 ? 'text-red-700' : 'text-slate-900'
                  }`}
                >
                  {monitoring.httpErrorCounts.http403}
                </div>
              </div>
              <div>
                <div className="text-slate-500">HTTP 404 (Missing)</div>
                <div className="mt-1 text-base font-semibold text-slate-900 tabular-nums">
                  {monitoring.httpErrorCounts.http404}
                </div>
              </div>
              <div>
                <div className="text-slate-500">HTTP 5xx / Other Errors</div>
                <div className="mt-1 text-base font-semibold text-slate-900 tabular-nums">
                  {monitoring.httpErrorCounts.http5xx + monitoring.httpErrorCounts.other}
                </div>
                <div className="text-[11px] text-slate-500 tabular-nums">
                  {monitoring.totals.totalFailedExtractions} extraction failures
                </div>
              </div>
            </div>
          </div>
        )}
      </SectionCard>

      <SectionCard
        title="Gemini Request Monitor"
        subtitle="Recent Gemini SDK operations executed by this server instance (intelligence readiness, CV parsing, vacancy extraction, verification corroboration, CV tailoring, and capability probes)."
      >
        {!monitoring || monitoring.recentGeminiRequests.length === 0 ? (
          <p className="text-xs text-slate-600">
            No Gemini API requests have been recorded in this server session yet. Run a capability
            probe below or trigger Discovery, Verification, CV Analysis, or Tailoring to inspect live
            requests.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-4 font-medium">Timestamp</th>
                  <th className="py-2 pr-4 font-medium">Operation</th>
                  <th className="py-2 pr-4 font-medium">Model</th>
                  <th className="py-2 pr-4 font-medium">Outcome</th>
                  <th className="py-2 pr-4 font-medium text-right">HTTP</th>
                  <th className="py-2 pr-4 font-medium text-right">Latency</th>
                  <th className="py-2 font-medium">Error Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {monitoring.recentGeminiRequests.map((evt) => (
                  <tr key={evt.id} className="hover:bg-slate-50 align-top">
                    <td className="py-2.5 pr-4 text-slate-600 tabular-nums whitespace-nowrap">
                      {new Date(evt.timestamp).toLocaleTimeString()}
                    </td>
                    <td className="py-2.5 pr-4 font-mono text-slate-900">{evt.operation}</td>
                    <td className="py-2.5 pr-4 font-mono text-slate-700">{evt.model}</td>
                    <td className="py-2.5 pr-4 font-semibold whitespace-nowrap">
                      <span
                        className={
                          evt.outcome === 'success'
                            ? 'text-emerald-800'
                            : evt.outcome === 'quota_limited'
                              ? 'text-amber-800'
                              : 'text-red-700'
                        }
                      >
                        {evt.outcome === 'success'
                          ? 'Succeeded'
                          : evt.outcome === 'quota_limited'
                            ? 'Quota Limited'
                            : 'Failed'}
                      </span>
                    </td>
                    <td className="py-2.5 pr-4 font-mono tabular-nums text-right text-slate-700">
                      {evt.statusCode ?? '—'}
                    </td>
                    <td className="py-2.5 pr-4 tabular-nums text-right text-slate-700">
                      {evt.latencyMs} ms
                    </td>
                    <td className="py-2.5 text-red-700 max-w-xs break-words">
                      {evt.errorMessage || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>

      <SectionCard
        title="Failed Extraction Monitor"
        subtitle="HTTP 403/404/410/5xx blocks, timeouts, and non-vacancy rejections recorded across Discovery adapters, URL import, and 12-point Verification."
      >
        {!monitoring || monitoring.recentFailedExtractions.length === 0 ? (
          <p className="text-xs text-slate-600">
            Zero failed vacancy extractions recorded in this server session.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-4 font-medium">Timestamp</th>
                  <th className="py-2 pr-4 font-medium">Adapter</th>
                  <th className="py-2 pr-4 font-medium">Source Name</th>
                  <th className="py-2 pr-4 font-medium text-right">HTTP</th>
                  <th className="py-2 pr-4 font-medium">URL</th>
                  <th className="py-2 font-medium">Failure Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {monitoring.recentFailedExtractions.map((evt) => (
                  <tr key={evt.id} className="hover:bg-slate-50 align-top">
                    <td className="py-2.5 pr-4 text-slate-600 tabular-nums whitespace-nowrap">
                      {new Date(evt.timestamp).toLocaleTimeString()}
                    </td>
                    <td className="py-2.5 pr-4 font-mono text-slate-800">{evt.adapter}</td>
                    <td className="py-2.5 pr-4 text-slate-900">{evt.sourceName}</td>
                    <td className="py-2.5 pr-4 font-mono tabular-nums text-right text-slate-700">
                      {evt.httpStatus ?? '—'}
                    </td>
                    <td className="py-2.5 pr-4 font-mono text-slate-600 max-w-xs truncate">
                      {evt.sourceUrl}
                    </td>
                    <td className="py-2.5 text-red-700 max-w-sm break-words">{evt.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>

      <SectionCard
        title="Gemini API Capability & Discovery Readiness Probes"
        subtitle="Tests accessible models, gemini-2.5-flash, structured JSON, function calling, and Google Search grounding directly against the active API project."
        action={
          <button
            type="button"
            disabled={diagLoading}
            onClick={() => void onRunDiagnostics()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-400 rounded-md whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${diagLoading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>{diagLoading ? 'Running Probes...' : 'Run Live Capability Probe'}</span>
          </button>
        }
      >
        {diagError && (
          <div
            role="alert"
            className="mb-4 bg-red-50 border border-red-200 rounded-md p-3 text-xs text-red-900"
          >
            {diagError}
          </div>
        )}

        {!capabilityReport ? (
          <div className="flex items-center gap-3 text-xs text-slate-600 py-1">
            <Activity className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
            <span>
              Click &ldquo;Run Live Capability Probe&rdquo; to verify Gemini model support, schema
              generation, function calling, and live Google Search grounding.
            </span>
          </div>
        ) : (
          <div className="space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pb-4 border-b border-slate-200 text-xs">
              <div>
                <span className="text-slate-500">Central Model Config:</span>{' '}
                <span className="font-mono font-semibold text-slate-900">
                  {capabilityReport.configuredModel}
                </span>{' '}
                <span className="text-slate-500">({capabilityReport.modelConfigSource})</span>
              </div>
              <div>
                <span className="text-slate-500">Accessible Models:</span>{' '}
                <span className="font-semibold text-slate-900 tabular-nums">
                  {capabilityReport.availableModelsCount}
                </span>
              </div>
              <div>
                <span className="text-slate-500">Active Discovery Adapters:</span>{' '}
                <span className="font-mono text-slate-900">
                  {capabilityReport.recommendedDiscoveryArchitecture.activeAdapters.join(', ')}
                </span>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 pr-4 font-medium">Capability</th>
                    <th className="py-2 pr-4 font-medium">Model Tested</th>
                    <th className="py-2 pr-4 font-medium">Result</th>
                    <th className="py-2 pr-4 font-medium text-right">HTTP</th>
                    <th className="py-2 pr-4 font-medium text-right">Latency</th>
                    <th className="py-2 font-medium">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {probeRows.map((p) => (
                    <tr key={p.capability} className="align-top">
                      <td className="py-2.5 pr-4 font-medium text-slate-900">{p.capability}</td>
                      <td className="py-2.5 pr-4 font-mono text-slate-700">{p.modelTested}</td>
                      <td className="py-2.5 pr-4 font-semibold whitespace-nowrap">
                        <span className={p.supported ? 'text-emerald-800' : 'text-amber-800'}>
                          {p.supported ? 'Supported' : 'Unavailable'}
                        </span>
                      </td>
                      <td className="py-2.5 pr-4 font-mono tabular-nums text-right text-slate-700">
                        {p.statusCode ?? '—'}
                      </td>
                      <td className="py-2.5 pr-4 tabular-nums text-right text-slate-600">
                        {p.latencyMs} ms
                      </td>
                      <td className="py-2.5 text-slate-700">
                        <div>{p.summary}</div>
                        {p.errorMessage && (
                          <div className="mt-0.5 text-[11px] text-red-700">{p.errorMessage}</div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {capabilityReport.probes.googleSearchGrounding.data?.groundedSources &&
              capabilityReport.probes.googleSearchGrounding.data.groundedSources.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-slate-200">
                  <div className="text-xs font-semibold text-slate-900">
                    Grounded Search Citations Verified
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 text-slate-500">
                          <th className="py-2 pr-4 font-medium">Source Title</th>
                          <th className="py-2 pr-4 font-medium">Domain</th>
                          <th className="py-2 pr-4 font-medium">Source Date</th>
                          <th className="py-2 font-medium text-right">URL</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {capabilityReport.probes.googleSearchGrounding.data.groundedSources.map(
                          (src, i) => (
                            <tr key={i}>
                              <td className="py-2 pr-4 font-medium text-slate-900">{src.title}</td>
                              <td className="py-2 pr-4 font-mono text-slate-600">{src.domain}</td>
                              <td className="py-2 pr-4 tabular-nums text-slate-600">
                                {src.sourceDate
                                  ? `${new Date(src.sourceDate).toISOString().slice(0, 10)} (${src.dateSource})`
                                  : 'Not provided by source'}
                              </td>
                              <td className="py-2 text-right">
                                <a
                                  href={src.resolvedUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-emerald-800 hover:underline whitespace-nowrap"
                                >
                                  <span>Open</span>
                                  <ExternalLink className="w-3 h-3" aria-hidden="true" />
                                </a>
                              </td>
                            </tr>
                          )
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

            {capabilityReport.availableModels.length > 0 && (
              <details className="text-xs border-t border-slate-200 pt-3">
                <summary className="cursor-pointer font-medium text-slate-800">
                  Inspect {capabilityReport.availableModels.length} Accessible Project Models
                </summary>
                <div className="mt-3 max-h-56 overflow-y-auto divide-y divide-slate-100">
                  {capabilityReport.availableModels.map((m) => (
                    <div key={m.name} className="py-1.5 flex items-center justify-between gap-4">
                      <span className="font-mono text-slate-900">{m.name}</span>
                      <span className="text-slate-500 truncate">{m.displayName || '—'}</span>
                    </div>
                  ))}
                </div>
              </details>
            )}
          </div>
        )}
      </SectionCard>
    </div>
  );
}
