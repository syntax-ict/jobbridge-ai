import type {
  CareerMatchEvaluation,
  DeterministicScoreBreakdown,
  RankedCareerMatchesResult,
} from '../../src/shared/types.ts';
import type {
  CareerMatchingRankRequestInput,
  CareerMatchingSingleRequestInput,
  deterministicScoreRequestSchema,
} from '../schemas/match.schema.ts';
import {
  computeDeterministicJobScore,
  evaluateCandidateAgainstVacancy,
  rankVerifiedDubaiJobs,
} from '../services/matchingService.ts';
import type { z } from 'zod';

type QuickScoreInput = z.infer<typeof deterministicScoreRequestSchema>;

export class MatchingAgent {
  computeQuickScore(input: QuickScoreInput): DeterministicScoreBreakdown {
    return computeDeterministicJobScore(input);
  }

  evaluateCareerMatch(input: CareerMatchingSingleRequestInput): CareerMatchEvaluation {
    return evaluateCandidateAgainstVacancy(input);
  }

  rankCareerMatches(input: CareerMatchingRankRequestInput): RankedCareerMatchesResult {
    return rankVerifiedDubaiJobs(input);
  }
}

export const matchingAgent = new MatchingAgent();
