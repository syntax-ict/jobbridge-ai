import JSZip from 'jszip';
import mammoth from 'mammoth';
import path from 'node:path';
import { extractLinks, extractText, getDocumentProxy } from 'unpdf';
import {
  ALLOWED_CV_MIME_TYPES,
  MAX_CV_UPLOAD_BYTES,
  type SupportedCvMimeType,
} from '../../src/shared/constants.ts';

export class CvValidationError extends Error {
  statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = 'CvValidationError';
    this.statusCode = statusCode;
  }
}

export interface ExtractedCvDocument {
  fileName: string;
  mimeType: SupportedCvMimeType;
  fileSizeBytes: number;
  extractedText: string;
  extractedTextExcerpt: string;
  discoveredUrls: string[];
  isScannedPdf: boolean;
  pdfBase64ForMultimodal?: string;
}

const BLOCKED_EXTENSIONS = new Set([
  '.exe',
  '.dll',
  '.bat',
  '.cmd',
  '.sh',
  '.ps1',
  '.vbs',
  '.js',
  '.mjs',
  '.cjs',
  '.msi',
  '.scr',
  '.com',
  '.bin',
  '.jar',
  '.app',
  '.dmg',
  '.pkg',
  '.deb',
  '.rpm',
  '.docm',
  '.xlsm',
  '.pptm',
  '.html',
  '.htm',
  '.svg',
  '.zip',
  '.rar',
  '.7z',
]);

function hasDangerousExecutableSignature(buffer: Buffer): boolean {
  if (buffer.length < 4) return false;

  // Windows PE / DOS MZ executable
  if (buffer[0] === 0x4d && buffer[1] === 0x5a) return true;
  // Linux ELF executable
  if (buffer[0] === 0x7f && buffer[1] === 0x45 && buffer[2] === 0x4c && buffer[3] === 0x46) {
    return true;
  }
  // Mach-O executables / Java class
  const b0 = buffer[0];
  const b1 = buffer[1];
  const b2 = buffer[2];
  const b3 = buffer[3];
  if (
    (b0 === 0xfe && b1 === 0xed && b2 === 0xfa && (b3 === 0xce || b3 === 0xcf)) ||
    ((b0 === 0xce || b0 === 0xcf) && b1 === 0xfa && b2 === 0xed && b3 === 0xfe) ||
    (b0 === 0xca && b1 === 0xfe && b2 === 0xba && b3 === 0xbe)
  ) {
    return true;
  }

  // Shebang script or HTML/SVG/Script smuggling
  const headText = buffer.subarray(0, Math.min(256, buffer.length)).toString('utf8').trimStart();
  const lowerHead = headText.toLowerCase();
  if (
    headText.startsWith('#!') ||
    lowerHead.startsWith('<!doctype html') ||
    lowerHead.startsWith('<html') ||
    lowerHead.startsWith('<script') ||
    lowerHead.startsWith('<svg')
  ) {
    return true;
  }

  return false;
}

function sanitizeFileName(rawName: string): string {
  const base = path.basename(rawName || 'cv_document').replace(/[\x00-\x1f<>:"/\\|?*]+/g, '_');
  const trimmed = base.trim();
  if (trimmed.length < 3) {
    throw new CvValidationError('Invalid CV filename.');
  }
  return trimmed.slice(0, 180);
}

function extractUrlsFromText(text: string): string[] {
  const matches = text.match(/https?:\/\/[^\s<>)"'\]}]+/gi) ?? [];
  const unique = new Set<string>();
  for (const m of matches) {
    const cleaned = m.replace(/[.,;:!?]+$/, '');
    if (/^https?:\/\/.+/i.test(cleaned) && cleaned.length <= 300) {
      unique.add(cleaned);
    }
  }
  return Array.from(unique).slice(0, 20);
}

function stripXmlTags(xml: string): string {
  return xml
    .replace(/<w:br[^>]*\/>/gi, '\n')
    .replace(/<\/w:p>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

async function extractPdfContent(buffer: Buffer, fileName: string): Promise<ExtractedCvDocument> {
  // Verify %PDF- magic header within first 16 bytes
  const headerSlice = buffer.subarray(0, Math.min(32, buffer.length)).toString('latin1');
  if (!headerSlice.trimStart().startsWith('%PDF-')) {
    throw new CvValidationError(
      'File content does not match a valid PDF header (%PDF-). Spoofed or corrupted file rejected.'
    );
  }

  // Verify basic PDF structural markers
  const tailSlice = buffer
    .subarray(Math.max(0, buffer.length - 4096), buffer.length)
    .toString('latin1');
  const fullSample = buffer.subarray(0, Math.min(buffer.length, 65536)).toString('latin1');
  if (
    !fullSample.includes('obj') &&
    !tailSlice.includes('%%EOF') &&
    !tailSlice.includes('startxref')
  ) {
    throw new CvValidationError('Uploaded PDF lacks valid PDF object/trailer structure.');
  }

  let extractedText = '';
  let discoveredUrls: string[] = [];

  try {
    const pdfProxy = await getDocumentProxy(new Uint8Array(buffer));
    const textResult = await extractText(pdfProxy, { mergePages: true });
    extractedText = (textResult.text || '').replace(/\u0000/g, '').trim();

    try {
      const linksResult = await extractLinks(pdfProxy);
      const flatLinks = linksResult.links.flat().filter((u) => /^https?:\/\//i.test(u));
      discoveredUrls = Array.from(new Set([...flatLinks, ...extractUrlsFromText(extractedText)])).slice(
        0,
        20
      );
    } catch {
      discoveredUrls = extractUrlsFromText(extractedText);
    }
  } catch {
    throw new CvValidationError(
      'Unable to parse PDF document. Ensure the PDF is unencrypted and not corrupted.'
    );
  }

  const isScannedPdf = extractedText.length < 60;
  const excerptSource =
    extractedText.length > 0
      ? extractedText
      : '[Image-based / scanned PDF processed temporarily in memory via multimodal document inspection]';

  return {
    fileName,
    mimeType: 'application/pdf',
    fileSizeBytes: buffer.length,
    extractedText,
    extractedTextExcerpt: excerptSource.slice(0, 3800),
    discoveredUrls,
    isScannedPdf,
    ...(isScannedPdf ? { pdfBase64ForMultimodal: buffer.toString('base64') } : {}),
  };
}

async function extractDocxContent(buffer: Buffer, fileName: string): Promise<ExtractedCvDocument> {
  // Verify ZIP local file header magic bytes (PK\x03\x04)
  if (
    buffer.length < 30 ||
    buffer[0] !== 0x50 ||
    buffer[1] !== 0x4b ||
    buffer[2] !== 0x03 ||
    buffer[3] !== 0x04
  ) {
    throw new CvValidationError(
      'File content does not match a valid DOCX archive. Legacy .doc or spoofed files are rejected.'
    );
  }

  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(buffer);
  } catch {
    throw new CvValidationError('Corrupted or invalid DOCX archive.');
  }

  const entryNames = Object.keys(zip.files);
  if (entryNames.length === 0 || entryNames.length > 500) {
    throw new CvValidationError('DOCX archive structure is invalid or exceeds safe entry limits.');
  }

  for (const entryName of entryNames) {
    const lower = entryName.toLowerCase();
    if (
      lower.includes('vbaproject.bin') ||
      lower.endsWith('.exe') ||
      lower.endsWith('.dll') ||
      lower.endsWith('.bat') ||
      lower.endsWith('.cmd') ||
      lower.endsWith('.ps1') ||
      lower.endsWith('.vbs') ||
      lower.endsWith('.js') ||
      lower.endsWith('.msi') ||
      lower.endsWith('.scr') ||
      lower.endsWith('.com') ||
      lower.endsWith('.sh')
    ) {
      throw new CvValidationError(
        'Rejected DOCX file containing embedded macros, scripts, or executable payloads.'
      );
    }
  }

  if (!zip.files['[Content_Types].xml'] || !zip.files['word/document.xml']) {
    throw new CvValidationError(
      'Uploaded file is a ZIP archive but not a valid Word (.docx) document.'
    );
  }

  // Extract body text with mammoth
  let bodyText = '';
  try {
    const result = await mammoth.extractRawText({ buffer });
    bodyText = (result.value || '').replace(/\u0000/g, '').trim();
  } catch {
    throw new CvValidationError('Failed to extract text content from the DOCX document.');
  }

  // Extract header & footer text (candidates frequently place name/contact here)
  const headerFooterParts: string[] = [];
  for (const entryName of entryNames) {
    if (/^word\/(header|footer)\d*\.xml$/i.test(entryName)) {
      const xml = await zip.files[entryName].async('text');
      const stripped = stripXmlTags(xml);
      if (stripped) headerFooterParts.push(stripped);
    }
  }

  // Extract hyperlink URLs from word/_rels/document.xml.rels
  const relUrls: string[] = [];
  if (zip.files['word/_rels/document.xml.rels']) {
    const relsXml = await zip.files['word/_rels/document.xml.rels'].async('text');
    const targetMatches = relsXml.matchAll(/Target="(https?:\/\/[^"]+)"/gi);
    for (const match of targetMatches) {
      if (match[1] && match[1].length <= 300) {
        relUrls.push(match[1]);
      }
    }
  }

  const combinedText = [headerFooterParts.join('\n'), bodyText]
    .filter((s) => s.trim().length > 0)
    .join('\n\n')
    .trim();

  if (combinedText.length < 20) {
    throw new CvValidationError(
      'The DOCX document appears empty or contains no readable CV text.'
    );
  }

  const discoveredUrls = Array.from(
    new Set([...relUrls, ...extractUrlsFromText(combinedText)])
  ).slice(0, 20);

  return {
    fileName,
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    fileSizeBytes: buffer.length,
    extractedText: combinedText,
    extractedTextExcerpt: combinedText.slice(0, 3800),
    discoveredUrls,
    isScannedPdf: false,
  };
}

export async function validateAndExtractCvDocument(params: {
  buffer: Buffer;
  rawFileName: string;
  declaredMimeType: string;
}): Promise<ExtractedCvDocument> {
  const { buffer, rawFileName, declaredMimeType } = params;

  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new CvValidationError('Uploaded CV file is empty.');
  }

  if (buffer.length > MAX_CV_UPLOAD_BYTES) {
    throw new CvValidationError(
      `CV file exceeds the ${Math.round(MAX_CV_UPLOAD_BYTES / (1024 * 1024))} MB size limit.`,
      413
    );
  }

  const fileName = sanitizeFileName(rawFileName);
  const ext = path.extname(fileName).toLowerCase();

  if (BLOCKED_EXTENSIONS.has(ext)) {
    throw new CvValidationError(
      `Blocked file type (${ext}). Executables, scripts, archives, and macro-enabled files are strictly rejected.`
    );
  }

  if (ext !== '.pdf' && ext !== '.docx') {
    throw new CvValidationError('Only .pdf and .docx CV files are supported.');
  }

  const normalizedMime = (declaredMimeType || '').split(';')[0].trim().toLowerCase();
  if (
    normalizedMime &&
    normalizedMime !== 'application/octet-stream' &&
    !ALLOWED_CV_MIME_TYPES.includes(normalizedMime as SupportedCvMimeType)
  ) {
    throw new CvValidationError(`Unsupported MIME type: ${normalizedMime}. Upload a PDF or DOCX.`);
  }

  if (ext === '.pdf' && normalizedMime && normalizedMime !== 'application/pdf' && normalizedMime !== 'application/octet-stream') {
    throw new CvValidationError('File extension .pdf does not match the declared MIME type.');
  }

  if (
    ext === '.docx' &&
    normalizedMime &&
    normalizedMime !== 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' &&
    normalizedMime !== 'application/octet-stream'
  ) {
    throw new CvValidationError('File extension .docx does not match the declared MIME type.');
  }

  if (hasDangerousExecutableSignature(buffer)) {
    throw new CvValidationError(
      'Security check rejected file: executable, script, or active HTML/SVG signature detected.'
    );
  }

  if (ext === '.pdf') {
    return extractPdfContent(buffer, fileName);
  }

  return extractDocxContent(buffer, fileName);
}
