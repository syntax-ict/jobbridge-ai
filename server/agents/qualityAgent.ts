import type { QaEvaluationReport } from '../../src/shared/types.ts';
import type { QaEvaluationRequestInput } from '../schemas/match.schema.ts';
import { evaluateJobbridgeQualityAssurance } from '../services/verificationService.ts';

export class QualityAgent {
  evaluateQualityAssurance(input: QaEvaluationRequestInput): QaEvaluationReport {
    return evaluateJobbridgeQualityAssurance(input);
  }
}

export const qualityAgent = new QualityAgent();
