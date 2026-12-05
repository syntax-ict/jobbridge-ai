import { auth } from '../lib/firebase.ts';
import type {
  ApplicantIntelligenceBrief,
  DeterministicScoreBreakdown,
  RegistrationValidationResponse,
} from '../shared/types.ts';

async function getAuthHeaders(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in with your Google account to continue.');
  }
  const token = await user.getIdToken();
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

export async function fetchServerHealth(): Promise<{
  status: string;
  geminiConfigured: boolean;
  minimumApplicantAge: number;
  autoSubmissionAllowed: boolean;
}> {
  const res = await fetch('/api/health');
  if (!res.ok) {
    throw new Error('Unable to reach JOBBRIDGE AI server.');
  }
  return res.json();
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
