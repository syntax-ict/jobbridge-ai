import { auth } from '../lib/firebase.ts';
import type {
  AdminAccountGovernanceValidateInput,
  AdminJobModerationValidateInput,
  CareerMatchingRankRequestInput,
  CareerMatchingSingleRequestInput,
  CvComparisonContextInput,
  JobVerificationRequestInput,
  PrepareApplicationRequestInput,
  QaEvaluationRequestInput,
  SubmitApplicationRequestInput,
  TailoredCvGenerateRequestInput,
  TailoredDocumentExportRequestInput,
  ValidateApplicationRequestInput,
} from '../shared/schemas.ts';
import type {
  AdminMonitoringSnapshot,
  ApplicantIntelligenceBrief,
  ApplicationPreparationResult,
  ApplicationSubmissionResult,
  ApplicationValidationReport,
  CareerMatchEvaluation,
  CvIntelligenceReport,
  DeterministicScoreBreakdown,
  DubaiJobDiscoveryRunResult,
  DubaiSector,
  ExtractedDubaiVacancy,
  GeminiCapabilityReport,
  JobVerificationReport,
  ProfileUpdateValidationResponse,
  QaEvaluationReport,
  RankedCareerMatchesResult,
  RegistrationValidationResponse,
  ServerSessionInfo,
  TailoredApplicationPackage,
} from '../shared/types.ts';

function uint8ToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    parts.push(String.fromCharCode(...slice));
  }
  return btoa(parts.join(''));
}

async function getAuthHeaders(forceRefresh = false): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in to continue.');
  }
  const token = await user.getIdToken(forceRefresh);
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

export async function fetchServerHealth(): Promise<{
  status: string;
  geminiConfigured: boolean;
  configuredGeminiModel?: string;
  minimumApplicantAge: number;
  autoSubmissionAllowed: boolean;
}> {
  const res = await fetch('/api/health');
  if (!res.ok) {
    throw new Error('Unable to reach JOBBRIDGE AI server.');
  }
  return res.json();
}

export async function fetchServerSession(forceRefresh = false): Promise<ServerSessionInfo> {
  const headers = await getAuthHeaders(forceRefresh);
  const res = await fetch('/api/auth/session', { headers });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Unable to verify server session.');
  }
  return data as ServerSessionInfo;
}

export async function validateRegistrationOnServer(
  payload: Record<string, unknown>
): Promise<RegistrationValidationResponse> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/registration/validate', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    const err = new Error(data.error || 'Registration validation failed.') as Error & {
      fieldErrors?: Record<string, string>;
    };
    err.fieldErrors = data.fieldErrors;
    throw err;
  }
  return data as RegistrationValidationResponse;
}

export async function validateProfileUpdateOnServer(
  profilePayload: Record<string, unknown>,
  counts?: { educationCount?: number; experienceCount?: number; skillCount?: number }
): Promise<ProfileUpdateValidationResponse> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/profile/validate', {
    method: 'POST',
    headers,
    body: JSON.stringify({ profile: profilePayload, counts }),
  });
  const data = await res.json();
  if (!res.ok) {
    const err = new Error(data.error || 'Profile validation failed.') as Error & {
      fieldErrors?: Record<string, string>;
    };
    err.fieldErrors = data.fieldErrors;
    throw err;
  }
  return data as ProfileUpdateValidationResponse;
}

export async function requestIntelligenceReadiness(
  payload: Record<string, unknown>
): Promise<ApplicantIntelligenceBrief> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/intelligence/readiness', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Career intelligence request failed.');
  }
  return data as ApplicantIntelligenceBrief;
}

export async function analyzeCvDocumentOnServer(
  file: File,
  comparisonContext: CvComparisonContextInput
): Promise<CvIntelligenceReport> {
  const headers = await getAuthHeaders();
  const buffer = await file.arrayBuffer();
  const fileBase64 = uint8ToBase64(new Uint8Array(buffer));

  const res = await fetch('/api/cv/analyze', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      fileName: file.name,
      mimeType: file.type,
      fileBase64,
      comparisonContext,
    }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'CV Intelligence analysis failed.');
  }
  return data as CvIntelligenceReport;
}

export async function requestDeterministicScore(
  payload: Record<string, unknown>
): Promise<DeterministicScoreBreakdown> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/scoring/evaluate', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Compatibility scoring request failed.');
  }
  return data as DeterministicScoreBreakdown;
}

export async function validateJobSourceOnServer(payload: Record<string, unknown>) {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/admin/sources/validate', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Job source authorization failed.');
  }
  return data as { authorizedByUid: string; sanitizedSource: Record<string, unknown> };
}

export async function validateVerifiedJobOnServer(payload: Record<string, unknown>) {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/admin/jobs/validate', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Job verification authorization failed.');
  }
  return data as { authorizedByUid: string; sanitizedJob: Record<string, unknown> };
}

export async function fetchAdminMonitoringSummaryOnServer(): Promise<AdminMonitoringSnapshot> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/admin/monitoring/summary', { headers });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Unable to load server monitoring telemetry.');
  }
  return data as AdminMonitoringSnapshot;
}

export async function validateAdminJobModerationOnServer(
  payload: AdminJobModerationValidateInput
): Promise<{ authorizedByUid: string; authorizedAt: string }> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/admin/jobs/moderation-validate', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Administrator job moderation validation failed.');
  }
  return data as { authorizedByUid: string; authorizedAt: string };
}

export async function validateAdminAccountGovernanceOnServer(
  payload: AdminAccountGovernanceValidateInput
): Promise<{ authorizedByUid: string; authorizedAt: string }> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/admin/accounts/governance-validate', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Administrator account governance validation failed.');
  }
  return data as { authorizedByUid: string; authorizedAt: string };
}

export async function fetchLatestGeminiDiagnosticsOnServer(): Promise<GeminiCapabilityReport | null> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/admin/diagnostics/gemini/latest', { headers });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Unable to retrieve Gemini capability report.');
  }
  return (data.report ?? null) as GeminiCapabilityReport | null;
}

export async function runGeminiDiagnosticsOnServer(): Promise<GeminiCapabilityReport> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/admin/diagnostics/gemini', {
    method: 'POST',
    headers,
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Gemini capability diagnostic run failed.');
  }
  return data as GeminiCapabilityReport;
}

export async function runDubaiJobDiscoveryOnServer(
  payload: Record<string, unknown>
): Promise<DubaiJobDiscoveryRunResult> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/discovery/run', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Dubai job discovery run failed.');
  }
  return data as DubaiJobDiscoveryRunResult;
}

export async function importVacancyUrlOnServer(payload: {
  url: string;
  sourceId?: string;
  sourceName?: string;
  sectorHint?: DubaiSector;
}): Promise<{
  checkedAt: string;
  httpStatus: number;
  vacancy: ExtractedDubaiVacancy | null;
  rejectionReason?: string;
}> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/admin/jobs/import-url', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Unable to inspect and extract vacancy URL.');
  }
  return data;
}

export async function verifyDubaiJobOnServer(
  payload: JobVerificationRequestInput
): Promise<JobVerificationReport> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/verification/verify', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Unable to verify Dubai vacancy URL.');
  }
  return data as JobVerificationReport;
}

export async function evaluateCareerMatchOnServer(
  payload: CareerMatchingSingleRequestInput
): Promise<CareerMatchEvaluation> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/matching/evaluate', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Unable to evaluate career match.');
  }
  return data as CareerMatchEvaluation;
}

export async function rankCareerMatchesOnServer(
  payload: CareerMatchingRankRequestInput
): Promise<RankedCareerMatchesResult> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/matching/rank', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Unable to rank verified Dubai jobs.');
  }
  return data as RankedCareerMatchesResult;
}

export async function generateTailoredApplicationPackageOnServer(
  payload: TailoredCvGenerateRequestInput
): Promise<TailoredApplicationPackage> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/cv/tailor', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Unable to generate tailored CV and cover letter.');
  }
  return data as TailoredApplicationPackage;
}

export async function exportTailoredDocumentOnServer(
  payload: TailoredDocumentExportRequestInput
): Promise<{ fileName: string; sizeBytes: number }> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/cv/export', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    let errorMessage = 'Unable to export tailored document.';
    try {
      const errData = (await res.json()) as { error?: string };
      if (errData.error) errorMessage = errData.error;
    } catch {
      // ignore non-JSON body
    }
    throw new Error(errorMessage);
  }

  const blob = await res.blob();
  const headerName = res.headers.get('X-Export-Filename');
  const fallbackName = `Tailored_${payload.documentKind}_${Date.now()}.${payload.format}`;
  const fileName = headerName || fallbackName;

  const objectUrl = URL.createObjectURL(blob);
  try {
    const anchor = document.createElement('a');
    anchor.href = objectUrl;
    anchor.download = fileName;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  } finally {
    URL.revokeObjectURL(objectUrl);
  }

  return { fileName, sizeBytes: blob.size };
}

export async function prepareApplicationOnServer(
  payload: PrepareApplicationRequestInput
): Promise<ApplicationPreparationResult> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/applications/prepare', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Unable to prepare application package.');
  }
  return data as ApplicationPreparationResult;
}

export async function validateApplicationOnServer(
  payload: ValidateApplicationRequestInput
): Promise<ApplicationValidationReport> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/applications/validate', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Unable to validate application fields and documents.');
  }
  return data as ApplicationValidationReport;
}

export async function submitApplicationOnServer(
  payload: SubmitApplicationRequestInput
): Promise<ApplicationSubmissionResult> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/applications/submit', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Unable to process application submission.');
  }
  return data as ApplicationSubmissionResult;
}

export async function runQaEvaluationOnServer(
  payload: QaEvaluationRequestInput
): Promise<QaEvaluationReport> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/qa/evaluate', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Unable to execute Quality Assurance evaluation.');
  }
  return data as QaEvaluationReport;
}

