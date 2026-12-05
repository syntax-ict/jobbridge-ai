import { Router } from 'express';
import {
  deterministicScoreRequestSchema,
  intelligenceReadinessRequestSchema,
} from '../../src/shared/schemas.ts';
import { agentOrchestrator } from '../ai/agentOrchestrator.ts';
import { isGeminiConfigured } from '../ai/geminiClient.ts';
import { requireVerifiedAuth, type AuthenticatedRequest } from '../middleware/auth.ts';
import { validateAdultRegistration } from '../services/eligibilityService.ts';
import { computeDeterministicJobScore } from '../services/jobScoringService.ts';

export const apiRouter = Router();

apiRouter.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'jobbridge-ai-server',
    geminiConfigured: isGeminiConfigured(),
    minimumApplicantAge: 18,
    autoSubmissionAllowed: false,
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

apiRouter.post(
  '/intelligence/readiness',
  requireVerifiedAuth,
  async (req: AuthenticatedRequest, res) => {
    const parsed = intelligenceReadinessRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Valid confirmed-adult applicant profile data is required.',
        issues: parsed.error.issues,
      });
      return;
    }

    try {
      const brief = await agentOrchestrator.evaluateProfileReadiness(parsed.data);
      res.json(brief);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Unable to complete AI readiness evaluation.';
      const statusCode = message.includes('GEMINI_API_KEY') ? 503 : 500;
      res.status(statusCode).json({ error: message });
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

  const breakdown = computeDeterministicJobScore(parsed.data);
  res.json(breakdown);
});
