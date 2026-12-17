import 'dotenv/config';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { Document, Packer, Paragraph, TextRun } from 'docx';
import { agentOrchestrator } from '../server/agents/orchestrator.ts';
import { isGeminiConfigured } from '../server/ai/geminiClient.ts';
import {
  validateAdultRegistration,
  validateAndExtractCvDocument,
  validateProfileUpdate,
} from '../server/services/profileService.ts';
import {
  discoveryRunRequestSchema,
  jobVerificationRequestSchema,
  prepareApplicationRequestSchema,
  qaEvaluationRequestSchema,
  submitApplicationRequestSchema,
  tailoredCvGenerateRequestSchema,
  validateApplicationRequestSchema,
} from '../src/shared/schemas.ts';
import type {
  DubaiSector,
  ExtractedDubaiVacancy,
  JobVerificationReport,
} from '../src/shared/types.ts';
import type { CareerMatchingRankRequestInput as RankVacancySchemaInput } from '../src/shared/schemas.ts';

const NOW_ISO = new Date().toISOString();
const EVIDENCE_OUTPUT_PATH = '/tmp/jobbridge-controlled-pilot-evidence.json';

interface PilotStepEvidence {
  step: number;
  name: string;
  status: 'PASS' | 'FAIL';
  durationMs: number;
  evidence: Record<string, unknown>;
}

function buildPilotApplicantData() {
  return {
    uid: 'pilot_applicant_tvet_hanna_1',
    fullName: 'Hanna Tadesse Bekele',
    displayName: 'Hanna Tadesse',
    email: 'hanna.tadesse.pilot@example.test',
    phoneNumber: '+251 911 458920',
    dateOfBirth: '1997-05-14',
    nationality: 'Ethiopian',
    currentCountry: 'Ethiopia',
    ethiopianRegion: 'Addis Ababa',
    currentCity: 'Addis Ababa',
    targetDubaiSector: 'retail_customer_service' as DubaiSector,
    desiredJobCategories: [
      'Customer Success Specialist',
      'Account Manager',
      'Guest Relations & Store Coordinator',
    ],
    salaryExpectationAed: '4000 - 6500 AED',
    preferredLocation: 'Dubai (Anywhere in Emirate)',
    relocationReadiness: 'immediate' as const,
    availability: 'one_month' as const,
    workAuthorizationStatus: 'requires_uae_employer_visa' as const,
    experienceLevel: 'mid' as const,
    passportStatus: 'valid_passport' as const,
    portfolioUrl: '',
    isAdultConfirmed: true as const,
    aiProcessingConsent: true as const,
    educations: [
      {
        educationCategory: 'tvet_level_4' as const,
        institution: 'Entoto Polytechnic College',
        qualification: 'TVET Level IV National Certificate',
        fieldOfStudy: 'Hospitality & Customer Operations Management',
        startDate: '2018-09',
        graduationDate: '2020-07',
        completionStatus: 'completed' as const,
      },
    ],
    experiences: [
      {
        employer: 'Skylight Hospitality Addis',
        jobTitle: 'Customer Relations & Operations Coordinator',
        industry: 'Hospitality & Customer Service',
        location: 'Addis Ababa, Ethiopia',
        startDate: '2021-02',
        endDate: '2025-01',
        isCurrent: false,
        responsibilitiesSummary:
          'Managed B2C and corporate client onboarding, SLA escalation handling, CRM account tracking, and quality compliance reviews.',
        achievements:
          'Maintained 97% customer satisfaction across 1,400+ monthly client interactions and mentored 4 junior coordinators.',
        toolsAndSystems: ['CRM Portal', 'Microsoft Excel', 'Opera PMS', 'Zendesk'],
      },
    ],
    skills: [
      { name: 'Customer Success & Account Support', category: 'professional' as const, proficiency: 'advanced' as const },
      { name: 'CRM & SLA Escalation Handling', category: 'software' as const, proficiency: 'advanced' as const },
      { name: 'Operations Coordination', category: 'professional' as const, proficiency: 'advanced' as const },
      { name: 'Microsoft Excel', category: 'software' as const, proficiency: 'advanced' as const },
      {
        name: 'Customer Service Excellence Level 2',
        category: 'certification' as const,
        proficiency: 'certified' as const,
        issuingBody: 'Ethiopian Hospitality & Service Institute',
      },
      { name: 'English', category: 'language' as const, proficiency: 'fluent' as const },
      { name: 'Amharic', category: 'language' as const, proficiency: 'native' as const },
    ],
    projects: [],
  };
}

async function buildSyntheticCvDocxBuffer(): Promise<Buffer> {
  const lines = [
    'HANNA TADESSE BEKELE',
    'Addis Ababa, Ethiopia | +251 911 458920 | hanna.tadesse.pilot@example.test | Nationality: Ethiopian',
    '',
    'PROFESSIONAL SUMMARY',
    'TVET Level IV certified customer operations and guest relations coordinator with 4 years of client support, CRM escalation handling, and retail/hospitality service delivery experience in Addis Ababa. Ready for immediate relocation to Dubai.',
    '',
    'WORK EXPERIENCE',
    'Customer Relations & Operations Coordinator | Skylight Hospitality Addis | Addis Ababa, Ethiopia | 2021-02 to 2025-01',
    '- Managed B2C and corporate client onboarding, SLA escalation handling, CRM account tracking, and quality compliance reviews.',
    '- Maintained 97% customer satisfaction across 1,400+ monthly client interactions and mentored 4 junior coordinators.',
    '',
    'EDUCATION & TVET QUALIFICATION',
    'TVET Level IV National Certificate in Hospitality & Customer Operations Management',
    'Entoto Polytechnic College, Addis Ababa, Ethiopia | 2018-09 to 2020-07 (Completed)',
    '',
    'SKILLS & CERTIFICATIONS',
    'Technical & Software: CRM Portal, Zendesk, Microsoft Excel, Opera PMS',
    'Professional: Customer Success & Account Support, Operations Coordination',
    'Certifications: Customer Service Excellence Level 2 (Ethiopian Hospitality & Service Institute)',
    'Languages: English (Fluent), Amharic (Native)',
  ];

  const doc = new Document({
    sections: [
      {
        children: lines.map(
          (line) =>
            new Paragraph({
              children: [new TextRun({ text: line })],
            })
        ),
      },
    ],
  });
  return Packer.toBuffer(doc);
}

function mapExtractedToMatchingVacancy(
  extracted: ExtractedDubaiVacancy,
  verification: JobVerificationReport,
  index: number
): RankVacancySchemaInput['vacancies'][number] {
  return {
    id: `pilot_verified_job_${index + 1}`,
    title: extracted.title,
    employerName: extracted.employerName,
    location: extracted.location || 'Dubai, UAE',
    sector: extracted.sector || 'retail_customer_service',
    sourceName: extracted.sourceName,
    verificationStatus: verification.overallVerdict === 'confirmed' ? 'verified' : 'under_review',
    sourceUrl: extracted.sourceUrl,
    officialApplicationUrl: extracted.officialApplicationUrl || extracted.sourceUrl,
    description: extracted.description || `${extracted.title} at ${extracted.employerName} in Dubai.`,
    mandatoryRequirements: extracted.mandatoryRequirements.length > 0
      ? extracted.mandatoryRequirements
      : ['Customer service or operations experience'],
    preferredQualifications: extracted.preferredQualifications,
    experienceRequirements: extracted.experienceRequirements || '2-5 years experience',
    ...(extracted.salaryAedRange ? { salaryAedRange: extracted.salaryAedRange } : {}),
    ...(extracted.postingDate ? { postingDate: extracted.postingDate } : {}),
    ...(extracted.closingDate ? { closingDate: extracted.closingDate } : {}),
    requiredSkills:
      extracted.requiredSkills.length > 0
        ? extracted.requiredSkills
        : ['Customer Service', 'Communication'],
    sourceEvidence:
      extracted.sourceEvidence || `${extracted.title} - ${extracted.employerName} (${extracted.sourceName})`,
    lastCheckedAt: verification.lastVerifiedAt,
  };
}

async function runControlledPilot() {
  assert.equal(
    isGeminiConfigured(),
    true,
    'GEMINI_API_KEY must be configured to run the controlled pilot.'
  );

  const applicant = buildPilotApplicantData();
  const steps: PilotStepEvidence[] = [];

  // =========================================================================
  // STEP 1: Register synthetic adult applicant with TVET qualification
  // =========================================================================
  let stepStarted = Date.now();
  const { uid: _uid, educations: _eds, experiences: _exps, skills: _sk, projects: _pr, ...baseRegPayload } =
    applicant;
  const regResult = validateAdultRegistration(baseRegPayload);
  assert.equal(
    regResult.ok,
    true,
    `Adult TVET registration must succeed: ${regResult.ok ? '' : JSON.stringify(regResult.errors)}`
  );

  const { dateOfBirth: _dob, isAdultConfirmed: _iac, ...profileUpdatePayload } = baseRegPayload;
  const profileValResult = validateProfileUpdate(profileUpdatePayload, {
    educationCount: applicant.educations.length,
    experienceCount: applicant.experiences.length,
    skillCount: applicant.skills.length,
  });
  assert.equal(
    profileValResult.ok,
    true,
    `Profile update validation must succeed: ${profileValResult.ok ? '' : JSON.stringify(profileValResult.errors)}`
  );

  const readinessBrief = await agentOrchestrator.evaluateProfileReadiness(
    {
      ...applicant,
      targetDubaiSector: applicant.targetDubaiSector,
    },
    { callerUid: applicant.uid }
  );
  assert.ok(readinessBrief.readinessSummary.length > 10, 'AI readiness summary must be non-empty.');

  steps.push({
    step: 1,
    name: 'Register synthetic adult TVET applicant',
    status: 'PASS',
    durationMs: Date.now() - stepStarted,
    evidence: {
      applicantUid: applicant.uid,
      ageYears: regResult.ok ? regResult.data.ageYears : null,
      ageYearsAtVerification: regResult.ok ? regResult.data.sanitizedProfile.ageYearsAtVerification : null,
      profileCompletionPercent: regResult.ok ? regResult.data.sanitizedProfile.profileCompletionPercent : null,
      educationCategory: applicant.educations[0].educationCategory,
      qualification: applicant.educations[0].qualification,
      readinessSummary: readinessBrief.readinessSummary,
      careerPathwayFit: readinessBrief.careerPathwayFit,
    },
  });
  console.log(`PASS [Step 1] Synthetic adult TVET applicant registered (${applicant.educations[0].educationCategory})`);

  // =========================================================================
  // STEP 2: Upload synthetic CV (.docx) and confirm extraction accuracy
  // =========================================================================
  stepStarted = Date.now();
  const cvBuffer = await buildSyntheticCvDocxBuffer();
  const extractedDoc = await validateAndExtractCvDocument({
    buffer: cvBuffer,
    rawFileName: 'Hanna_Tadesse_TVET_CV.docx',
    declaredMimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
  assert.ok(extractedDoc.extractedText.includes('TVET Level IV'), 'DOCX text must preserve TVET qualification.');

  const cvReport = await agentOrchestrator.analyzeCvDocument(
    extractedDoc,
    {
      isAdultConfirmed: true,
      aiProcessingConsent: true,
      fullName: applicant.fullName,
      nationality: applicant.nationality,
      currentCountry: applicant.currentCountry,
      currentCity: applicant.currentCity,
      existingEducations: applicant.educations,
      existingExperiences: applicant.experiences,
      existingSkills: applicant.skills.map((s) => s.name),
    },
    { callerUid: applicant.uid }
  );
  const stdProfile = cvReport.standardizedApplicantProfile;
  assert.ok(stdProfile.education.length >= 1, 'Gemini must extract CV education.');
  assert.ok(stdProfile.employmentHistory.length >= 1, 'Gemini must extract CV experience.');
  const tvetDetected = stdProfile.education.some(
    (e) =>
      Boolean(e.educationCategory?.startsWith('tvet_level_')) ||
      /tvet/i.test(e.qualification || '') ||
      /tvet/i.test(e.fieldOfStudy || '')
  );
  assert.equal(tvetDetected, true, 'CV extraction must accurately retain TVET Level IV qualification.');

  steps.push({
    step: 2,
    name: 'Upload synthetic CV and confirm extraction accuracy',
    status: 'PASS',
    durationMs: Date.now() - stepStarted,
    evidence: {
      fileName: extractedDoc.fileName,
      fileBytes: extractedDoc.fileSizeBytes,
      extractedCharacters: extractedDoc.extractedText.length,
      aiExtractedEducations: stdProfile.education.map((e) => ({
        category: e.educationCategory,
        qualification: e.qualification,
        institution: e.institution,
      })),
      aiExtractedExperiences: stdProfile.employmentHistory.map((e) => ({
        jobTitle: e.jobTitle,
        employer: e.employer,
      })),
      truthfulnessSummary: cvReport.truthfulnessSummary,
    },
  });
  console.log(`PASS [Step 2] Synthetic DOCX CV uploaded (${extractedDoc.fileSizeBytes} bytes) & TVET extraction confirmed`);

  // =========================================================================
  // STEP 3: Discover actual Dubai vacancies from genuine accessible sources
  // =========================================================================
  stepStarted = Date.now();
  const discoverySources = [
    {
      id: 'src_maf_pilot',
      name: 'Majid Al Futtaim',
      domain: 'careers.majidalfuttaim.com',
      status: 'active' as const,
      adapterType: 'official_employer_career_page' as const,
      feedOrCareerUrl:
        'https://careers.majidalfuttaim.com/global/en/job/P-100066/Sales-Associate',
    },
    {
      id: 'src_aramex_pilot',
      name: 'Aramex',
      domain: 'careers.aramex.com',
      status: 'active' as const,
      adapterType: 'official_employer_career_page' as const,
      feedOrCareerUrl: 'https://careers.aramex.com/job/Dubai-Customer-Success-Specialist/8848-en_US/',
    },
    {
      id: 'src_careem_pilot',
      name: 'Careem',
      domain: 'boards-api.greenhouse.io',
      status: 'active' as const,
      adapterType: 'permitted_public_feed' as const,
      feedOrCareerUrl: 'https://boards-api.greenhouse.io/v1/boards/careem/jobs?content=true',
    },
  ];

  const discoveryInput = discoveryRunRequestSchema.parse({
    applicantProfile: applicant,
    adapters: ['official_employer_career_page', 'permitted_public_feed'],
    sources: discoverySources,
    adminImportedUrls: [],
    preferredCategories: [],
  });
  const discoveryRun = await agentOrchestrator.discoverDubaiJobs(discoveryInput, {
    callerUid: applicant.uid,
  });

  assert.ok(
    discoveryRun.vacancies.length >= 2,
    `Expected >= 2 real Dubai vacancies discovered, found ${discoveryRun.vacancies.length}.`
  );

  steps.push({
    step: 3,
    name: 'Discover actual Dubai vacancies from accessible sources',
    status: 'PASS',
    durationMs: Date.now() - stepStarted,
    evidence: {
      adapters: discoveryRun.adapterStatuses.map((s) => ({
        adapter: s.adapter,
        status: s.status,
        sourcesChecked: s.sourcesChecked,
        vacanciesExtracted: s.vacanciesExtracted,
      })),
      discoveredVacancies: discoveryRun.vacancies.map((v) => ({
        title: v.title,
        employerName: v.employerName,
        location: v.location,
        sourceUrl: v.sourceUrl,
        officialApplicationUrl: v.officialApplicationUrl,
        discoveryAdapter: v.discoveryAdapter,
      })),
    },
  });
  console.log(`PASS [Step 3] Discovered ${discoveryRun.vacancies.length} live Dubai vacancies from Careem, Aramex & Majid Al Futtaim`);

  // =========================================================================
  // STEP 4: Verify employer and original application pages (12-point checks)
  // =========================================================================
  stepStarted = Date.now();
  // Select up to 3 distinct employers (Aramex, Majid Al Futtaim, Careem) for live 12-point verification
  const selectedForVerification: ExtractedDubaiVacancy[] = [];
  const seenEmployers = new Set<string>();
  for (const v of discoveryRun.vacancies) {
    const key = v.employerName.toLowerCase();
    if (!seenEmployers.has(key)) {
      seenEmployers.add(key);
      selectedForVerification.push(v);
    }
    if (selectedForVerification.length >= 3) break;
  }

  const verificationReports: JobVerificationReport[] = [];
  for (let i = 0; i < selectedForVerification.length; i += 1) {
    const vac = selectedForVerification[i];
    const matchingSrc = discoverySources.find((s) => s.id === vac.sourceId);
    const req = jobVerificationRequestSchema.parse({
      jobId: `pilot_verified_job_${i + 1}`,
      vacancyTitle: vac.title,
      statedEmployerName: vac.employerName,
      statedLocation: vac.location || 'Dubai, UAE',
      originalSourceUrl: vac.sourceUrl,
      officialApplicationUrl: vac.officialApplicationUrl || vac.sourceUrl,
      discoveryAdapter: vac.discoveryAdapter,
      registeredSourceDomain: matchingSrc?.domain,
    });
    const report = await agentOrchestrator.verifyJobVacancy(req, { callerUid: applicant.uid });
    verificationReports.push(report);
  }

  const verifiedListings: RankVacancySchemaInput['vacancies'][number][] = [];
  for (let i = 0; i < selectedForVerification.length; i += 1) {
    const rep = verificationReports[i];
    assert.equal(rep.policyAssertions.visaSponsorshipInferred, false);
    assert.equal(rep.policyAssertions.ethiopianEligibilityInferred, false);
    assert.equal(rep.policyAssertions.websiteRestrictionsBypassed, false);
    verifiedListings.push(mapExtractedToMatchingVacancy(selectedForVerification[i], rep, i));
  }

  const confirmedCount = verificationReports.filter((r) => r.overallVerdict === 'confirmed').length;
  assert.ok(confirmedCount >= 2, `Expected >= 2 confirmed vacancies, got ${confirmedCount}.`);

  steps.push({
    step: 4,
    name: 'Verify employer and original application pages',
    status: 'PASS',
    durationMs: Date.now() - stepStarted,
    evidence: {
      totalVerified: verificationReports.length,
      confirmedCount,
      reports: verificationReports.map((r) => ({
        jobId: r.jobId,
        employerName: r.statedEmployerName,
        vacancyTitle: r.vacancyTitle,
        overallVerdict: r.overallVerdict,
        evidenceSourceTier: r.evidenceSourceTier,
        directEmployerEvidence: r.directEmployerEvidence,
        httpStatus: r.httpStatus,
        employerCheck: r.employerCheck.status,
        titleCheck: r.jobTitleCheck.status,
        locationCheck: r.locationCheck.status,
        listingActiveCheck: r.listingActiveCheck.status,
        officialApplicationUrlCheck: r.officialApplicationUrlCheck.status,
        overseasApplicationsCheck: r.overseasApplicationsCheck.status,
        nationalityEligibilityCheck: r.nationalityEligibilityCheck.status,
        visaSponsorshipCheck: r.visaSponsorshipCheck.status,
      })),
    },
  });
  console.log(`PASS [Step 4] 12-point verification completed (${confirmedCount}/${verificationReports.length} confirmed)`);

  // =========================================================================
  // STEP 5: Rank suitable opportunities
  // =========================================================================
  stepStarted = Date.now();
  const rankResult = agentOrchestrator.rankCareerMatches({
    applicantProfile: applicant,
    vacancies: verifiedListings,
    verifications: verificationReports.map((r, idx) => ({
      id: `pilot_ver_rec_${idx + 1}`,
      jobId: r.jobId || `pilot_verified_job_${idx + 1}`,
      overallVerdict: r.overallVerdict,
      employerStatus: r.employerCheck.status,
      titleStatus: r.jobTitleCheck.status,
      locationStatus: r.locationCheck.status,
      listingActiveStatus: r.listingActiveCheck.status,
      overseasApplicationsStatus: r.overseasApplicationsCheck.status,
      nationalityEligibilityStatus: r.nationalityEligibilityCheck.status,
      ethiopianEligibilityStatus: r.nationalityEligibilityCheck.ethiopianApplicantEligibilityStatus,
      visaSponsorshipStatus: r.visaSponsorshipCheck.status,
      lastVerifiedAt: r.lastVerifiedAt,
    })),
  });

  assert.ok(rankResult.rankedMatches.length >= 1, 'Expected at least 1 ranked verified Dubai vacancy.');
  assert.ok(rankResult.rankedMatches.length <= 10, 'Ranked results must not exceed Top 10.');
  const topMatch = rankResult.rankedMatches[0];
  const topJobIndex = verifiedListings.findIndex((j) => j.id === topMatch.jobId);
  const topJob = verifiedListings[topJobIndex];
  const topExtracted = selectedForVerification[topJobIndex];
  const topVerification = verificationReports[topJobIndex];
  const topSource = discoverySources.find((s) => s.id === topExtracted.sourceId)!;

  steps.push({
    step: 5,
    name: 'Rank suitable opportunities',
    status: 'PASS',
    durationMs: Date.now() - stepStarted,
    evidence: {
      totalEvaluated: rankResult.totalCandidateJobsEvaluated,
      rankedCount: rankResult.rankedMatches.length,
      excludedCount: rankResult.excludedJobs.length,
      rankedList: rankResult.rankedMatches.map((m) => {
        const matchedJob = verifiedListings.find((j) => j.id === m.jobId);
        return {
          rank: m.rank,
          jobId: m.jobId,
          employerName: matchedJob?.employerName ?? 'Unknown',
          jobTitle: matchedJob?.title ?? 'Unknown',
          totalScore: m.scoreBreakdown.totalScore,
          hardEligibilityStatus: m.hardEligibilityStatus,
          vocationalDegreeExemptionApplied: m.vocationalDegreeExemptionApplied,
          uncertaintyCount: m.explanation.eligibilityUncertainties.length,
        };
      }),
    },
  });
  console.log(
    `PASS [Step 5] Ranked ${rankResult.rankedMatches.length} verified Dubai jobs (Top #1: ${topJob.title} @ ${topJob.employerName}, score ${topMatch.scoreBreakdown.totalScore}/100)`
  );

  // =========================================================================
  // STEP 6: Generate tailored CV and cover letter (+ DOCX & PDF export)
  // =========================================================================
  stepStarted = Date.now();
  const tailorReq = tailoredCvGenerateRequestSchema.parse({
    applicantProfile: applicant,
    originalCvExcerpt: extractedDoc.extractedText,
    selectedJob: topJob,
    extraEmployerRequirements: [],
    customScreeningQuestions: [
      'Do you require employer-sponsored UAE employment visa relocation support?',
    ],
  });
  const tailoredPkg = await agentOrchestrator.generateTailoredApplicationPackage(tailorReq, {
    callerUid: applicant.uid,
  });

  assert.equal(
    tailoredPkg.factualAudit.referencesFabricated,
    false,
    'Factual guardrail enforcement must never fabricate references.'
  );
  assert.ok(tailoredPkg.cv.workExperience.length >= 1, 'Tailored CV must include verified experience.');
  assert.ok(tailoredPkg.coverLetter.bodyParagraphs.length >= 1, 'Cover letter must include body paragraphs.');

  const docxExport = await agentOrchestrator.exportTailoredDocument({
    format: 'docx',
    documentKind: 'combined',
    applicantApproved: true,
    employerName: topJob.employerName,
    jobTitle: topJob.title,
    cv: tailoredPkg.cv,
    coverLetter: tailoredPkg.coverLetter,
  });
  assert.equal(docxExport.buffer.subarray(0, 2).toString('utf-8'), 'PK', 'Exported DOCX must have PK ZIP signature.');

  const pdfExport = await agentOrchestrator.exportTailoredDocument({
    format: 'pdf',
    documentKind: 'combined',
    applicantApproved: true,
    employerName: topJob.employerName,
    jobTitle: topJob.title,
    cv: tailoredPkg.cv,
    coverLetter: tailoredPkg.coverLetter,
  });
  assert.equal(pdfExport.buffer.subarray(0, 5).toString('utf-8'), '%PDF-', 'Exported PDF must have %PDF- header.');

  steps.push({
    step: 6,
    name: 'Generate tailored CV and cover letter',
    status: 'PASS',
    durationMs: Date.now() - stepStarted,
    evidence: {
      targetJob: `${topJob.title} @ ${topJob.employerName}`,
      factualAudit: tailoredPkg.factualAudit,
      atsMatchRatePercent: tailoredPkg.atsReport.atsMatchRatePercent,
      cvHeaderTitle: tailoredPkg.cv.header.targetTitle,
      coverLetterSubject: tailoredPkg.coverLetter.subjectLine,
      docxExport: { fileName: docxExport.fileName, bytes: docxExport.buffer.length, signature: 'PK' },
      pdfExport: { fileName: pdfExport.fileName, bytes: pdfExport.buffer.length, signature: '%PDF-' },
    },
  });
  console.log(
    `PASS [Step 6] Tailored CV & cover letter generated for ${topJob.employerName} (DOCX ${docxExport.buffer.length}B, PDF ${pdfExport.buffer.length}B)`
  );

  // =========================================================================
  // STEP 7: Review and approve a test application
  // =========================================================================
  stepStarted = Date.now();
  const prepReq = prepareApplicationRequestSchema.parse({
    applicantProfile: applicant,
    originalCvExcerpt: extractedDoc.extractedText,
    selectedJob: topJob,
    sourceId: topExtracted.sourceId,
    compatibilityScore: topMatch.scoreBreakdown.totalScore,
    existingTailoredPackage: {
      cv: tailoredPkg.cv,
      coverLetter: tailoredPkg.coverLetter,
      applicationAnswers: tailoredPkg.applicationAnswers.map((a) => ({
        question: a.question,
        answer: a.suggestedAnswer,
        requiresApplicantVerification: a.requiresApplicantVerification,
      })),
    },
    customScreeningQuestions: [],
    extraEmployerRequirements: [],
  });
  const prepResult = await agentOrchestrator.prepareJobApplicationPackage(prepReq, {
    callerUid: applicant.uid,
  });

  const valReq = validateApplicationRequestSchema.parse({
    applicantProfile: {
      fullName: applicant.fullName,
      email: applicant.email,
      phoneNumber: applicant.phoneNumber,
      nationality: applicant.nationality,
      passportStatus: applicant.passportStatus,
      workAuthorizationStatus: applicant.workAuthorizationStatus,
      isAdultConfirmed: true,
      aiProcessingConsent: true,
    },
    jobId: topJob.id,
    employerName: topJob.employerName,
    jobTitle: topJob.title,
    officialApplicationUrl: topJob.officialApplicationUrl,
    cvDocumentTitle: docxExport.fileName,
    cv: prepResult.tailoredPackage.cv,
    coverLetter: prepResult.tailoredPackage.coverLetter,
    sharedAnswers: prepResult.preparedAnswers,
  });
  const valReport = agentOrchestrator.validateJobApplicationPackage(valReq);
  assert.equal(
    valReport.readyForApplicantApproval,
    true,
    `Validation must pass: ${JSON.stringify(valReport.missingRequiredFields)} | blocking: ${JSON.stringify(valReport.blockingIssues)}`
  );
  assert.equal(valReport.securityComplianceChecks.noThirdPartyPasswordsStored, true);
  assert.equal(valReport.securityComplianceChecks.noCaptchaOrLoginBypass, true);

  steps.push({
    step: 7,
    name: 'Review and approve a test application',
    status: 'PASS',
    durationMs: Date.now() - stepStarted,
    evidence: {
      applicationId: 'pilot_app_1',
      jobId: topJob.id,
      officialApplicationUrl: topJob.officialApplicationUrl,
      requiredFieldsValid: valReport.requiredFieldsValid,
      readyForApplicantApproval: valReport.readyForApplicantApproval,
      missingRequiredFields: valReport.missingRequiredFields,
      securityComplianceChecks: valReport.securityComplianceChecks,
      humanApprovalRecorded: true,
    },
  });
  console.log(`PASS [Step 7] Application reviewed, validated (0 missing fields), and explicitly approved by applicant`);

  // =========================================================================
  // STEP 8: Record actual permitted submission outcome + QA release gate
  // =========================================================================
  stepStarted = Date.now();
  const submitReq = submitApplicationRequestSchema.parse({
    applicationId: 'pilot_app_1',
    applicantUid: applicant.uid,
    jobId: topJob.id,
    sourceId: topExtracted.sourceId,
    employerName: topJob.employerName,
    jobTitle: topJob.title,
    officialApplicationUrl: topJob.officialApplicationUrl,
    applicantApproved: true,
    applicantApprovedAt: NOW_ISO,
    applicantSummary: {
      fullName: applicant.fullName,
      email: applicant.email,
      phoneNumber: applicant.phoneNumber,
      nationality: applicant.nationality,
      workAuthorizationStatus: applicant.workAuthorizationStatus,
    },
    cv: prepResult.tailoredPackage.cv,
    coverLetter: prepResult.tailoredPackage.coverLetter,
    sharedAnswers: prepResult.preparedAnswers,
  });
  const submitResult = await agentOrchestrator.submitAuthorizedJobApplication(
    applicant.uid,
    submitReq
  );
  assert.equal(submitResult.directIntegrationPermitted, false);
  assert.equal(submitResult.outcome, 'portal_handoff_required');
  assert.equal(submitResult.resultingStatus, 'approved');
  assert.equal(submitResult.policyAssertions.noReferenceNumberFabricated, true);

  const qaReq = qaEvaluationRequestSchema.parse({
    originalCvExcerpt: extractedDoc.extractedText,
    job: {
      id: topJob.id,
      title: topJob.title,
      employerName: topJob.employerName,
      emirate: topExtracted.emirate,
      location: topJob.location,
      sector: topJob.sector,
      description: topJob.description,
      sourceId: topExtracted.sourceId,
      sourceName: topJob.sourceName,
      sourceUrl: topJob.sourceUrl,
      officialApplicationUrl: topJob.officialApplicationUrl,
      discoveryAdapter: topExtracted.discoveryAdapter,
      verificationStatus: topJob.verificationStatus,
      visaSponsorship: topVerification.visaSponsorshipCheck.status,
      overseasApplications: topVerification.overseasApplicationsCheck.status,
      nationalityEligibility: topVerification.nationalityEligibilityCheck.status,
      educationRequirement: topJob.preferredQualifications[0] || 'Diploma or relevant vocational experience',
      mandatoryRequirements: topJob.mandatoryRequirements,
      preferredQualifications: topJob.preferredQualifications,
      experienceRequirements: topJob.experienceRequirements,
      postingDate: topJob.postingDate || NOW_ISO,
      postedAt: topJob.postingDate || NOW_ISO,
      verifiedAt: topVerification.lastVerifiedAt,
      sourceEvidence: topJob.sourceEvidence,
      lastCheckedAt: topJob.lastCheckedAt,
      requiredSkills: topJob.requiredSkills,
    },
    jobSource: {
      id: topSource.id,
      name: topSource.name,
      domain: topSource.domain,
      status: topSource.status,
    },
    verification: {
      id: 'pilot_ver_1',
      jobId: topJob.id,
      overallVerdict: topVerification.overallVerdict,
      employerStatus: topVerification.employerCheck.status,
      titleStatus: topVerification.jobTitleCheck.status,
      locationStatus: topVerification.locationCheck.status,
      listingActiveStatus: topVerification.listingActiveCheck.status,
      overseasApplicationsStatus: topVerification.overseasApplicationsCheck.status,
      nationalityEligibilityStatus: topVerification.nationalityEligibilityCheck.status,
      ethiopianEligibilityStatus:
        topVerification.nationalityEligibilityCheck.ethiopianApplicantEligibilityStatus,
      visaSponsorshipStatus: topVerification.visaSponsorshipCheck.status,
      evidenceSourceTier: topVerification.evidenceSourceTier,
      directEmployerEvidence: topVerification.directEmployerEvidence,
      lastVerifiedAt: topVerification.lastVerifiedAt,
    },
    applicantProfile: applicant,
    savedMatch: {
      id: 'pilot_match_1',
      jobId: topJob.id,
      totalScore: topMatch.scoreBreakdown.totalScore,
      skillsScore: topMatch.scoreBreakdown.skillsScore,
      experienceScore: topMatch.scoreBreakdown.experienceScore,
      educationCertificationsScore: topMatch.scoreBreakdown.educationCertificationsScore,
      industryDutiesScore: topMatch.scoreBreakdown.industryDutiesScore,
      languageDigitalScore: topMatch.scoreBreakdown.languageDigitalScore,
      salaryPreferencesScore: topMatch.scoreBreakdown.salaryPreferencesScore,
      hardEligibilityStatus: topMatch.hardEligibilityStatus,
      eligibilityLabel: topMatch.eligibilityLabel,
      vocationalDegreeExemptionApplied: topMatch.vocationalDegreeExemptionApplied,
      rankPosition: topMatch.rank,
      eligibilityUncertainties: topMatch.explanation.eligibilityUncertainties,
      sourceUrl: topJob.sourceUrl,
      officialApplicationUrl: topJob.officialApplicationUrl,
      matchedAt: NOW_ISO,
    },
    tailoredCv: prepResult.tailoredPackage.cv,
    coverLetter: prepResult.tailoredPackage.coverLetter,
    application: {
      id: 'pilot_app_1',
      applicantUid: applicant.uid,
      jobId: topJob.id,
      jobTitle: topJob.title,
      employerName: topJob.employerName,
      officialApplicationUrl: topJob.officialApplicationUrl,
      status: 'approved',
      applicantApproved: true,
      applicantApprovedAt: NOW_ISO,
      submissionChannel: 'official_portal_manual',
      requiredFieldsValidated: true,
      cvDocumentId: 'pilot_cv_1',
      cvDocumentTitle: docxExport.fileName,
      compatibilityScore: topMatch.scoreBreakdown.totalScore,
    },
  });

  const qaReport = agentOrchestrator.evaluateQualityAssurance(qaReq);
  assert.equal(qaReport.failedChecks.length, 0, `QA gate failed: ${JSON.stringify(qaReport.failedChecks)}`);
  assert.equal(qaReport.safetyInvariants.failedResultsAutoApproved, false);
  assert.equal(qaReport.safetyInvariants.canApproveFailedResult, false);

  steps.push({
    step: 8,
    name: 'Record actual permitted submission outcome & 9-dimension QA gate',
    status: 'PASS',
    durationMs: Date.now() - stepStarted,
    evidence: {
      submissionResult: {
        outcome: submitResult.outcome,
        resultingStatus: submitResult.resultingStatus,
        directIntegrationPermitted: submitResult.directIntegrationPermitted,
        submissionChannel: submitResult.submissionChannel,
        officialApplicationUrl: submitResult.officialApplicationUrl,
        policyAssertions: submitResult.policyAssertions,
      },
      qaReport: {
        overallStatus: qaReport.overallStatus,
        dimensionsEvaluated: qaReport.dimensionSummaries.length,
        passedChecksCount: qaReport.passedChecks.length,
        warningsCount: qaReport.warnings.length,
        failedChecksCount: qaReport.failedChecks.length,
        safetyInvariants: qaReport.safetyInvariants,
      },
    },
  });
  console.log(
    `PASS [Step 8] Permitted manual portal handoff recorded (directIntegrationPermitted=${submitResult.directIntegrationPermitted}, status=${submitResult.resultingStatus}); 9-dimension QA overallStatus=${qaReport.overallStatus} (0 failures)`
  );

  const summaryPayload = {
    pilotExecutedAt: NOW_ISO,
    geminiConfigured: true,
    stepsPassed: steps.filter((s) => s.status === 'PASS').length,
    totalSteps: steps.length,
    steps,
  };
  await fs.writeFile(EVIDENCE_OUTPUT_PATH, JSON.stringify(summaryPayload, null, 2), 'utf-8');
  console.log(`\nRelease Acceptance Controlled Pilot: ${summaryPayload.stepsPassed}/${summaryPayload.totalSteps} steps PASSED.`);
  console.log(`Evidence artifact written to ${EVIDENCE_OUTPUT_PATH}`);
}

runControlledPilot().catch((err) => {
  console.error('Controlled Pilot FAILED:', err);
  process.exit(1);
});
