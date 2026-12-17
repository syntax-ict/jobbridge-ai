import type { TailoredApplicationPackage } from '../../src/shared/types.ts';
import type {
  TailoredCvGenerateRequestInput,
  TailoredDocumentExportRequestInput,
} from '../schemas/application.schema.ts';
import {
  buildExportFileName,
  generateTailoredCvAndCoverLetter,
  generateTailoredDocxBuffer,
  generateTailoredPdfBuffer,
} from '../services/documentService.ts';

export class CvAgent {
  async generateTailoredApplicationPackage(
    input: TailoredCvGenerateRequestInput,
    options?: { callerUid?: string }
  ): Promise<TailoredApplicationPackage> {
    return generateTailoredCvAndCoverLetter(input, options);
  }

  async exportTailoredDocument(input: TailoredDocumentExportRequestInput): Promise<{
    fileName: string;
    mimeType: string;
    buffer: Buffer;
  }> {
    const fileName = buildExportFileName(input);
    const buffer =
      input.format === 'docx'
        ? await generateTailoredDocxBuffer(input)
        : await generateTailoredPdfBuffer(input);
    const mimeType =
      input.format === 'docx'
        ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
        : 'application/pdf';

    return { fileName, mimeType, buffer };
  }
}

export const cvAgent = new CvAgent();
