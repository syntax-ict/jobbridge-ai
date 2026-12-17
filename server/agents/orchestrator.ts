import type {
  ApplicantIntelligenceBrief,
  ApplicationPreparationResult,
  ApplicationSubmissionResult,
  ApplicationValidationReport,
  CareerMatchEvaluation,
  CvIntelligenceReport,
  DeterministicScoreBreakdown,
  DubaiJobDiscoveryRunResult,
  JobVerificationReport,
  QaEvaluationReport,
  RankedCareerMatchesResult,
  TailoredApplicationPackage,
} from '../../src/shared/types.ts';
import type {
  CvComparisonContextInput,
  IntelligenceReadinessInput,
} from '../schemas/applicant.schema.ts';
import type {
  PrepareApplicationRequestInput,
  SubmitApplicationRequestInput,
  TailoredCvGenerateRequestInput,
  TailoredDocumentExportRequestInput,
  ValidateApplicationRequestInput,
} from '../schemas/application.schema.ts';
import type {
  AdminImportVacancyUrlInput,
  DiscoveryRunRequestInput,
  JobVerificationRequestInput,
} from '../schemas/job.schema.ts';
import type {
  CareerMatchingRankRequestInput,
  CareerMatchingSingleRequestInput,
  QaEvaluationRequestInput,
  deterministicScoreRequestSchema,
} from '../schemas/match.schema.ts';
import type { ExtractedCvDocument } from '../services/profileService.ts';
import type { z } from 'zod';
import { applicantAgent } from './applicantAgent.ts';
import { applicationAgent } from './applicationAgent.ts';
import { cvAgent } from './cvAgent.ts';
import { matchingAgent } from './matchingAgent.ts';
import { qualityAgent } from './qualityAgent.ts';
import { vacancyAgent } from './vacancyAgent.ts';

type QuickScoreInput = z.infer<typeof deterministicScoreRequestSchema>;

export class AgentOrchestrator {
  async evaluateProfileReadiness(
    input: IntelligenceReadinessInput,
    options?: { callerUid?: string }
  ): Promise<ApplicantIntelligenceBrief> {
    return applicantAgent.evaluateProfileReadiness(input, options);
  }

  async analyzeCvDocument(
    extractedDoc: ExtractedCvDocument,
    comparisonContext: CvComparisonContextInput,
    options?: { callerUid?: string }
  ): Promise<CvIntelligenceReport> {
    return applicantAgent.analyzeCvDocument(extractedDoc, comparisonContext, options);
  }

  async discoverDubaiJobs(
    input: DiscoveryRunRequestInput,
    options?: { callerUid?: string }
  ): Promise<DubaiJobDiscoveryRunResult> {
    return vacancyAgent.discoverDubaiJobs(input, options);
  }

  async extractAdminImportedVacancy(
    input: AdminImportVacancyUrlInput,
    options?: { callerUid?: string }
  ) {
    return vacancyAgent.extractAdminImportedVacancy(input, options);
  }

  async verifyJobVacancy(
    input: JobVerificationRequestInput,
    options?: { callerUid?: string }
  ): Promise<JobVerificationReport> {
    return vacancyAgent.verifyJobVacancy(input, options);
  }

  computeDeterministicScore(input: QuickScoreInput): DeterministicScoreBreakdown {
    return matchingAgent.computeQuickScore(input);
  }

  evaluateCareerMatch(input: CareerMatchingSingleRequestInput): CareerMatchEvaluation {
    return matchingAgent.evaluateCareerMatch(input);
  }

  rankCareerMatches(input: CareerMatchingRankRequestInput): RankedCareerMatchesResult {
    return matchingAgent.rankCareerMatches(input);
  }

  async generateTailoredApplicationPackage(
    input: TailoredCvGenerateRequestInput,
    options?: { callerUid?: string }
  ): Promise<TailoredApplicationPackage> {
    return cvAgent.generateTailoredApplicationPackage(input, options);
  }

  async exportTailoredDocument(input: TailoredDocumentExportRequestInput) {
    return cvAgent.exportTailoredDocument(input);
  }

  async prepareJobApplicationPackage(
    input: PrepareApplicationRequestInput,
    options?: { callerUid?: string }
  ): Promise<ApplicationPreparationResult> {
    return applicationAgent.prepareJobApplicationPackage(input, options);
  }

  validateJobApplicationPackage(
    input: ValidateApplicationRequestInput
  ): ApplicationValidationReport {
    return applicationAgent.validateJobApplicationPackage(input);
  }

  async submitAuthorizedJobApplication(
    requestingUid: string,
    input: SubmitApplicationRequestInput
  ): Promise<ApplicationSubmissionResult> {
    return applicationAgent.submitAuthorizedJobApplication(requestingUid, input);
  }

  evaluateQualityAssurance(input: QaEvaluationRequestInput): QaEvaluationReport {
    return qualityAgent.evaluateQualityAssurance(input);
  }
}

export const agentOrchestrator = new AgentOrchestrator();
