import express, { Router } from 'express';
import { MAX_CV_UPLOAD_BYTES } from '../../src/shared/constants.ts';
import { agentOrchestrator } from '../agents/orchestrator.ts';
import { extractGeminiErrorDetails, isGeminiConfigured } from '../ai/geminiClient.ts';
import {
  readLatestCapabilityReportSnapshot,
  runGeminiCapabilityDiagnostics,
} from '../ai/geminiDiagnosticsService.ts';
import { getAdminMonitoringSnapshot, QuotaRateLimitError } from '../ai/quotaManager.ts';
import {
  adminAccountGovernanceValidateSchema,
  cvAnalyzeRequestSchema,
  intelligenceReadinessRequestSchema,
} from '../schemas/applicant.schema.ts';
import {
  prepareApplicationRequestSchema,
  submitApplicationRequestSchema,
  tailoredCvGenerateRequestSchema,
  tailoredDocumentExportRequestSchema,
  validateApplicationRequestSchema,
} from '../schemas/application.schema.ts';
import {
  adminFeedInspectSchema,
  adminImportVacancyUrlSchema,
  adminJobModerationValidateSchema,
  discoveryRunRequestSchema,
  jobSourceInputSchema,
  jobVerificationRequestSchema,
  verifiedJobInputSchema,
} from '../schemas/job.schema.ts';
import {
  careerMatchingRankRequestSchema,
  careerMatchingSingleRequestSchema,
  deterministicScoreRequestSchema,
  qaEvaluationRequestSchema,
} from '../schemas/match.schema.ts';
import { getRecentSecurityAuditEvents, recordSecurityAuditEvent } from '../security/audit.ts';
import {
  assertApplicantOwnership,
  FirestoreAuthorityError,
  requireAdminRole,
  requireAnySignedInAuth,
  requireVerifiedAuth,
  resolveAuthoritativeJobStatuses,
  verifyAuthoritativeApplicantConsent,
  verifyAuthoritativeApplicationForSubmission,
  verifyAuthoritativeJobVerified,
  type AuthenticatedRequest,
} from '../security/authorization.ts';
import { detectForbiddenCredentialKeys } from '../security/validation.ts';
import { createHttpRateLimiter } from '../security/rateLimit.ts';
import { ApplicationAuthorizationError } from '../services/applicationService.ts';
import { runModularJobDiscovery } from '../services/jobDiscoveryService.ts';
import {
  CvValidationError,
  validateAdultRegistration,
  validateAndExtractCvDocument,
  validateProfileUpdate,
} from '../services/profileService.ts';

export const apiRouter = Router();

const generalApiRateLimiter = createHttpRateLimiter({
  windowMs: 60_000,
  maxRequests: 120,
  keyPrefix: 'api_general',
  skipPaths: ['/health'],
  message: 'API rate limit exceeded. Please wait briefly before retrying.',
});

const heavyRouteRateLimiter = createHttpRateLimiter({
  windowMs: 60_000,
  maxRequests: 25,
  keyPrefix: 'api_heavy',
  message: 'Too many document or discovery requests in one minute. Please pause briefly.',
});

apiRouter.use((_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
});
apiRouter.use(generalApiRateLimiter);

function sendAiRouteError(
  res: express.Response,
  error: unknown,
  fallbackMessage: string,
  defaultStatusCode = 500
): void {
  if (error instanceof QuotaRateLimitError) {
    res.setHeader('Retry-After', String(Math.max(1, Math.ceil(error.retryAfterMs / 1000))));
    res.status(429).json({ error: error.message });
    return;
  }
  if (error instanceof FirestoreAuthorityError || error instanceof ApplicationAuthorizationError) {
    res.status(error.statusCode).json({ error: error.message });
    return;
  }

  const details = extractGeminiErrorDetails(error);
  const message = details.message || fallbackMessage;
  const statusCode = message.includes('GEMINI_API_KEY')
    ? 503
    : details.statusCode && details.statusCode >= 400 && details.statusCode < 600
      ? details.statusCode
      : defaultStatusCode;

  if (statusCode === 429) {
    res.setHeader('Retry-After', '15');
  }
  const safeMessage =
    statusCode >= 500 && !message.includes('GEMINI_API_KEY') ? fallbackMessage : message;
  res.status(statusCode).json({ error: safeMessage });
}

apiRouter.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'jobbridge-ai-server',
    geminiConfigured: isGeminiConfigured(),
    minimumApplicantAge: 18,
    autoSubmissionAllowed: false,
    maxCvUploadBytes: MAX_CV_UPLOAD_BYTES,
  });
});

apiRouter.get('/auth/session', requireAnySignedInAuth, (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  res.json({
    uid: user.uid,
    email: user.email,
    emailVerified: user.emailVerified,
    role: user.role,
  });
});

apiRouter.post('/registration/validate', requireVerifiedAuth, (req: AuthenticatedRequest, res) => {
  const result = validateAdultRegistration(req.body);
  if (!result.ok) {
    res.status(400).json({
      error: 'Applicant registration validation failed.',
      fieldErrors: result.errors,
    });
    return;
  }

  res.json({
    uid: req.authUser?.uid,
    ...result.data,
  });
});

apiRouter.post('/profile/validate', requireVerifiedAuth, (req: AuthenticatedRequest, res) => {
  const body = req.body as {
    profile?: unknown;
    counts?: { educationCount?: number; experienceCount?: number; skillCount?: number };
  };
  const payload = body?.profile !== undefined ? body.profile : req.body;
  const counts = body?.counts;

  const result = validateProfileUpdate(payload, counts);
  if (!result.ok) {
    res.status(400).json({
      error: 'Applicant profile update validation failed.',
      fieldErrors: result.errors,
    });
    return;
  }

  res.json({
    uid: req.authUser?.uid,
    ...result.data,
  });
});

apiRouter.post(
  '/intelligence/readiness',
  requireVerifiedAuth,
  async (req: AuthenticatedRequest, res) => {
    const parsed = intelligenceReadinessRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Valid confirmed-adult applicant profile with explicit AI consent is required.',
        issues: parsed.error.issues,
      });
      return;
    }

    try {
      await verifyAuthoritativeApplicantConsent(req.authUser!, req.authUser!.uid);
      const brief = await agentOrchestrator.evaluateProfileReadiness(parsed.data, {
        callerUid: req.authUser?.uid,
      });
      res.json(brief);
    } catch (error) {
      sendAiRouteError(res, error, 'Unable to complete AI readiness evaluation.');
    }
  }
);

apiRouter.post(
  '/cv/analyze',
  requireVerifiedAuth,
  express.json({ limit: '7500kb' }),
  async (req: AuthenticatedRequest, res) => {
    const parsed = cvAnalyzeRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Invalid CV upload request or missing 18+/AI consent context.',
        issues: parsed.error.issues,
      });
      return;
    }

    let rawBuffer: Buffer | null = null;
    try {
      await verifyAuthoritativeApplicantConsent(req.authUser!, req.authUser!.uid);
      rawBuffer = Buffer.from(parsed.data.fileBase64, 'base64');
      const extractedDoc = await validateAndExtractCvDocument({
        buffer: rawBuffer,
        rawFileName: parsed.data.fileName,
        declaredMimeType: parsed.data.mimeType,
      });

      const report = await agentOrchestrator.analyzeCvDocument(
        extractedDoc,
        parsed.data.comparisonContext,
        { callerUid: req.authUser?.uid }
      );
      res.json(report);
    } catch (error) {
      if (error instanceof CvValidationError) {
        res.status(error.statusCode).json({ error: error.message });
        return;
      }
      sendAiRouteError(res, error, 'Unable to analyze the uploaded CV document.');
    } finally {
      // Explicitly release temporary binary reference after in-memory processing
      rawBuffer = null;
    }
  }
);

apiRouter.post('/scoring/evaluate', requireVerifiedAuth, (req: AuthenticatedRequest, res) => {
  const parsed = deterministicScoreRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: 'Invalid scoring parameters.',
      issues: parsed.error.issues,
    });
    return;
  }

  const breakdown = agentOrchestrator.computeDeterministicScore(parsed.data);
  res.json(breakdown);
});

apiRouter.post('/admin/sources/validate', requireAdminRole, (req: AuthenticatedRequest, res) => {
  const parsed = jobSourceInputSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: 'Invalid job source payload.',
      issues: parsed.error.issues,
    });
    return;
  }

  res.json({
    authorizedByUid: req.authUser?.uid,
    sanitizedSource: parsed.data,
  });
});

apiRouter.post('/admin/jobs/validate', requireAdminRole, (req: AuthenticatedRequest, res) => {
  const parsed = verifiedJobInputSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: 'Invalid verified job payload.',
      issues: parsed.error.issues,
    });
    return;
  }

  res.json({
    authorizedByUid: req.authUser?.uid,
    sanitizedJob: parsed.data,
  });
});

apiRouter.get('/admin/monitoring/summary', requireAdminRole, (_req: AuthenticatedRequest, res) => {
  res.json(getAdminMonitoringSnapshot());
});

apiRouter.get('/admin/security/audit', requireAdminRole, (_req: AuthenticatedRequest, res) => {
  res.json({ events: getRecentSecurityAuditEvents() });
});

apiRouter.post(
  '/admin/jobs/moderation-validate',
  requireAdminRole,
  (req: AuthenticatedRequest, res) => {
    const parsed = adminJobModerationValidateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid job moderation request.',
        issues: parsed.error.issues,
      });
      return;
    }

    if (parsed.data.action === 'moderate_status' && (!parsed.data.jobId || !parsed.data.nextStatus)) {
      res.status(400).json({ error: 'jobId and nextStatus are required for status moderation.' });
      return;
    }

    if (
      parsed.data.action === 'archive_duplicates' &&
      (!parsed.data.canonicalJobId ||
        !parsed.data.duplicateJobIds ||
        parsed.data.duplicateJobIds.length === 0)
    ) {
      res.status(400).json({
        error: 'canonicalJobId and at least one duplicateJobId are required to archive duplicates.',
      });
      return;
    }

    res.json({
      authorizedByUid: req.authUser!.uid,
      authorizedAt: new Date().toISOString(),
      validated: parsed.data,
    });
  }
);

apiRouter.post(
  '/admin/accounts/governance-validate',
  requireAdminRole,
  (req: AuthenticatedRequest, res) => {
    const parsed = adminAccountGovernanceValidateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid account governance payload.',
        issues: parsed.error.issues,
      });
      return;
    }

    if (parsed.data.targetUid === req.authUser!.uid && parsed.data.accountStatus === 'suspended') {
      res.status(400).json({
        error: 'Administrators cannot suspend their own currently signed-in administrator account.',
      });
      return;
    }

    res.json({
      authorizedByUid: req.authUser!.uid,
      authorizedAt: new Date().toISOString(),
      validated: parsed.data,
    });
  }
);

apiRouter.get(
  '/admin/diagnostics/gemini/latest',
  requireAdminRole,
  async (_req: AuthenticatedRequest, res) => {
    const report = await readLatestCapabilityReportSnapshot();
    res.json({ report });
  }
);

apiRouter.post(
  '/admin/diagnostics/gemini',
  requireAdminRole,
  async (_req: AuthenticatedRequest, res) => {
    try {
      const report = await runGeminiCapabilityDiagnostics();
      res.json(report);
    } catch {
      res.status(500).json({
        error: 'Unable to complete Gemini capability diagnostics.',
      });
    }
  }
);

apiRouter.post(
  '/admin/discovery/inspect',
  heavyRouteRateLimiter,
  requireAdminRole,
  async (req: AuthenticatedRequest, res) => {
    const parsed = adminFeedInspectSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Invalid permitted feed or curated URL inspection request.',
        issues: parsed.error.issues,
      });
      return;
    }

    try {
      const result = await runModularJobDiscovery(parsed.data.mode, {
        sectorLabel: 'Dubai Verified Employment',
        allowedDomains: parsed.data.allowedDomains,
        sourceName: parsed.data.sourceName,
        ...(parsed.data.mode === 'permitted_public_feed'
          ? { permittedFeedUrl: parsed.data.url }
          : { adminCuratedUrl: parsed.data.url }),
      });
      res.json(result);
    } catch {
      res.status(400).json({
        error: 'Unable to inspect external job source URL. Verify the HTTPS domain is permitted and reachable.',
      });
    }
  }
);

apiRouter.post('/discovery/run', heavyRouteRateLimiter, requireVerifiedAuth, async (req: AuthenticatedRequest, res) => {
  const parsed = discoveryRunRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: 'Valid confirmed-adult profile, AI consent, and discovery adapters are required.',
      issues: parsed.error.issues,
    });
    return;
  }

  const isAdminUser = req.authUser?.role === 'admin';
  const activeDomains = parsed.data.sources
    .filter((s) => s.status === 'active')
    .map((s) => s.domain.trim().toLowerCase().replace(/^https?:\/\//, '').split('/')[0])
    .filter(Boolean);

  // Defense-in-depth: non-admins may only inspect direct URLs belonging to active registered job_sources
  const filteredAdminUrls = isAdminUser
    ? parsed.data.adminImportedUrls
    : parsed.data.adminImportedUrls.filter((rawUrl) => {
        try {
          const host = new URL(rawUrl).hostname.toLowerCase();
          return activeDomains.some((d) => host === d || host.endsWith(`.${d}`));
        } catch {
          return false;
        }
      });

  try {
    await verifyAuthoritativeApplicantConsent(req.authUser!, req.authUser!.uid);
    const result = await agentOrchestrator.discoverDubaiJobs(
      {
        ...parsed.data,
        adminImportedUrls: filteredAdminUrls,
      },
      { callerUid: req.authUser?.uid }
    );
    res.json(result);
  } catch (error) {
    sendAiRouteError(res, error, 'Unable to execute Dubai job discovery run.');
  }
});

apiRouter.post(
  '/admin/jobs/import-url',
  requireAdminRole,
  async (req: AuthenticatedRequest, res) => {
    const parsed = adminImportVacancyUrlSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Valid HTTPS vacancy URL is required for administrator import.',
        issues: parsed.error.issues,
      });
      return;
    }

    try {
      const result = await agentOrchestrator.extractAdminImportedVacancy(parsed.data, {
        callerUid: req.authUser?.uid,
      });
      res.json(result);
    } catch (error) {
      sendAiRouteError(res, error, 'Unable to extract vacancy from the supplied URL.', 400);
    }
  }
);

apiRouter.post('/verification/verify', requireVerifiedAuth, async (req: AuthenticatedRequest, res) => {
  const parsed = jobVerificationRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: 'Valid vacancy title, stated employer name, and HTTPS original URL are required.',
      issues: parsed.error.issues,
    });
    return;
  }

  try {
    if (req.authUser?.role !== 'admin') {
      await verifyAuthoritativeApplicantConsent(req.authUser!, req.authUser!.uid);
    }
    const report = await agentOrchestrator.verifyJobVacancy(parsed.data, {
      callerUid: req.authUser?.uid,
    });
    res.json(report);
  } catch (error) {
    sendAiRouteError(
      res,
      error,
      'Unable to run 12-point verification on the supplied vacancy URL.',
      400
    );
  }
});

apiRouter.post('/matching/evaluate', requireVerifiedAuth, async (req: AuthenticatedRequest, res) => {
  const parsed = careerMatchingSingleRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: 'Valid confirmed-adult applicant profile and verified vacancy are required.',
      issues: parsed.error.issues,
    });
    return;
  }

  if (
    req.authUser?.role !== 'admin' &&
    parsed.data.applicantProfile.uid !== req.authUser?.uid
  ) {
    res.status(403).json({ error: 'Cannot evaluate matches on behalf of another applicant.' });
    return;
  }

  try {
    await verifyAuthoritativeApplicantConsent(req.authUser!, parsed.data.applicantProfile.uid);
    const statuses = await resolveAuthoritativeJobStatuses(req.authUser!, [parsed.data.vacancy.id]);
    const authoritativeStatus = statuses.get(parsed.data.vacancy.id) ?? 'under_review';
    const evaluation = agentOrchestrator.evaluateCareerMatch({
      ...parsed.data,
      vacancy: {
        ...parsed.data.vacancy,
        verificationStatus: authoritativeStatus,
      },
    });
    res.json(evaluation);
  } catch (error) {
    sendAiRouteError(res, error, 'Unable to verify applicant profile or vacancy status.');
  }
});

apiRouter.post('/matching/rank', requireVerifiedAuth, async (req: AuthenticatedRequest, res) => {
  const parsed = careerMatchingRankRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: 'Valid confirmed-adult applicant profile and verified vacancies list are required.',
      issues: parsed.error.issues,
    });
    return;
  }

  if (
    req.authUser?.role !== 'admin' &&
    parsed.data.applicantProfile.uid !== req.authUser?.uid
  ) {
    res.status(403).json({ error: 'Cannot rank jobs on behalf of another applicant.' });
    return;
  }

  try {
    await verifyAuthoritativeApplicantConsent(req.authUser!, parsed.data.applicantProfile.uid);
    const statuses = await resolveAuthoritativeJobStatuses(
      req.authUser!,
      parsed.data.vacancies.map((v) => v.id)
    );
    const verifiedVacancies = parsed.data.vacancies.map((v) => ({
      ...v,
      verificationStatus: statuses.get(v.id) ?? 'under_review',
    }));
    const ranked = agentOrchestrator.rankCareerMatches({
      ...parsed.data,
      vacancies: verifiedVacancies,
    });
    res.json(ranked);
  } catch (error) {
    sendAiRouteError(res, error, 'Unable to verify applicant profile or rank vacancies.');
  }
});

apiRouter.post('/cv/tailor', requireVerifiedAuth, async (req: AuthenticatedRequest, res) => {
  const parsed = tailoredCvGenerateRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: 'Valid confirmed-adult profile, AI consent, and selected verified job are required.',
      issues: parsed.error.issues,
    });
    return;
  }

  if (
    req.authUser?.role !== 'admin' &&
    parsed.data.applicantProfile.uid !== req.authUser?.uid
  ) {
    res.status(403).json({ error: 'Cannot generate CV or cover letter for another applicant.' });
    return;
  }

  try {
    await verifyAuthoritativeApplicantConsent(req.authUser!, parsed.data.applicantProfile.uid);
    await verifyAuthoritativeJobVerified(req.authUser!, parsed.data.selectedJob.id);
    const pkg = await agentOrchestrator.generateTailoredApplicationPackage(parsed.data, {
      callerUid: req.authUser?.uid,
    });
    res.json(pkg);
  } catch (error) {
    sendAiRouteError(res, error, 'Unable to generate tailored CV and cover letter.');
  }
});

apiRouter.post('/cv/export', requireVerifiedAuth, async (req: AuthenticatedRequest, res) => {
  const parsed = tailoredDocumentExportRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: 'Invalid tailored CV/Cover Letter export payload.',
      issues: parsed.error.issues,
    });
    return;
  }

  try {
    if (req.authUser?.role !== 'admin') {
      await verifyAuthoritativeApplicantConsent(req.authUser!, req.authUser!.uid);
    }
    const { fileName, mimeType, buffer } = await agentOrchestrator.exportTailoredDocument(parsed.data);

    const safeFileName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_') || 'Tailored_Document';

    res.setHeader('Content-Type', mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${safeFileName}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Export-Filename', safeFileName);
    res.send(buffer);
  } catch (error) {
    sendAiRouteError(res, error, 'Unable to export ATS-formatted document.');
  }
});

apiRouter.post(
  '/applications/prepare',
  requireVerifiedAuth,
  async (req: AuthenticatedRequest, res) => {
    const parsed = prepareApplicationRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid application preparation request.',
        issues: parsed.error.issues,
      });
      return;
    }

    const ownership = assertApplicantOwnership(
      req.authUser,
      parsed.data.applicantProfile.uid,
      { allowAdmin: true }
    );
    if (!ownership.allowed) {
      res.status(ownership.statusCode).json({ error: ownership.reason });
      return;
    }

    try {
      await verifyAuthoritativeApplicantConsent(req.authUser!, parsed.data.applicantProfile.uid);
      await verifyAuthoritativeJobVerified(req.authUser!, parsed.data.selectedJob.id);
      const result = await agentOrchestrator.prepareJobApplicationPackage(parsed.data, {
        callerUid: req.authUser?.uid,
      });
      res.json(result);
    } catch (error) {
      sendAiRouteError(res, error, 'Unable to prepare tailored application package.');
    }
  }
);

apiRouter.post(
  '/applications/validate',
  requireVerifiedAuth,
  (req: AuthenticatedRequest, res) => {
    const parsed = validateApplicationRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid application validation payload.',
        issues: parsed.error.issues,
      });
      return;
    }

    const report = agentOrchestrator.validateJobApplicationPackage(parsed.data);
    res.json(report);
  }
);

apiRouter.post(
  '/applications/submit',
  requireVerifiedAuth,
  async (req: AuthenticatedRequest, res) => {
    const parsed = submitApplicationRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid application submission payload.',
        issues: parsed.error.issues,
      });
      return;
    }

    try {
      await verifyAuthoritativeApplicationForSubmission(req.authUser!, {
        applicationId: parsed.data.applicationId,
        jobId: parsed.data.jobId,
        applicantUid: parsed.data.applicantUid,
      });
      const result = await agentOrchestrator.submitAuthorizedJobApplication(
        req.authUser!.uid,
        parsed.data
      );
      recordSecurityAuditEvent({
        actorUid: req.authUser!.uid,
        actorRole: req.authUser!.role,
        action: 'application.submit',
        targetResource: `applications/${parsed.data.applicationId}`,
        outcome: 'recorded',
        summary: `Authorized submission outcome: ${result.outcome} (${result.resultingStatus})`,
      });
      res.json(result);
    } catch (error) {
      if (error instanceof ApplicationAuthorizationError || error instanceof FirestoreAuthorityError) {
        recordSecurityAuditEvent({
          actorUid: req.authUser!.uid,
          actorRole: req.authUser!.role,
          action: 'application.submit',
          targetResource: `applications/${parsed.data.applicationId}`,
          outcome: 'denied',
          summary: error.message,
        });
        res.status(error.statusCode).json({ error: error.message });
        return;
      }
      res.status(500).json({
        error: 'Unable to process authorized application submission.',
      });
    }
  }
);

apiRouter.post('/qa/evaluate', requireVerifiedAuth, (req: AuthenticatedRequest, res) => {
  const rawBody =
    req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : null;
  const rawHasForbiddenCreds = rawBody?.application
    ? Boolean(detectForbiddenCredentialKeys(rawBody.application))
    : false;

  const parsed = qaEvaluationRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message || 'Invalid QA evaluation request payload.',
      issues: parsed.error.issues,
    });
    return;
  }

  if (parsed.data.applicantProfile) {
    const profileOwner = assertApplicantOwnership(req.authUser, parsed.data.applicantProfile.uid, {
      allowAdmin: true,
    });
    if (!profileOwner.allowed) {
      res.status(profileOwner.statusCode).json({
        error: 'Cannot run Quality Assurance evaluation on another applicant profile.',
      });
      return;
    }
  }

  if (parsed.data.application) {
    const appOwner = assertApplicantOwnership(req.authUser, parsed.data.application.applicantUid, {
      allowAdmin: true,
    });
    if (!appOwner.allowed) {
      res.status(appOwner.statusCode).json({
        error: 'Cannot run Quality Assurance evaluation on another applicant application.',
      });
      return;
    }
  }

  const sanitizedInput =
    rawHasForbiddenCreds && parsed.data.application
      ? {
          ...parsed.data,
          application: {
            ...parsed.data.application,
            hasForbiddenCredentialKeys: true,
          },
        }
      : parsed.data;

  try {
    const report = agentOrchestrator.evaluateQualityAssurance(sanitizedInput);
    res.json(report);
  } catch {
    res.status(500).json({
      error: 'Unable to complete deterministic QA evaluation.',
    });
  }
});

apiRouter.use((_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});
