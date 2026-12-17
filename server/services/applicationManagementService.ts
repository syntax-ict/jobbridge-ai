import { WORK_AUTHORIZATION_OPTIONS } from '../../src/shared/constants.ts';
import type {
  PrepareApplicationRequestInput,
  SubmitApplicationRequestInput,
  ValidateApplicationRequestInput,
} from '../../src/shared/schemas.ts';
import type {
  ApplicationDocumentCheckResult,
  ApplicationPreparationResult,
  ApplicationSharedAnswer,
  ApplicationSharedApplicantField,
  ApplicationSubmissionResult,
  ApplicationValidationReport,
  TailoredApplicationPackage,
} from '../../src/shared/types.ts';
import { verifyExplicitApplicantApproval } from './applicationGuardService.ts';
import {
  enforceFactualCvGuardrails,
  generateTailoredCvAndCoverLetter,
} from './cvTailoringService.ts';
import { assertSafePublicUrl } from './safePublicFetch.ts';

export class ApplicationAuthorizationError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 403) {
    super(message);
    this.name = 'ApplicationAuthorizationError';
    this.statusCode = statusCode;
  }
}

interface PermittedIntegrationConfig {
  providerName: string;
  endpointUrl: string;
  allowedSourceIds?: string[];
  allowedHosts?: string[];
}

function loadPermittedIntegrationForVacancy(
  sourceId: string | undefined,
  officialApplicationUrl: string
): PermittedIntegrationConfig | null {
  const rawConfig = process.env.PERMITTED_EMPLOYER_ATS_ENDPOINTS?.trim();
  if (!rawConfig) return null;

  try {
    const parsed = JSON.parse(rawConfig) as PermittedIntegrationConfig[];
    if (!Array.isArray(parsed)) return null;

    let targetHost = '';
    try {
      targetHost = new URL(officialApplicationUrl).hostname.toLowerCase();
    } catch {
      targetHost = '';
    }

    for (const item of parsed) {
      if (!item || typeof item.endpointUrl !== 'string' || !item.endpointUrl.startsWith('https://')) {
        continue;
      }
      const sourceMatch =
        Boolean(sourceId) &&
        Array.isArray(item.allowedSourceIds) &&
        item.allowedSourceIds.includes(sourceId!);
      const hostMatch =
        Boolean(targetHost) &&
        Array.isArray(item.allowedHosts) &&
        item.allowedHosts.some((h) => targetHost === h.toLowerCase() || targetHost.endsWith(`.${h.toLowerCase()}`));

      if (sourceMatch || hostMatch) {
        return {
          providerName: item.providerName || 'Permitted Employer ATS',
          endpointUrl: item.endpointUrl,
          allowedSourceIds: item.allowedSourceIds,
          allowedHosts: item.allowedHosts,
        };
      }
    }
    return null;
  } catch {
    return null;
  }
}

function countWords(text: string): number {
  return text
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 0).length;
}

export function checkAttachedApplicationDocuments(input: {
  cvDocumentTitle: string;
  cv: ValidateApplicationRequestInput['cv'];
  coverLetter: ValidateApplicationRequestInput['coverLetter'];
}): ApplicationDocumentCheckResult {
  const issues: string[] = [];

  const cvTitleTrimmed = input.cvDocumentTitle.trim();
  const hasCvHeader =
    input.cv.header.fullName.trim().length >= 2 &&
    input.cv.header.email.trim().includes('@') &&
    input.cv.header.phoneNumber.trim().length >= 4;
  const hasCvSummary = input.cv.professionalSummary.trim().length >= 20;
  const hasCvSubstance =
    input.cv.workExperience.length > 0 ||
    input.cv.education.length > 0 ||
    input.cv.technicalSkills.length > 0 ||
    input.cv.coreCompetencies.length > 0;

  if (!hasCvHeader) {
    issues.push('Tailored CV header is missing full name, email, or phone number.');
  }
  if (!hasCvSummary) {
    issues.push('Tailored CV professional summary must be at least 20 characters.');
  }
  if (!hasCvSubstance) {
    issues.push('Tailored CV must include at least one experience, education, or confirmed skill entry.');
  }

  const coverLetterFullText = [
    input.coverLetter.openingParagraph,
    ...input.coverLetter.bodyParagraphs,
    input.coverLetter.closingParagraph,
  ].join(' ');
  const coverLetterWordCount = countWords(coverLetterFullText);

  const coverLetterAttached =
    input.coverLetter.subjectLine.trim().length >= 3 &&
    input.coverLetter.openingParagraph.trim().length >= 15 &&
    input.coverLetter.bodyParagraphs.length >= 1 &&
    input.coverLetter.closingParagraph.trim().length >= 15;

  if (!coverLetterAttached) {
    issues.push('Employer-specific cover letter is incomplete or missing required paragraphs.');
  } else if (coverLetterWordCount < 45) {
    issues.push('Cover letter appears too short (under 45 words) for an official employer submission.');
  }

  const cvAttached = cvTitleTrimmed.length >= 2 && hasCvHeader && hasCvSummary;
  const cvReadyForExport = cvAttached && hasCvSubstance;

  return {
    cvAttached,
    cvFileName: cvTitleTrimmed.endsWith('.docx') || cvTitleTrimmed.endsWith('.pdf')
      ? cvTitleTrimmed
      : `${cvTitleTrimmed.replace(/[^a-zA-Z0-9._-]+/g, '_')}.docx`,
    cvMimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    cvReadyForExport,
    coverLetterAttached,
    coverLetterWordCount,
    issues,
    allDocumentsValid: cvAttached && cvReadyForExport && coverLetterAttached && issues.length === 0,
  };
}

export function validateApplicationPackage(
  input: ValidateApplicationRequestInput
): ApplicationValidationReport {
  const missingRequiredFields: string[] = [];
  const blockingIssues: string[] = [];
  const warnings: string[] = [];

  if (!input.applicantProfile.fullName || input.applicantProfile.fullName.trim().length < 2) {
    missingRequiredFields.push('Full Legal Name');
  }
  if (!input.applicantProfile.email || !input.applicantProfile.email.includes('@')) {
    missingRequiredFields.push('Verified Email Address');
  }
  if (!input.applicantProfile.phoneNumber || input.applicantProfile.phoneNumber.trim().length < 6) {
    missingRequiredFields.push('Contact Phone Number');
  }
  if (!input.applicantProfile.nationality || input.applicantProfile.nationality.trim().length < 2) {
    missingRequiredFields.push('Nationality');
  }
  if (!input.officialApplicationUrl || !input.officialApplicationUrl.startsWith('https://')) {
    missingRequiredFields.push('Official HTTPS Employer Application URL');
  }
  if (!input.applicantProfile.isAdultConfirmed) {
    blockingIssues.push('Confirmed adult status (18+) is required before preparing an application.');
  }
  if (!input.applicantProfile.aiProcessingConsent) {
    blockingIssues.push('Explicit AI processing consent is required before preparing an application.');
  }

  if (input.applicantProfile.passportStatus === 'not_yet_issued') {
    warnings.push(
      'Your passport status is recorded as "Not Yet Issued". UAE employment visa processing requires a valid passport with 6+ months validity.'
    );
  }

  const docCheck = checkAttachedApplicationDocuments({
    cvDocumentTitle: input.cvDocumentTitle,
    cv: input.cv,
    coverLetter: input.coverLetter,
  });

  if (!docCheck.allDocumentsValid) {
    blockingIssues.push(...docCheck.issues);
  }

  if (missingRequiredFields.length > 0) {
    blockingIssues.push(
      `Missing mandatory applicant fields: ${missingRequiredFields.join(', ')}.`
    );
  }

  const unverifiedAnswers = input.sharedAnswers.filter(
    (item) => item.requiresApplicantVerification || /\[verify\]|\[confirm\]/i.test(item.answer)
  );
  if (unverifiedAnswers.length > 0) {
    warnings.push(
      `${unverifiedAnswers.length} screening answer(s) ask you to verify factual details (such as notice period, license availability, or visa preference) before approving.`
    );
  }

  const requiredFieldsValid = missingRequiredFields.length === 0;
  const readyForApplicantApproval =
    requiredFieldsValid && docCheck.allDocumentsValid && blockingIssues.length === 0;

  return {
    validatedAt: new Date().toISOString(),
    requiredFieldsValid,
    missingRequiredFields,
    attachedDocumentsCheck: docCheck,
    securityComplianceChecks: {
      noThirdPartyPasswordsStored: true,
      noCaptchaOrLoginBypass: true,
      noFabricatedReferenceNumbers: true,
      individualAuthorizationRequired: true,
    },
    readyForApplicantApproval,
    blockingIssues,
    warnings,
  };
}

export function buildAvailableApplicantFields(
  profile: PrepareApplicationRequestInput['applicantProfile']
): ApplicationSharedApplicantField[] {
  const workAuthLabel =
    WORK_AUTHORIZATION_OPTIONS.find((w) => w.value === profile.workAuthorizationStatus)?.label ??
    profile.workAuthorizationStatus;

  const fields: ApplicationSharedApplicantField[] = [
    { label: 'Full Name', value: profile.fullName },
    { label: 'Email Address', value: profile.email },
    { label: 'Phone Number', value: profile.phoneNumber },
    { label: 'Current Location', value: `${profile.currentCity}, ${profile.currentCountry}` },
    { label: 'Nationality', value: profile.nationality },
    { label: 'UAE Work Authorization', value: workAuthLabel },
    { label: 'Passport Readiness', value: profile.passportStatus.replace(/_/g, ' ') },
    { label: 'Relocation & Notice', value: `${profile.relocationReadiness.replace(/_/g, ' ')} (${profile.availability.replace(/_/g, ' ')})` },
  ];

  if (profile.portfolioUrl) {
    fields.push({ label: 'Portfolio URL', value: profile.portfolioUrl });
  }

  return fields;
}

export async function prepareApplicationForApprovedMatch(
  input: PrepareApplicationRequestInput,
  options?: { callerUid?: string }
): Promise<ApplicationPreparationResult> {
  if (input.applicantProfile.isAdultConfirmed !== true) {
    throw new ApplicationAuthorizationError(
      'Confirmed adult status (18+) is required before preparing an application.',
      403
    );
  }
  if (input.applicantProfile.aiProcessingConsent !== true) {
    throw new ApplicationAuthorizationError(
      'Explicit AI processing consent is required before preparing an application.',
      403
    );
  }
  if (input.selectedJob.verificationStatus !== 'verified') {
    throw new ApplicationAuthorizationError(
      'Only administrator-verified Dubai vacancies can be prepared for official application.',
      403
    );
  }

  let tailoredPackage: TailoredApplicationPackage;

  if (input.existingTailoredPackage) {
    const existingPkg = input.existingTailoredPackage;
    tailoredPackage = enforceFactualCvGuardrails(
      {
        targetTitle: existingPkg.cv.header.targetTitle,
        professionalSummary: existingPkg.cv.professionalSummary,
        coreCompetencies: existingPkg.cv.coreCompetencies,
        workExperienceBullets: existingPkg.cv.workExperience.map((w) => ({
          employer: w.employer,
          jobTitle: w.jobTitle,
          bulletPoints: w.bulletPoints,
        })),
        professionalAchievements: existingPkg.cv.professionalAchievements,
        technicalSkills: existingPkg.cv.technicalSkills,
        coverLetter: existingPkg.coverLetter,
        applicationAnswers: (existingPkg.applicationAnswers ?? []).map((a) => ({
          question: a.question,
          suggestedAnswer: a.answer,
          groundedFactsUsed: ['Confirmed applicant review edit'],
          requiresApplicantVerification: a.requiresApplicantVerification,
        })),
      },
      {
        applicantProfile: input.applicantProfile,
        originalCvExcerpt: input.originalCvExcerpt,
        selectedJob: input.selectedJob,
        extraEmployerRequirements: input.extraEmployerRequirements,
        customScreeningQuestions: input.customScreeningQuestions,
      }
    );
  } else {
    tailoredPackage = await generateTailoredCvAndCoverLetter(
      {
        applicantProfile: input.applicantProfile,
        originalCvExcerpt: input.originalCvExcerpt,
        selectedJob: input.selectedJob,
        extraEmployerRequirements: input.extraEmployerRequirements,
        customScreeningQuestions: input.customScreeningQuestions,
      },
      options
    );
  }

  const preparedAnswers: ApplicationSharedAnswer[] = tailoredPackage.applicationAnswers.map((item) => ({
    question: item.question,
    answer: item.suggestedAnswer,
    requiresApplicantVerification: item.requiresApplicantVerification,
  }));

  const cvFileNameBase = `Tailored_CV_${input.selectedJob.employerName}_${input.selectedJob.title}`
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .slice(0, 150);

  const validationReport = validateApplicationPackage({
    applicantProfile: {
      fullName: input.applicantProfile.fullName,
      email: input.applicantProfile.email,
      phoneNumber: input.applicantProfile.phoneNumber,
      nationality: input.applicantProfile.nationality,
      passportStatus: input.applicantProfile.passportStatus,
      workAuthorizationStatus: input.applicantProfile.workAuthorizationStatus,
      isAdultConfirmed: input.applicantProfile.isAdultConfirmed,
      aiProcessingConsent: input.applicantProfile.aiProcessingConsent,
    },
    jobId: input.selectedJob.id,
    employerName: input.selectedJob.employerName,
    jobTitle: input.selectedJob.title,
    officialApplicationUrl: input.selectedJob.officialApplicationUrl,
    cvDocumentTitle: `${cvFileNameBase}.docx`,
    cv: tailoredPackage.cv,
    coverLetter: tailoredPackage.coverLetter,
    sharedAnswers: preparedAnswers,
  });

  const permittedIntegration = loadPermittedIntegrationForVacancy(
    input.sourceId,
    input.selectedJob.officialApplicationUrl
  );

  return {
    preparedAt: new Date().toISOString(),
    jobId: input.selectedJob.id,
    employerName: input.selectedJob.employerName,
    jobTitle: input.selectedJob.title,
    officialApplicationUrl: input.selectedJob.officialApplicationUrl,
    compatibilityScore: input.compatibilityScore,
    status: validationReport.readyForApplicantApproval ? 'awaiting_approval' : 'prepared',
    tailoredPackage,
    preparedAnswers,
    availableApplicantFields: buildAvailableApplicantFields(input.applicantProfile),
    validationReport,
    directIntegrationPermitted: Boolean(permittedIntegration),
    ...(permittedIntegration ? { directIntegrationProviderName: permittedIntegration.providerName } : {}),
  };
}

export async function submitAuthorizedApplication(
  params: {
    requestingUid: string;
    input: SubmitApplicationRequestInput;
  },
  deps?: {
    integrationOverride?: PermittedIntegrationConfig | null;
    fetcher?: typeof fetch;
    timeoutMs?: number;
  }
): Promise<ApplicationSubmissionResult> {
  const { requestingUid, input } = params;

  const authCheck = verifyExplicitApplicantApproval({
    applicantUid: input.applicantUid,
    requestingUid,
    applicantApproved: input.applicantApproved,
    applicantApprovedAt: input.applicantApprovedAt,
  });

  if (!authCheck.authorized) {
    throw new ApplicationAuthorizationError(authCheck.reason, 403);
  }

  // Validate official application URL safely (SSRF/HTTPS guard)
  await assertSafePublicUrl(input.officialApplicationUrl);

  // Check attached documents before attempting any dispatch
  const docCheck = checkAttachedApplicationDocuments({
    cvDocumentTitle: `${input.employerName}_${input.jobTitle}.docx`,
    cv: input.cv,
    coverLetter: input.coverLetter,
  });

  if (!docCheck.allDocumentsValid) {
    return {
      attemptedAt: new Date().toISOString(),
      jobId: input.jobId,
      employerName: input.employerName,
      jobTitle: input.jobTitle,
      officialApplicationUrl: input.officialApplicationUrl,
      outcome: 'submission_failed',
      resultingStatus: 'submission_failed',
      directIntegrationPermitted: false,
      submissionChannel: 'unsubmitted',
      outcomeMessage: `Submission blocked by pre-dispatch document validation: ${docCheck.issues.join(' ')}`,
      policyAssertions: {
        applicantApprovalVerified: true,
        noThirdPartyPasswordsStored: true,
        noCaptchaOrLoginBypass: true,
        noReferenceNumberFabricated: true,
      },
    };
  }

  const permittedIntegration =
    deps && 'integrationOverride' in deps
      ? (deps.integrationOverride ?? null)
      : loadPermittedIntegrationForVacancy(input.sourceId, input.officialApplicationUrl);

  if (!permittedIntegration) {
    // Official employer portal manual submission handoff: never fabricate reference numbers,
    // never store portal passwords, never bypass logins/CAPTCHAs, never mark 'submitted' yet.
    return {
      attemptedAt: new Date().toISOString(),
      jobId: input.jobId,
      employerName: input.employerName,
      jobTitle: input.jobTitle,
      officialApplicationUrl: input.officialApplicationUrl,
      outcome: 'portal_handoff_required',
      resultingStatus: 'approved',
      directIntegrationPermitted: false,
      submissionChannel: 'official_portal_manual',
      outcomeMessage:
        'Direct API submission is not enabled for this employer. Open the Official Application URL, submit using your prepared DOCX/PDF documents and screening answers, then confirm your real submission and reference number here.',
      policyAssertions: {
        applicantApprovalVerified: true,
        noThirdPartyPasswordsStored: true,
        noCaptchaOrLoginBypass: true,
        noReferenceNumberFabricated: true,
      },
    };
  }

  // Official permitted employer ATS integration dispatch
  const validatedEndpoint = await assertSafePublicUrl(permittedIntegration.endpointUrl);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), deps?.timeoutMs ?? 8000);
  const activeFetch = deps?.fetcher ?? fetch;

  try {
    const response = await activeFetch(validatedEndpoint.toString(), {
      method: 'POST',
      redirect: 'manual',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'JOBBRIDGE-AI-ApplicationAgent/1.0',
      },
      body: JSON.stringify({
        applicationId: input.applicationId,
        jobId: input.jobId,
        employerName: input.employerName,
        jobTitle: input.jobTitle,
        applicant: input.applicantSummary,
        cv: input.cv,
        coverLetter: input.coverLetter,
        screeningAnswers: input.sharedAnswers,
        authorizedAt: input.applicantApprovedAt,
      }),
    });

    if (!response.ok) {
      return {
        attemptedAt: new Date().toISOString(),
        jobId: input.jobId,
        employerName: input.employerName,
        jobTitle: input.jobTitle,
        officialApplicationUrl: input.officialApplicationUrl,
        outcome: 'submission_failed',
        resultingStatus: 'submission_failed',
        directIntegrationPermitted: true,
        submissionChannel: 'official_integration',
        outcomeMessage: `Official integration (${permittedIntegration.providerName}) returned HTTP ${response.status}. Status recorded as submission_failed; no confirmation number invented.`,
        policyAssertions: {
          applicantApprovalVerified: true,
          noThirdPartyPasswordsStored: true,
          noCaptchaOrLoginBypass: true,
          noReferenceNumberFabricated: true,
        },
      };
    }

    const body = (await response.json().catch(() => ({}))) as {
      referenceNumber?: unknown;
      confirmationId?: unknown;
      applicationReference?: unknown;
    };
    const rawRef =
      typeof body.referenceNumber === 'string'
        ? body.referenceNumber
        : typeof body.confirmationId === 'string'
          ? body.confirmationId
          : typeof body.applicationReference === 'string'
            ? body.applicationReference
            : undefined;
    const confirmedSubmittedAt = new Date().toISOString();
    const cleanedRef = rawRef && rawRef.trim().length >= 2 ? rawRef.trim().slice(0, 120) : undefined;

    return {
      attemptedAt: confirmedSubmittedAt,
      jobId: input.jobId,
      employerName: input.employerName,
      jobTitle: input.jobTitle,
      officialApplicationUrl: input.officialApplicationUrl,
      outcome: 'submitted',
      resultingStatus: 'submitted',
      directIntegrationPermitted: true,
      submissionChannel: 'official_integration',
      ...(cleanedRef ? { applicationReferenceNumber: cleanedRef } : {}),
      confirmedSubmittedAt,
      outcomeMessage: cleanedRef
        ? `Confirmed submission accepted by ${permittedIntegration.providerName}.`
        : `Confirmed submission accepted by ${permittedIntegration.providerName}. No confirmation reference number was returned by the employer endpoint; none was invented.`,
      policyAssertions: {
        applicantApprovalVerified: true,
        noThirdPartyPasswordsStored: true,
        noCaptchaOrLoginBypass: true,
        noReferenceNumberFabricated: true,
      },
    };
  } catch (error) {
    return {
      attemptedAt: new Date().toISOString(),
      jobId: input.jobId,
      employerName: input.employerName,
      jobTitle: input.jobTitle,
      officialApplicationUrl: input.officialApplicationUrl,
      outcome: 'submission_failed',
      resultingStatus: 'submission_failed',
      directIntegrationPermitted: true,
      submissionChannel: 'official_integration',
      outcomeMessage: `Official integration error: ${error instanceof Error ? error.message : 'Connection failed.'}`,
      policyAssertions: {
        applicantApprovalVerified: true,
        noThirdPartyPasswordsStored: true,
        noCaptchaOrLoginBypass: true,
        noReferenceNumberFabricated: true,
      },
    };
  } finally {
    clearTimeout(timer);
  }
}
