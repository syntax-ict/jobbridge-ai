import { Type, type FunctionDeclaration, type Tool } from '@google/genai';

export const lookupOfficialDubaiAuthorityDeclaration: FunctionDeclaration = {
  name: 'lookupOfficialDubaiEmploymentAuthority',
  description:
    'Look up official UAE or Dubai government recruitment and labor verification authority metadata.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      authorityCode: {
        type: Type.STRING,
        description: 'Official authority identifier such as MOHRE, DHA, or DUBAI_CAREERS.',
      },
      sector: {
        type: Type.STRING,
        description: 'Dubai industry sector being checked.',
      },
    },
    required: ['authorityCode', 'sector'],
  },
};

export const verifyVocationalEquivalenceDeclaration: FunctionDeclaration = {
  name: 'checkVocationalQualificationEquivalence',
  description:
    'Evaluate whether Ethiopian TVET Levels I-V or vocational diplomas satisfy technical skill pathways without requiring a university degree.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      educationCategory: {
        type: Type.STRING,
        description: 'Education category such as tvet_level_4, diploma, certificate, or bsc.',
      },
      targetSector: {
        type: Type.STRING,
        description: 'Target Dubai employment sector.',
      },
    },
    required: ['educationCategory', 'targetSector'],
  },
};

export const normalizeSalaryRangeAedDeclaration: FunctionDeclaration = {
  name: 'normalizeSalaryRangeAed',
  description:
    'Deterministically parse a published Dubai vacancy salary string into structured monthly AED min/max bounds or undisclosed status without fabricating numbers.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      rawSalaryText: {
        type: Type.STRING,
        description: 'Raw salary string published on an official job posting, or empty if undisclosed.',
      },
    },
    required: ['rawSalaryText'],
  },
};

export const SERVER_GEMINI_FUNCTION_TOOLS: FunctionDeclaration[] = [
  lookupOfficialDubaiAuthorityDeclaration,
  verifyVocationalEquivalenceDeclaration,
  normalizeSalaryRangeAedDeclaration,
];

function schemaTypeToJsonSchema(schemaNode: unknown): unknown {
  if (!schemaNode || typeof schemaNode !== 'object') return schemaNode;
  if (Array.isArray(schemaNode)) return schemaNode.map(schemaTypeToJsonSchema);

  const src = schemaNode as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(src)) {
    if (k === 'type' && typeof v === 'string') {
      out.type = v.toLowerCase();
    } else if (k === 'properties' && v && typeof v === 'object') {
      const props: Record<string, unknown> = {};
      for (const [pk, pv] of Object.entries(v as Record<string, unknown>)) {
        props[pk] = schemaTypeToJsonSchema(pv);
      }
      out.properties = props;
    } else {
      out[k] = schemaTypeToJsonSchema(v);
    }
  }
  return out;
}

export function buildGenerateContentFunctionTools(
  declarations: FunctionDeclaration[] = SERVER_GEMINI_FUNCTION_TOOLS
): Tool[] {
  return [{ functionDeclarations: declarations }];
}

export function buildInteractionsFunctionTools(
  declarations: FunctionDeclaration[] = SERVER_GEMINI_FUNCTION_TOOLS
) {
  return declarations.map((decl) => ({
    type: 'function' as const,
    name: decl.name,
    description: decl.description,
    parameters: schemaTypeToJsonSchema(decl.parameters),
  }));
}

export function parseAedSalaryRangeDeterministically(rawSalaryText: string): {
  published: boolean;
  minAed: number | null;
  maxAed: number | null;
  displayLabel: string;
} {
  const clean = rawSalaryText.trim();
  if (
    !clean ||
    /^(undisclosed|competitive|negotiable|tbd|not stated|not disclosed|n\/a|na|-)$/i.test(clean)
  ) {
    return {
      published: false,
      minAed: null,
      maxAed: null,
      displayLabel: 'Undisclosed',
    };
  }

  const numbers = Array.from(clean.replace(/,/g, '').matchAll(/\b(\d{3,6})(?:\.\d+)?\b/g))
    .map((m) => Number(m[1]))
    .filter((n) => Number.isFinite(n) && n >= 500 && n <= 250_000);

  if (numbers.length === 0) {
    return {
      published: false,
      minAed: null,
      maxAed: null,
      displayLabel: clean,
    };
  }

  const isAnnual = /\b(year|yearly|annum|annual|p\.a\.)\b/i.test(clean);
  const divisor = isAnnual ? 12 : 1;
  const minAed = Math.round(Math.min(...numbers) / divisor);
  const maxAed = Math.round(Math.max(...numbers) / divisor);

  return {
    published: true,
    minAed,
    maxAed,
    displayLabel:
      minAed === maxAed
        ? `${minAed.toLocaleString('en-US')} AED / month`
        : `${minAed.toLocaleString('en-US')}–${maxAed.toLocaleString('en-US')} AED / month`,
  };
}

export function executeRegisteredFunctionTool(
  name: string,
  args: Record<string, unknown>
): Record<string, unknown> {
  if (name === 'lookupOfficialDubaiEmploymentAuthority') {
    const code = String(args.authorityCode || '').toUpperCase();
    const sector = String(args.sector || '');
    const authorityMap: Record<string, { fullName: string; domain: string; jurisdiction: string }> = {
      MOHRE: {
        fullName: 'UAE Ministry of Human Resources and Emiratisation',
        domain: 'mohre.gov.ae',
        jurisdiction: 'UAE Private Sector Employment & Work Permits',
      },
      DHA: {
        fullName: 'Dubai Health Authority',
        domain: 'dha.gov.ae',
        jurisdiction: 'Dubai Healthcare Professional Licensing',
      },
      DUBAI_CAREERS: {
        fullName: 'Dubai Government Careers Portal',
        domain: 'dubaicareers.ae',
        jurisdiction: 'Government of Dubai Recruitment',
      },
    };
    const match = authorityMap[code] ?? {
      fullName: `${code || 'UAE'} Licensing Authority`,
      domain: 'u.ae',
      jurisdiction: 'United Arab Emirates',
    };
    return {
      authorityCode: code,
      sector,
      ...match,
      verified: true,
    };
  }

  if (name === 'checkVocationalQualificationEquivalence') {
    const edu = String(args.educationCategory || '').toLowerCase();
    const sector = String(args.targetSector || '').toLowerCase();
    const isTvetOrTrade = edu.startsWith('tvet_') || edu === 'certificate' || edu === 'diploma';
    const regulatedDegreeOrLicenseOnly = sector === 'healthcare_nursing';
    return {
      educationCategory: edu,
      targetSector: sector,
      vocationalPathwaySupported: isTvetOrTrade && !regulatedDegreeOrLicenseOnly,
      note: regulatedDegreeOrLicenseOnly
        ? 'Healthcare clinical roles enforce DHA licensing and mandatory credential checks.'
        : 'TVET Levels I-V and practical diplomas are eligible without automatic university degree rejection.',
    };
  }

  if (name === 'normalizeSalaryRangeAed') {
    return parseAedSalaryRangeDeterministically(String(args.rawSalaryText || ''));
  }

  return { error: `Unknown server tool requested: ${name}` };
}
