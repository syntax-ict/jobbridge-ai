import type {
  DubaiJobDiscoveryRunResult,
  JobVerificationReport,
} from '../../src/shared/types.ts';
import type {
  AdminImportVacancyUrlInput,
  DiscoveryRunRequestInput,
  JobVerificationRequestInput,
} from '../schemas/job.schema.ts';
import { assertAdultAndAiConsent } from '../security/consent.ts';
import {
  executeDubaiJobDiscoveryPipeline,
  inspectAndExtractAdminVacancyUrl,
} from '../services/jobDiscoveryService.ts';
import { buildApplicantDiscoveryStrategy } from '../services/matchingService.ts';
import { verifyDubaiJobVacancy } from '../services/verificationService.ts';

export class VacancyAgent {
  async discoverDubaiJobs(
    input: DiscoveryRunRequestInput,
    options?: { callerUid?: string }
  ): Promise<DubaiJobDiscoveryRunResult> {
    assertAdultAndAiConsent(
      {
        isAdultConfirmed: input.applicantProfile.isAdultConfirmed,
        aiProcessingConsent: input.applicantProfile.aiProcessingConsent,
      },
      'Dubai job discovery'
    );

    const strategy = buildApplicantDiscoveryStrategy({
      targetDubaiSector: input.applicantProfile.targetDubaiSector,
      desiredJobCategories: input.applicantProfile.desiredJobCategories,
      preferredLocation: input.applicantProfile.preferredLocation,
      experienceLevel: input.applicantProfile.experienceLevel,
      educations: input.applicantProfile.educations,
      experiences: input.applicantProfile.experiences,
      skills: input.applicantProfile.skills,
      preferredCategories: input.preferredCategories,
    });

    return executeDubaiJobDiscoveryPipeline({
      strategy,
      adapters: input.adapters,
      sources: input.sources,
      adminImportedUrls: input.adminImportedUrls,
      callerUid: options?.callerUid,
    });
  }

  async extractAdminImportedVacancy(
    input: AdminImportVacancyUrlInput,
    options?: { callerUid?: string }
  ) {
    return inspectAndExtractAdminVacancyUrl({
      url: input.url,
      sourceId: input.sourceId,
      sourceName: input.sourceName,
      sectorHint: input.sectorHint,
      callerUid: options?.callerUid,
    });
  }

  async verifyJobVacancy(
    input: JobVerificationRequestInput,
    options?: { callerUid?: string }
  ): Promise<JobVerificationReport> {
    return verifyDubaiJobVacancy(input, { callerUid: options?.callerUid });
  }
}

export const vacancyAgent = new VacancyAgent();
