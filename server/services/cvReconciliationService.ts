import {
  completionStatusSchema,
  educationCategorySchema,
  skillCategorySchema,
  skillProficiencySchema,
  type CvComparisonContextInput,
} from '../../src/shared/schemas.ts';
import type {
  CompletionStatus,
  ConfidenceLevel,
  CvIntelligenceReport,
  EducationCategory,
  ExtractedCertificateItem,
  ExtractedEducationItem,
  ExtractedEmploymentItem,
  ExtractedLanguageItem,
  ExtractedProjectItem,
  ExtractedSkillItem,
  ProvenanceField,
  SkillCategory,
  SkillProficiency,
} from '../../src/shared/types.ts';
import type { ExtractedCvDocument } from './cvExtractionService.ts';

export interface RawGeminiPersonalField {
  value: string | null;
  confidence: ConfidenceLevel;
  confidenceScore: number;
  cvEvidence: string | null;
}

export interface RawGeminiCvExtraction {
  personalDetails: {
    fullName: RawGeminiPersonalField;
    email: RawGeminiPersonalField;
    phoneNumber: RawGeminiPersonalField;
    nationality: RawGeminiPersonalField;
    currentCountry: RawGeminiPersonalField;
    currentCity: RawGeminiPersonalField;
    portfolioUrl: RawGeminiPersonalField;
  };
  education: Array<{
    educationCategory: string | null;
    institution: string | null;
    qualification: string | null;
    fieldOfStudy: string | null;
    country: string | null;
    startDate: string | null;
    graduationDate: string | null;
    completionStatus: string | null;
    confidence: ConfidenceLevel;
    confidenceScore: number;
    cvEvidence: string | null;
  }>;
  employmentHistory: Array<{
    employer: string | null;
    jobTitle: string | null;
    industry: string | null;
    location: string | null;
    startDate: string | null;
    endDate: string | null;
    isCurrent: boolean | null;
    responsibilitiesSummary: string | null;
    responsibilities: string[];
    achievements: string | null;
    toolsAndSystems: string[];
    confidence: ConfidenceLevel;
    confidenceScore: number;
    cvEvidence: string | null;
  }>;
  technicalSkills: Array<{
    name: string;
    category: string;
    proficiency: string | null;
    confidence: ConfidenceLevel;
    confidenceScore: number;
    cvEvidence: string | null;
  }>;
  professionalCertificates: Array<{
    name: string;
    issuingBody: string | null;
    issueDate: string | null;
    confidence: ConfidenceLevel;
    confidenceScore: number;
    cvEvidence: string | null;
  }>;
  languageProficiencies: Array<{
    language: string;
    proficiency: string | null;
    statedLevelText: string | null;
    confidence: ConfidenceLevel;
    confidenceScore: number;
    cvEvidence: string | null;
  }>;
  projectsAndPortfolios: Array<{
    title: string;
    role: string | null;
    description: string;
    technologies: string[];
    url: string | null;
    confidence: ConfidenceLevel;
    confidenceScore: number;
    cvEvidence: string | null;
  }>;
}

function cleanStr(val: string | null | undefined): string | null {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function sanitizeHttpUrl(val: string | null | undefined): string | null {
  const cleaned = cleanStr(val);
  if (!cleaned || cleaned.length > 300) return null;
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function normalizeForCompare(val: string, kind: 'text' | 'phone' | 'url' | 'email'): string {
  const trimmed = val.trim().toLowerCase();
  if (kind === 'phone') {
    return trimmed.replace(/[\s\-()]/g, '');
  }
  if (kind === 'url') {
    return trimmed.replace(/\/+$/, '');
  }
  return trimmed.replace(/\s+/g, ' ');
}

function clampScore(score: number | undefined, confidence: ConfidenceLevel): number {
  if (confidence === 'none') return 0;
  if (typeof score === 'number' && Number.isFinite(score)) {
    return Math.max(0, Math.min(100, Math.round(score)));
  }
  return confidence === 'high' ? 90 : confidence === 'medium' ? 65 : 35;
}

function normalizeConfidence(val: unknown, hasValue: boolean): ConfidenceLevel {
  if (!hasValue) return 'none';
  if (val === 'high' || val === 'medium' || val === 'low') return val;
  return 'medium';
}

function reconcilePersonalField(params: {
  fieldKey: string;
  label: string;
  raw: RawGeminiPersonalField | undefined;
  applicantValueRaw: string | undefined;
  compareKind: 'text' | 'phone' | 'url' | 'email';
  isUrl?: boolean;
}): ProvenanceField<string> {
  const cvVal = params.isUrl
    ? sanitizeHttpUrl(params.raw?.value)
    : cleanStr(params.raw?.value);
  const appVal = params.isUrl
    ? sanitizeHttpUrl(params.applicantValueRaw)
    : cleanStr(params.applicantValueRaw);
  const evidence = cleanStr(params.raw?.cvEvidence) ?? undefined;

  if (cvVal && appVal) {
    const matches =
      normalizeForCompare(cvVal, params.compareKind) ===
      normalizeForCompare(appVal, params.compareKind);
    const conf = normalizeConfidence(params.raw?.confidence, true);
    const score = clampScore(params.raw?.confidenceScore, conf);

    if (matches) {
      return {
        fieldKey: params.fieldKey,
        label: params.label,
        value: cvVal,
        applicantValue: appVal,
        status: 'confirmed',
        source: 'both_matched',
        confidence: conf,
        confidenceScore: score,
        ...(evidence ? { cvEvidence: evidence } : {}),
      };
    }

    return {
      fieldKey: params.fieldKey,
      label: params.label,
      value: cvVal,
      applicantValue: appVal,
      status: 'conflicting',
      source: 'cv_document',
      confidence: conf,
      confidenceScore: score,
      ...(evidence ? { cvEvidence: evidence } : {}),
      conflictDetails: `CV states "${cvVal}" whereas your approved profile has "${appVal}".`,
    };
  }

  if (cvVal && !appVal) {
    const conf = normalizeConfidence(params.raw?.confidence, true);
    return {
      fieldKey: params.fieldKey,
      label: params.label,
      value: cvVal,
      applicantValue: null,
      status: 'cv_extracted',
      source: 'cv_document',
      confidence: conf,
      confidenceScore: clampScore(params.raw?.confidenceScore, conf),
      ...(evidence ? { cvEvidence: evidence } : {}),
    };
  }

  if (!cvVal && appVal) {
    return {
      fieldKey: params.fieldKey,
      label: params.label,
      value: null,
      applicantValue: appVal,
      status: 'applicant_provided',
      source: 'applicant_profile',
      confidence: 'high',
      confidenceScore: 100,
    };
  }

  return {
    fieldKey: params.fieldKey,
    label: params.label,
    value: null,
    applicantValue: null,
    status: 'missing',
    source: 'not_found',
    confidence: 'none',
    confidenceScore: 0,
  };
}

export function reconcileCvWithApplicantProfile(
  raw: RawGeminiCvExtraction,
  extractedDoc: ExtractedCvDocument,
  ctx: CvComparisonContextInput
): CvIntelligenceReport {
  const personalDetails = {
    fullName: reconcilePersonalField({
      fieldKey: 'fullName',
      label: 'Full Name',
      raw: raw.personalDetails?.fullName,
      applicantValueRaw: ctx.fullName,
      compareKind: 'text',
    }),
    email: reconcilePersonalField({
      fieldKey: 'email',
      label: 'Email Address',
      raw: raw.personalDetails?.email,
      applicantValueRaw: ctx.email,
      compareKind: 'email',
    }),
    phoneNumber: reconcilePersonalField({
      fieldKey: 'phoneNumber',
      label: 'Phone Number',
      raw: raw.personalDetails?.phoneNumber,
      applicantValueRaw: ctx.phoneNumber,
      compareKind: 'phone',
    }),
    nationality: reconcilePersonalField({
      fieldKey: 'nationality',
      label: 'Nationality',
      raw: raw.personalDetails?.nationality,
      applicantValueRaw: ctx.nationality,
      compareKind: 'text',
    }),
    currentCountry: reconcilePersonalField({
      fieldKey: 'currentCountry',
      label: 'Current Country',
      raw: raw.personalDetails?.currentCountry,
      applicantValueRaw: ctx.currentCountry,
      compareKind: 'text',
    }),
    currentCity: reconcilePersonalField({
      fieldKey: 'currentCity',
      label: 'Current City',
      raw: raw.personalDetails?.currentCity,
      applicantValueRaw: ctx.currentCity,
      compareKind: 'text',
    }),
    portfolioUrl: reconcilePersonalField({
      fieldKey: 'portfolioUrl',
      label: 'Portfolio / LinkedIn URL',
      raw: raw.personalDetails?.portfolioUrl,
      applicantValueRaw: ctx.portfolioUrl,
      compareKind: 'url',
      isUrl: true,
    }),
  };

  const education: ExtractedEducationItem[] = (raw.education ?? []).slice(0, 20).map((edu, idx) => {
    const inst = cleanStr(edu.institution);
    const qual = cleanStr(edu.qualification);
    const field = cleanStr(edu.fieldOfStudy);
    const country = cleanStr(edu.country);
    const startDate = cleanStr(edu.startDate);
    const graduationDate = cleanStr(edu.graduationDate);
    const parsedCat = educationCategorySchema.safeParse(edu.educationCategory);
    const educationCategory: EducationCategory | null = parsedCat.success ? parsedCat.data : null;
    const parsedStatus = completionStatusSchema.safeParse(edu.completionStatus);
    const completionStatus: CompletionStatus | null = parsedStatus.success
      ? parsedStatus.data
      : null;

    const missingFields: string[] = [];
    if (!educationCategory) missingFields.push('educationCategory');
    if (!inst) missingFields.push('institution');
    if (!qual) missingFields.push('qualification');
    if (!field) missingFields.push('fieldOfStudy');
    if (!country) missingFields.push('country');
    if (!startDate) missingFields.push('startDate');
    if (!graduationDate && completionStatus === 'completed') missingFields.push('graduationDate');

    const existingMatch = ctx.existingEducations.find(
      (ex) =>
        inst &&
        ex.institution.toLowerCase().includes(inst.toLowerCase()) &&
        qual &&
        ex.qualification.toLowerCase().includes(qual.toLowerCase())
    );

    let status: ExtractedEducationItem['status'] = 'cv_extracted';
    let source: ExtractedEducationItem['source'] = 'cv_document';
    let conflictNote: string | undefined;

    if (existingMatch) {
      const gradMismatch =
        graduationDate &&
        existingMatch.graduationDate &&
        graduationDate !== existingMatch.graduationDate;
      const startMismatch = startDate && existingMatch.startDate && startDate !== existingMatch.startDate;
      if (gradMismatch || startMismatch) {
        status = 'conflicting';
        source = 'cv_document';
        conflictNote = `Dates in CV (${startDate ?? '?'} – ${graduationDate ?? '?'}) differ from profile (${existingMatch.startDate} – ${existingMatch.graduationDate ?? 'Ongoing'}).`;
      } else {
        status = 'confirmed';
        source = 'both_matched';
      }
    }

    const conf = normalizeConfidence(edu.confidence, Boolean(inst || qual));
    return {
      itemId: `cv_edu_${idx}`,
      educationCategory,
      institution: inst,
      qualification: qual,
      fieldOfStudy: field,
      country,
      startDate,
      graduationDate,
      completionStatus,
      status,
      source,
      confidence: conf,
      confidenceScore: clampScore(edu.confidenceScore, conf),
      ...(cleanStr(edu.cvEvidence) ? { cvEvidence: cleanStr(edu.cvEvidence)! } : {}),
      missingFields,
      ...(conflictNote ? { conflictNote } : {}),
    };
  });

  const employmentHistory: ExtractedEmploymentItem[] = (raw.employmentHistory ?? [])
    .slice(0, 20)
    .map((exp, idx) => {
      const employer = cleanStr(exp.employer);
      const jobTitle = cleanStr(exp.jobTitle);
      const industry = cleanStr(exp.industry);
      const location = cleanStr(exp.location);
      const startDate = cleanStr(exp.startDate);
      const endDate = cleanStr(exp.endDate);
      const isCurrent = typeof exp.isCurrent === 'boolean' ? exp.isCurrent : null;
      const responsibilitiesSummary = cleanStr(exp.responsibilitiesSummary);
      const responsibilities = (exp.responsibilities ?? [])
        .map((r) => r.trim())
        .filter((r) => r.length > 0)
        .slice(0, 12);
      const achievements = cleanStr(exp.achievements);
      const toolsAndSystems = (exp.toolsAndSystems ?? [])
        .map((t) => t.trim())
        .filter((t) => t.length > 0)
        .slice(0, 20);

      const missingFields: string[] = [];
      if (!employer) missingFields.push('employer');
      if (!jobTitle) missingFields.push('jobTitle');
      if (!industry) missingFields.push('industry');
      if (!location) missingFields.push('location');
      if (!startDate) missingFields.push('startDate');
      if (!isCurrent && !endDate) missingFields.push('endDate');

      const existingMatch = ctx.existingExperiences.find(
        (ex) =>
          employer &&
          ex.employer.toLowerCase() === employer.toLowerCase() &&
          jobTitle &&
          ex.jobTitle.toLowerCase() === jobTitle.toLowerCase()
      );

      let status: ExtractedEmploymentItem['status'] = 'cv_extracted';
      let source: ExtractedEmploymentItem['source'] = 'cv_document';
      let conflictNote: string | undefined;

      if (existingMatch) {
        const startDiff = startDate && existingMatch.startDate !== startDate;
        const endDiff = endDate && existingMatch.endDate && existingMatch.endDate !== endDate;
        if (startDiff || endDiff) {
          status = 'conflicting';
          conflictNote = `Employment dates in CV (${startDate ?? '?'} – ${endDate ?? 'Present'}) differ from profile (${existingMatch.startDate} – ${existingMatch.endDate ?? 'Present'}).`;
        } else {
          status = 'confirmed';
          source = 'both_matched';
        }
      }

      const conf = normalizeConfidence(exp.confidence, Boolean(employer || jobTitle));
      return {
        itemId: `cv_exp_${idx}`,
        employer,
        jobTitle,
        industry,
        location,
        startDate,
        endDate,
        isCurrent,
        responsibilitiesSummary,
        responsibilities,
        achievements,
        toolsAndSystems,
        status,
        source,
        confidence: conf,
        confidenceScore: clampScore(exp.confidenceScore, conf),
        ...(cleanStr(exp.cvEvidence) ? { cvEvidence: cleanStr(exp.cvEvidence)! } : {}),
        missingFields,
        ...(conflictNote ? { conflictNote } : {}),
      };
    });

  const existingSkillLower = new Set(ctx.existingSkills.map((s) => s.trim().toLowerCase()));

  const technicalAndProfessionalSkills: ExtractedSkillItem[] = (raw.technicalSkills ?? [])
    .filter((s) => cleanStr(s.name))
    .slice(0, 40)
    .map((sk, idx) => {
      const name = cleanStr(sk.name)!;
      const parsedCat = skillCategorySchema.safeParse(sk.category);
      const category: SkillCategory = parsedCat.success ? parsedCat.data : 'technical';
      const parsedProf = skillProficiencySchema.safeParse(sk.proficiency);
      const proficiency: SkillProficiency | null = parsedProf.success ? parsedProf.data : null;
      const isMatched = existingSkillLower.has(name.toLowerCase());
      const conf = normalizeConfidence(sk.confidence, true);

      return {
        itemId: `cv_skl_${idx}`,
        name,
        category,
        proficiency,
        status: isMatched ? 'confirmed' : 'cv_extracted',
        source: isMatched ? 'both_matched' : 'cv_document',
        confidence: conf,
        confidenceScore: clampScore(sk.confidenceScore, conf),
        ...(cleanStr(sk.cvEvidence) ? { cvEvidence: cleanStr(sk.cvEvidence)! } : {}),
        missingFields: proficiency ? [] : ['proficiency'],
      };
    });

  const professionalCertificates: ExtractedCertificateItem[] = (
    raw.professionalCertificates ?? []
  )
    .filter((c) => cleanStr(c.name))
    .slice(0, 20)
    .map((cert, idx) => {
      const name = cleanStr(cert.name)!;
      const issuingBody = cleanStr(cert.issuingBody);
      const issueDate = cleanStr(cert.issueDate);
      const isMatched = existingSkillLower.has(name.toLowerCase());
      const conf = normalizeConfidence(cert.confidence, true);
      const missingFields: string[] = [];
      if (!issuingBody) missingFields.push('issuingBody');
      if (!issueDate) missingFields.push('issueDate');

      return {
        itemId: `cv_cert_${idx}`,
        name,
        issuingBody,
        issueDate,
        status: isMatched ? 'confirmed' : 'cv_extracted',
        source: isMatched ? 'both_matched' : 'cv_document',
        confidence: conf,
        confidenceScore: clampScore(cert.confidenceScore, conf),
        ...(cleanStr(cert.cvEvidence) ? { cvEvidence: cleanStr(cert.cvEvidence)! } : {}),
        missingFields,
      };
    });

  const languageProficiencies: ExtractedLanguageItem[] = (raw.languageProficiencies ?? [])
    .filter((l) => cleanStr(l.language))
    .slice(0, 15)
    .map((lang, idx) => {
      const language = cleanStr(lang.language)!;
      const parsedProf = skillProficiencySchema.safeParse(lang.proficiency);
      const proficiency: SkillProficiency | null = parsedProf.success ? parsedProf.data : null;
      const statedLevelText = cleanStr(lang.statedLevelText);
      const isMatched = existingSkillLower.has(language.toLowerCase());
      const conf = normalizeConfidence(lang.confidence, true);

      return {
        itemId: `cv_lang_${idx}`,
        language,
        proficiency,
        statedLevelText,
        status: isMatched ? 'confirmed' : 'cv_extracted',
        source: isMatched ? 'both_matched' : 'cv_document',
        confidence: conf,
        confidenceScore: clampScore(lang.confidenceScore, conf),
        ...(cleanStr(lang.cvEvidence) ? { cvEvidence: cleanStr(lang.cvEvidence)! } : {}),
        missingFields: proficiency ? [] : ['proficiency'],
      };
    });

  const projectsAndPortfolios: ExtractedProjectItem[] = (raw.projectsAndPortfolios ?? [])
    .filter((p) => cleanStr(p.title))
    .slice(0, 15)
    .map((proj, idx) => {
      const title = cleanStr(proj.title)!;
      const role = cleanStr(proj.role);
      const description = cleanStr(proj.description) ?? '';
      const url = sanitizeHttpUrl(proj.url);
      const technologies = (proj.technologies ?? [])
        .map((t) => t.trim())
        .filter((t) => t.length > 0)
        .slice(0, 15);
      const conf = normalizeConfidence(proj.confidence, true);

      return {
        itemId: `cv_proj_${idx}`,
        title,
        role,
        description,
        technologies,
        url,
        status: 'cv_extracted',
        source: 'cv_document',
        confidence: conf,
        confidenceScore: clampScore(proj.confidenceScore, conf),
        ...(cleanStr(proj.cvEvidence) ? { cvEvidence: cleanStr(proj.cvEvidence)! } : {}),
        missingFields: url ? [] : ['url'],
      };
    });

  // Summarize statuses & missing/conflicting notes
  const personalList = Object.values(personalDetails);
  const allStatuses = [
    ...personalList.map((f) => f.status),
    ...education.map((i) => i.status),
    ...employmentHistory.map((i) => i.status),
    ...technicalAndProfessionalSkills.map((i) => i.status),
    ...professionalCertificates.map((i) => i.status),
    ...languageProficiencies.map((i) => i.status),
    ...projectsAndPortfolios.map((i) => i.status),
  ];

  const confirmedCount = allStatuses.filter((s) => s === 'confirmed').length;
  const cvExtractedCount = allStatuses.filter((s) => s === 'cv_extracted').length;
  const conflictingCount = allStatuses.filter((s) => s === 'conflicting').length;
  const missingCount = allStatuses.filter((s) => s === 'missing').length;
  const applicantProvidedCount = allStatuses.filter((s) => s === 'applicant_provided').length;

  const missingInformationNotes: string[] = [];
  for (const field of personalList) {
    if (field.status === 'missing') {
      missingInformationNotes.push(`${field.label}: Not found in CV or applicant profile.`);
    }
  }
  for (const edu of education) {
    if (edu.missingFields.length > 0) {
      missingInformationNotes.push(
        `Education (${edu.qualification ?? edu.institution ?? 'Entry'}): Missing ${edu.missingFields.join(', ')}.`
      );
    }
  }
  for (const exp of employmentHistory) {
    if (exp.missingFields.length > 0) {
      missingInformationNotes.push(
        `Employment (${exp.jobTitle ?? exp.employer ?? 'Role'}): Missing ${exp.missingFields.join(', ')}.`
      );
    }
  }

  const conflictingInformationNotes: string[] = [];
  for (const field of personalList) {
    if (field.status === 'conflicting' && field.conflictDetails) {
      conflictingInformationNotes.push(`${field.label}: ${field.conflictDetails}`);
    }
  }
  for (const edu of education) {
    if (edu.status === 'conflicting' && edu.conflictNote) {
      conflictingInformationNotes.push(edu.conflictNote);
    }
  }
  for (const exp of employmentHistory) {
    if (exp.status === 'conflicting' && exp.conflictNote) {
      conflictingInformationNotes.push(exp.conflictNote);
    }
  }

  return {
    analyzedAt: new Date().toISOString(),
    fileMeta: {
      fileName: extractedDoc.fileName,
      mimeType: extractedDoc.mimeType,
      fileSizeBytes: extractedDoc.fileSizeBytes,
      extractedCharCount: extractedDoc.extractedText.length,
      persistedToStorage: false,
    },
    extractedTextExcerpt: extractedDoc.extractedTextExcerpt,
    standardizedApplicantProfile: {
      personalDetails,
      education,
      employmentHistory,
      technicalAndProfessionalSkills,
      professionalCertificates,
      languageProficiencies,
      projectsAndPortfolios,
    },
    truthfulnessSummary: {
      confirmedCount,
      cvExtractedCount,
      conflictingCount,
      missingCount,
      applicantProvidedCount,
      missingInformationNotes: missingInformationNotes.slice(0, 12),
      conflictingInformationNotes: conflictingInformationNotes.slice(0, 12),
    },
  };
}
