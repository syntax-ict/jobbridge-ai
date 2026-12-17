import { z } from 'zod';
import {
  AVAILABILITY_OPTIONS,
  DUBAI_SECTORS,
  EDUCATION_CATEGORIES,
  RELOCATION_READINESS_OPTIONS,
  SKILL_CATEGORIES,
  WORK_AUTHORIZATION_OPTIONS,
} from '../../src/shared/constants.ts';
import type {
  ApplicantIntelligenceBrief,
  CvIntelligenceReport,
} from '../../src/shared/types.ts';
import { AI_RUNTIME_POLICY } from '../ai/modelConfig.ts';
import { generateStructuredJson, Type } from '../ai/structuredOutput.ts';
import type {
  CvComparisonContextInput,
  IntelligenceReadinessInput,
} from '../schemas/applicant.schema.ts';
import { assertAdultAndAiConsent } from '../security/consent.ts';
import {
  CvValidationError,
  reconcileCvWithApplicantProfile,
  type ExtractedCvDocument,
  type RawGeminiCvExtraction,
} from '../services/profileService.ts';

const personalFieldSchema = {
  type: Type.OBJECT,
  properties: {
    value: { type: Type.STRING, nullable: true },
    confidence: { type: Type.STRING, enum: ['high', 'medium', 'low', 'none'] },
    confidenceScore: { type: Type.INTEGER },
    cvEvidence: { type: Type.STRING, nullable: true },
  },
  required: ['value', 'confidence', 'confidenceScore', 'cvEvidence'],
};

const confidenceZod = z.enum(['high', 'medium', 'low', 'none']).catch('none');

const intelligenceBriefAiSchema = z.object({
  readinessSummary: z.string().min(1),
  careerPathwayFit: z.string().min(1),
  qualificationRecognitionNotes: z.string().min(1),
  verifiedStrengths: z.array(z.string()).default([]),
  qualificationGaps: z.array(z.string()).default([]),
  dubaiMobilityChecklist: z.array(z.string()).default([]),
});

const rawPersonalFieldZodSchema = z.object({
  value: z.string().nullable().catch(null),
  confidence: confidenceZod,
  confidenceScore: z.number().min(0).max(100).catch(0),
  cvEvidence: z.string().nullable().catch(null),
});

const rawGeminiCvExtractionSchema: z.ZodType<RawGeminiCvExtraction> = z.object({
  personalDetails: z.object({
    fullName: rawPersonalFieldZodSchema,
    email: rawPersonalFieldZodSchema,
    phoneNumber: rawPersonalFieldZodSchema,
    nationality: rawPersonalFieldZodSchema,
    currentCountry: rawPersonalFieldZodSchema,
    currentCity: rawPersonalFieldZodSchema,
    portfolioUrl: rawPersonalFieldZodSchema,
  }),
  education: z
    .array(
      z.object({
        educationCategory: z.string().nullable().catch(null),
        institution: z.string().nullable().catch(null),
        qualification: z.string().nullable().catch(null),
        fieldOfStudy: z.string().nullable().catch(null),
        country: z.string().nullable().catch(null),
        startDate: z.string().nullable().catch(null),
        graduationDate: z.string().nullable().catch(null),
        completionStatus: z.string().nullable().catch(null),
        confidence: confidenceZod,
        confidenceScore: z.number().min(0).max(100).catch(0),
        cvEvidence: z.string().nullable().catch(null),
      })
    )
    .default([]),
  employmentHistory: z
    .array(
      z.object({
        employer: z.string().nullable().catch(null),
        jobTitle: z.string().nullable().catch(null),
        industry: z.string().nullable().catch(null),
        location: z.string().nullable().catch(null),
        startDate: z.string().nullable().catch(null),
        endDate: z.string().nullable().catch(null),
        isCurrent: z.boolean().nullable().catch(null),
        responsibilitiesSummary: z.string().nullable().catch(null),
        responsibilities: z.array(z.string()).default([]),
        achievements: z.string().nullable().catch(null),
        toolsAndSystems: z.array(z.string()).default([]),
        confidence: confidenceZod,
        confidenceScore: z.number().min(0).max(100).catch(0),
        cvEvidence: z.string().nullable().catch(null),
      })
    )
    .default([]),
  technicalSkills: z
    .array(
      z.object({
        name: z.string(),
        category: z.string(),
        proficiency: z.string().nullable().catch(null),
        confidence: confidenceZod,
        confidenceScore: z.number().min(0).max(100).catch(0),
        cvEvidence: z.string().nullable().catch(null),
      })
    )
    .default([]),
  professionalCertificates: z
    .array(
      z.object({
        name: z.string(),
        issuingBody: z.string().nullable().catch(null),
        issueDate: z.string().nullable().catch(null),
        confidence: confidenceZod,
        confidenceScore: z.number().min(0).max(100).catch(0),
        cvEvidence: z.string().nullable().catch(null),
      })
    )
    .default([]),
  languageProficiencies: z
    .array(
      z.object({
        language: z.string(),
        proficiency: z.string().nullable().catch(null),
        statedLevelText: z.string().nullable().catch(null),
        confidence: confidenceZod,
        confidenceScore: z.number().min(0).max(100).catch(0),
        cvEvidence: z.string().nullable().catch(null),
      })
    )
    .default([]),
  projectsAndPortfolios: z
    .array(
      z.object({
        title: z.string(),
        role: z.string().nullable().catch(null),
        description: z.string(),
        technologies: z.array(z.string()).default([]),
        url: z.string().nullable().catch(null),
        confidence: confidenceZod,
        confidenceScore: z.number().min(0).max(100).catch(0),
        cvEvidence: z.string().nullable().catch(null),
      })
    )
    .default([]),
});

export class ApplicantAgent {
  async evaluateProfileReadiness(
    input: IntelligenceReadinessInput,
    options?: { callerUid?: string }
  ): Promise<ApplicantIntelligenceBrief> {
    assertAdultAndAiConsent(
      {
        isAdultConfirmed: input.isAdultConfirmed,
        aiProcessingConsent: input.aiProcessingConsent,
      },
      'profile readiness intelligence evaluation'
    );

    const sectorLabel =
      DUBAI_SECTORS.find((s) => s.value === input.targetDubaiSector)?.label ??
      input.targetDubaiSector;
    const relocationLabel =
      RELOCATION_READINESS_OPTIONS.find((r) => r.value === input.relocationReadiness)?.label ??
      input.relocationReadiness;
    const availabilityLabel =
      AVAILABILITY_OPTIONS.find((a) => a.value === input.availability)?.label ??
      input.availability;
    const workAuthLabel =
      WORK_AUTHORIZATION_OPTIONS.find((w) => w.value === input.workAuthorizationStatus)?.label ??
      input.workAuthorizationStatus;

    const educationLines =
      input.educations.length > 0
        ? input.educations
            .map((edu) => {
              const catLabel =
                EDUCATION_CATEGORIES.find((c) => c.value === edu.educationCategory)?.label ??
                edu.educationCategory;
              return `- ${catLabel}: ${edu.qualification} in ${edu.fieldOfStudy} (${edu.institution}, status: ${edu.completionStatus})`;
            })
            .join('\n')
        : '- None recorded yet (evaluate based on work history and practical skills without penalizing absence of a university degree).';

    const experienceLines =
      input.experiences.length > 0
        ? input.experiences
            .map((exp) => {
              const tools =
                exp.toolsAndSystems && exp.toolsAndSystems.length > 0
                  ? ` | Tools/Systems: ${exp.toolsAndSystems.join(', ')}`
                  : '';
              const ach = exp.achievements ? ` | Achievements: ${exp.achievements}` : '';
              return `- ${exp.jobTitle} at ${exp.employer} (${exp.industry}${exp.isCurrent ? ', Current' : ''})${tools}${ach}`;
            })
            .join('\n')
        : '- No formal work entries recorded yet.';

    const skillLines =
      input.skills.length > 0
        ? input.skills
            .map((sk) => {
              const cat = SKILL_CATEGORIES.find((c) => c.value === sk.category)?.label ?? sk.category;
              return `${sk.name} [${cat} - ${sk.proficiency}]`;
            })
            .join('; ')
        : 'None recorded yet.';

    const prompt = [
      'Evaluate the career readiness and Dubai employment pathways of an adult Ethiopian jobseeker (18+).',
      'Core Evaluation Principles:',
      '- Inclusive credential recognition: DO NOT require a university degree. Actively value Ethiopian TVET Levels I-V, vocational certificates, short courses, practical apprenticeships, and hands-on work history for Dubai trade, hospitality, logistics, technical, retail, and professional roles.',
      '- Truthfulness: Never invent fake job vacancies, employers, licenses, or credentials.',
      '- Grounding: Base every statement strictly on the applicant profile records provided below.',
      '',
      `Applicant Name: ${input.displayName}`,
      `Nationality: ${input.nationality}`,
      `Current Location: ${input.currentCity}, ${input.currentCountry}`,
      `Target Dubai Sector: ${sectorLabel}`,
      `Desired Job Categories: ${input.desiredJobCategories.join(', ')}`,
      `Overall Experience Level: ${input.experienceLevel}`,
      `Salary Expectation: ${input.salaryExpectationAed}`,
      `Preferred Dubai Work Location: ${input.preferredLocation}`,
      `Relocation Readiness: ${relocationLabel}`,
      `Notice / Availability: ${availabilityLabel}`,
      `UAE Work Authorization: ${workAuthLabel}`,
      `Passport Readiness: ${input.passportStatus}`,
      `Portfolio URL: ${input.portfolioUrl ?? 'Not provided'}`,
      '',
      'Education & Training History:',
      educationLines,
      '',
      'Employment History:',
      experienceLines,
      '',
      `Skills, Software, Languages & Certifications:\n${skillLines}`,
    ].join('\n');

    const parsed = await generateStructuredJson({
      operation: 'intelligence.readiness',
      taskTier: 'structured_extraction',
      executionMode: 'interactions',
      systemInstruction:
        'You are the JOBBRIDGE AI Career Intelligence Analyst. Provide truthful, inclusive, and practical career intelligence for adult Ethiopian jobseekers (vocational, TVET, skilled trade, and degree-qualified alike) pursuing verified Dubai employment. Never fabricate employers, vacancies, or qualifications, and never dismiss non-university candidates.',
      contents: prompt,
      validator: intelligenceBriefAiSchema,
      callerUid: options?.callerUid,
      cache: {
        namespace: 'applicant.readiness',
        keyMaterial: {
          callerUid: options?.callerUid ?? 'anonymous',
          input,
        },
        ttlMs: AI_RUNTIME_POLICY.cacheTtlMs.profileReadiness,
      },
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          readinessSummary: {
            type: Type.STRING,
            description: 'A 2-3 sentence factual assessment of overall readiness for Dubai roles.',
          },
          careerPathwayFit: {
            type: Type.STRING,
            description:
              '2 sentences matching the applicant background (whether TVET, practical trade, or academic) to realistic Dubai role categories and salary/location preferences.',
          },
          qualificationRecognitionNotes: {
            type: Type.STRING,
            description:
              'Practical notes on how Ethiopian TVET levels, certificates, degrees, or work experience are evaluated or attested for UAE MOHRE compliance.',
          },
          verifiedStrengths: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: 'Up to 4 strengths grounded strictly in recorded applicant inputs.',
          },
          qualificationGaps: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description:
              'Up to 4 factual profile gaps, missing languages/tools, or certification steps to strengthen competitiveness.',
          },
          dubaiMobilityChecklist: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: 'Up to 4 practical Ethiopia-to-Dubai readiness & compliance actions.',
          },
        },
        required: [
          'readinessSummary',
          'careerPathwayFit',
          'qualificationRecognitionNotes',
          'verifiedStrengths',
          'qualificationGaps',
          'dubaiMobilityChecklist',
        ],
      },
    });

    return {
      generatedAt: new Date().toISOString(),
      readinessSummary: parsed.readinessSummary,
      careerPathwayFit: parsed.careerPathwayFit,
      qualificationRecognitionNotes: parsed.qualificationRecognitionNotes,
      verifiedStrengths: parsed.verifiedStrengths ?? [],
      qualificationGaps: parsed.qualificationGaps ?? [],
      dubaiMobilityChecklist: parsed.dubaiMobilityChecklist ?? [],
    };
  }

  async analyzeCvDocument(
    extractedDoc: ExtractedCvDocument,
    comparisonContext: CvComparisonContextInput,
    options?: { callerUid?: string }
  ): Promise<CvIntelligenceReport> {
    assertAdultAndAiConsent(
      {
        isAdultConfirmed: comparisonContext.isAdultConfirmed,
        aiProcessingConsent: comparisonContext.aiProcessingConsent,
      },
      'CV intelligence extraction'
    );

    const instructionsText = [
      'Extract factual structured career data from the attached/provided CV document.',
      'STRICT TRUTHFULNESS RULES:',
      '1. NEVER invent missing information. If a field is not explicitly present in the CV, return null (and confidence="none", confidenceScore=0, cvEvidence=null).',
      '2. NEVER assume a certificate or license exists unless explicitly named in the CV.',
      '3. NEVER invent graduation dates or start dates. Return YYYY or YYYY-MM only if explicitly stated; otherwise return null.',
      '4. NEVER change, round, or extend employment dates. Preserve exact startDate/endDate written (normalize e.g. "Jan 2022" -> "2022-01", "2022" -> "2022", or null if omitted).',
      '5. NEVER exaggerate job responsibilities, achievements, seniority, or skill proficiency. If a language or skill has no stated proficiency level in the CV, set proficiency to null.',
      '6. Record a short verbatim cvEvidence quote from the document and honest confidence ("high"|"medium"|"low"|"none", 0-100) for every extracted field and record.',
      '7. Include TVET Levels I-V, vocational certificates, short courses, diplomas, degrees, and apprenticeships under education.',
      '',
      `Document Filename: ${extractedDoc.fileName}`,
      `Discovered Embedded Hyperlink URLs: ${
        extractedDoc.discoveredUrls.length > 0
          ? extractedDoc.discoveredUrls.join(', ')
          : 'None detected'
      }`,
      extractedDoc.isScannedPdf
        ? 'Note: This PDF appears image-based; inspect the attached PDF pages directly.'
        : `\n--- BEGIN EXTRACTED CV CONTENT ---\n${extractedDoc.extractedText.slice(0, 32000)}\n--- END EXTRACTED CV CONTENT ---`,
    ].join('\n');

    const contents =
      extractedDoc.isScannedPdf && extractedDoc.pdfBase64ForMultimodal
        ? {
            parts: [
              {
                inlineData: {
                  mimeType: 'application/pdf',
                  data: extractedDoc.pdfBase64ForMultimodal,
                },
              },
              { text: instructionsText },
            ],
          }
        : instructionsText;

    const isMultimodalScannedPdf = Boolean(
      extractedDoc.isScannedPdf && extractedDoc.pdfBase64ForMultimodal
    );

    const parsedRaw = await generateStructuredJson({
      operation: 'cv.analyze',
      taskTier: 'structured_extraction',
      executionMode: isMultimodalScannedPdf ? 'generate_content' : 'interactions',
      systemInstruction:
        'You are the JOBBRIDGE AI CV Intelligence Agent. Extract structured CV information strictly from the source document with zero fabrication, zero date invention, zero credential assumptions, and explicit verbatim evidence and confidence scores.',
      contents,
      validator: rawGeminiCvExtractionSchema,
      callerUid: options?.callerUid,
      cache: {
        namespace: 'applicant.cv_extract',
        keyMaterial: {
          callerUid: options?.callerUid ?? 'anonymous',
          fileName: extractedDoc.fileName,
          discoveredUrls: extractedDoc.discoveredUrls,
          isScannedPdf: extractedDoc.isScannedPdf,
          extractedText: extractedDoc.extractedText.slice(0, 32000),
          pdfBase64: extractedDoc.pdfBase64ForMultimodal ?? null,
        },
        ttlMs: AI_RUNTIME_POLICY.cacheTtlMs.cvExtraction,
      },
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          personalDetails: {
            type: Type.OBJECT,
            properties: {
              fullName: personalFieldSchema,
              email: personalFieldSchema,
              phoneNumber: personalFieldSchema,
              nationality: personalFieldSchema,
              currentCountry: personalFieldSchema,
              currentCity: personalFieldSchema,
              portfolioUrl: personalFieldSchema,
            },
            required: [
              'fullName',
              'email',
              'phoneNumber',
              'nationality',
              'currentCountry',
              'currentCity',
              'portfolioUrl',
            ],
          },
          education: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                educationCategory: {
                  type: Type.STRING,
                  nullable: true,
                  enum: [
                    'tvet_level_1',
                    'tvet_level_2',
                    'tvet_level_3',
                    'tvet_level_4',
                    'tvet_level_5',
                    'certificate',
                    'diploma',
                    'bsc',
                    'msc',
                    'phd',
                    'professional_certification',
                    'short_course',
                    'high_school',
                    'practical_experience',
                  ],
                },
                institution: { type: Type.STRING, nullable: true },
                qualification: { type: Type.STRING, nullable: true },
                fieldOfStudy: { type: Type.STRING, nullable: true },
                country: { type: Type.STRING, nullable: true },
                startDate: { type: Type.STRING, nullable: true },
                graduationDate: { type: Type.STRING, nullable: true },
                completionStatus: {
                  type: Type.STRING,
                  nullable: true,
                  enum: ['completed', 'in_progress', 'partial'],
                },
                confidence: { type: Type.STRING, enum: ['high', 'medium', 'low', 'none'] },
                confidenceScore: { type: Type.INTEGER },
                cvEvidence: { type: Type.STRING, nullable: true },
              },
              required: [
                'educationCategory',
                'institution',
                'qualification',
                'fieldOfStudy',
                'country',
                'startDate',
                'graduationDate',
                'completionStatus',
                'confidence',
                'confidenceScore',
                'cvEvidence',
              ],
            },
          },
          employmentHistory: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                employer: { type: Type.STRING, nullable: true },
                jobTitle: { type: Type.STRING, nullable: true },
                industry: { type: Type.STRING, nullable: true },
                location: { type: Type.STRING, nullable: true },
                startDate: { type: Type.STRING, nullable: true },
                endDate: { type: Type.STRING, nullable: true },
                isCurrent: { type: Type.BOOLEAN, nullable: true },
                responsibilitiesSummary: { type: Type.STRING, nullable: true },
                responsibilities: { type: Type.ARRAY, items: { type: Type.STRING } },
                achievements: { type: Type.STRING, nullable: true },
                toolsAndSystems: { type: Type.ARRAY, items: { type: Type.STRING } },
                confidence: { type: Type.STRING, enum: ['high', 'medium', 'low', 'none'] },
                confidenceScore: { type: Type.INTEGER },
                cvEvidence: { type: Type.STRING, nullable: true },
              },
              required: [
                'employer',
                'jobTitle',
                'industry',
                'location',
                'startDate',
                'endDate',
                'isCurrent',
                'responsibilitiesSummary',
                'responsibilities',
                'achievements',
                'toolsAndSystems',
                'confidence',
                'confidenceScore',
                'cvEvidence',
              ],
            },
          },
          technicalSkills: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                name: { type: Type.STRING },
                category: {
                  type: Type.STRING,
                  enum: ['technical', 'software', 'professional', 'trade', 'soft_skill'],
                },
                proficiency: {
                  type: Type.STRING,
                  nullable: true,
                  enum: ['foundational', 'intermediate', 'advanced', 'certified'],
                },
                confidence: { type: Type.STRING, enum: ['high', 'medium', 'low', 'none'] },
                confidenceScore: { type: Type.INTEGER },
                cvEvidence: { type: Type.STRING, nullable: true },
              },
              required: ['name', 'category', 'proficiency', 'confidence', 'confidenceScore', 'cvEvidence'],
            },
          },
          professionalCertificates: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                name: { type: Type.STRING },
                issuingBody: { type: Type.STRING, nullable: true },
                issueDate: { type: Type.STRING, nullable: true },
                confidence: { type: Type.STRING, enum: ['high', 'medium', 'low', 'none'] },
                confidenceScore: { type: Type.INTEGER },
                cvEvidence: { type: Type.STRING, nullable: true },
              },
              required: ['name', 'issuingBody', 'issueDate', 'confidence', 'confidenceScore', 'cvEvidence'],
            },
          },
          languageProficiencies: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                language: { type: Type.STRING },
                proficiency: {
                  type: Type.STRING,
                  nullable: true,
                  enum: [
                    'foundational',
                    'intermediate',
                    'advanced',
                    'conversational',
                    'fluent',
                    'native',
                  ],
                },
                statedLevelText: { type: Type.STRING, nullable: true },
                confidence: { type: Type.STRING, enum: ['high', 'medium', 'low', 'none'] },
                confidenceScore: { type: Type.INTEGER },
                cvEvidence: { type: Type.STRING, nullable: true },
              },
              required: [
                'language',
                'proficiency',
                'statedLevelText',
                'confidence',
                'confidenceScore',
                'cvEvidence',
              ],
            },
          },
          projectsAndPortfolios: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                role: { type: Type.STRING, nullable: true },
                description: { type: Type.STRING },
                technologies: { type: Type.ARRAY, items: { type: Type.STRING } },
                url: { type: Type.STRING, nullable: true },
                confidence: { type: Type.STRING, enum: ['high', 'medium', 'low', 'none'] },
                confidenceScore: { type: Type.INTEGER },
                cvEvidence: { type: Type.STRING, nullable: true },
              },
              required: [
                'title',
                'role',
                'description',
                'technologies',
                'url',
                'confidence',
                'confidenceScore',
                'cvEvidence',
              ],
            },
          },
        },
        required: [
          'personalDetails',
          'education',
          'employmentHistory',
          'technicalSkills',
          'professionalCertificates',
          'languageProficiencies',
          'projectsAndPortfolios',
        ],
      },
    });

    const hasAnyExtractedFacts = Boolean(
      parsedRaw.personalDetails.fullName.value ||
        parsedRaw.personalDetails.email.value ||
        parsedRaw.education.length > 0 ||
        parsedRaw.employmentHistory.length > 0 ||
        parsedRaw.technicalSkills.length > 0 ||
        parsedRaw.professionalCertificates.length > 0
    );

    if (extractedDoc.isScannedPdf && extractedDoc.extractedText.length < 20 && !hasAnyExtractedFacts) {
      throw new CvValidationError(
        'The uploaded PDF appears empty or unreadable and yielded no extractable CV details. Please upload a text-based PDF/DOCX or clearer scan.',
        400
      );
    }

    return reconcileCvWithApplicantProfile(parsedRaw, extractedDoc, comparisonContext);
  }
}

export const applicantAgent = new ApplicantAgent();
