import { Type } from '@google/genai';
import type { z } from 'zod';
import { DUBAI_SECTORS } from '../../src/shared/constants.ts';
import type { intelligenceReadinessRequestSchema } from '../../src/shared/schemas.ts';
import type { ApplicantIntelligenceBrief } from '../../src/shared/types.ts';
import { DEFAULT_GEMINI_MODEL, getGeminiClient, isGeminiConfigured } from './geminiClient.ts';

type IntelligenceReadinessInput = z.infer<typeof intelligenceReadinessRequestSchema>;

class AgentOrchestrator {
  async evaluateProfileReadiness(
    input: IntelligenceReadinessInput
  ): Promise<ApplicantIntelligenceBrief> {
    if (!input.isAdultConfirmed) {
      throw new Error('Adult eligibility confirmation (18+) is required before AI evaluation.');
    }

    if (!isGeminiConfigured()) {
      throw new Error(
        'AI reasoning service is awaiting a configured GEMINI_API_KEY in Settings > Secrets.'
      );
    }

    const sectorLabel =
      DUBAI_SECTORS.find((s) => s.value === input.targetDubaiSector)?.label ??
      input.targetDubaiSector;

    const ai = getGeminiClient();

    const prompt = [
      'Evaluate the career readiness of an adult Ethiopian jobseeker preparing for legitimate employment in Dubai, UAE.',
      'Rules:',
      '- Never invent fake job vacancies, employers, salaries, or fabricated credentials.',
      '- Base your evaluation strictly on the provided verified applicant profile fields.',
      '- Keep recommendations concise, factual, and actionable for Ethiopia-to-Dubai migration and recruitment compliance.',
      '',
      `Applicant Name: ${input.displayName}`,
      `Current City: ${input.currentCity}`,
      `Target Dubai Sector: ${sectorLabel}`,
      `Experience Level: ${input.experienceLevel}`,
      `Passport Status: ${input.passportStatus}`,
      `Education Entries Recorded: ${input.educationCount}`,
      `Work Experience Entries Recorded: ${input.experienceCount}`,
      `Skills & Certificates Recorded: ${input.skills.length > 0 ? input.skills.join(', ') : 'None recorded yet'}`,
    ].join('\n');

    const response = await ai.models.generateContent({
      model: DEFAULT_GEMINI_MODEL,
      contents: prompt,
      config: {
        systemInstruction:
          'You are the JOBBRIDGE AI Career Readiness Analyst. Provide truthful, structured career readiness intelligence for adult Ethiopian professionals pursuing verified Dubai employment. Never fabricate employers, vacancies, or qualifications.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            readinessSummary: {
              type: Type.STRING,
              description: 'A 2-3 sentence factual assessment of the applicant profile readiness.',
            },
            verifiedStrengths: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Up to 4 strengths grounded strictly in recorded applicant inputs.',
            },
            qualificationGaps: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Up to 4 factual gaps or missing profile records to address.',
            },
            dubaiMobilityChecklist: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Up to 4 practical Ethiopia-to-Dubai readiness actions.',
            },
          },
          required: [
            'readinessSummary',
            'verifiedStrengths',
            'qualificationGaps',
            'dubaiMobilityChecklist',
          ],
        },
      },
    });

    const rawText = (response.text ?? '{}').trim();
    const parsed = JSON.parse(rawText) as Omit<ApplicantIntelligenceBrief, 'generatedAt'>;

    return {
      generatedAt: new Date().toISOString(),
      readinessSummary: parsed.readinessSummary,
      verifiedStrengths: parsed.verifiedStrengths ?? [],
      qualificationGaps: parsed.qualificationGaps ?? [],
      dubaiMobilityChecklist: parsed.dubaiMobilityChecklist ?? [],
    };
  }
}

export const agentOrchestrator = new AgentOrchestrator();
