import { useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { AlertCircle, FileUp, Lock, Sparkles } from 'lucide-react';
import {
  ALLOWED_CV_EXTENSIONS,
  ALLOWED_CV_MIME_TYPES,
  MAX_CV_UPLOAD_BYTES,
  type SupportedCvMimeType,
} from '../../shared/constants.ts';

interface CvUploadDropzoneProps {
  analyzing: boolean;
  disabledReason?: string | null;
  onAnalyzeFile: (file: File) => Promise<void>;
}

export function CvUploadDropzone({
  analyzing,
  disabledReason,
  onAnalyzeFile,
}: CvUploadDropzoneProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  const validateAndSelect = (file: File | undefined | null) => {
    setValidationError(null);
    if (!file) return;

    const lowerName = file.name.toLowerCase();
    const hasValidExt = ALLOWED_CV_EXTENSIONS.some((ext) => lowerName.endsWith(ext));
    if (!hasValidExt) {
      setSelectedFile(null);
      setValidationError(
        `Unsupported file "${file.name}". Only .pdf and .docx CV documents are permitted; executables and other formats are rejected.`
      );
      return;
    }

    if (
      file.type &&
      file.type !== 'application/octet-stream' &&
      !ALLOWED_CV_MIME_TYPES.includes(file.type as SupportedCvMimeType)
    ) {
      setSelectedFile(null);
      setValidationError(
        `Invalid MIME type "${file.type}". Please upload a genuine PDF or DOCX document.`
      );
      return;
    }

    if (file.size === 0) {
      setSelectedFile(null);
      setValidationError('The selected file is empty (0 bytes).');
      return;
    }

    if (file.size > MAX_CV_UPLOAD_BYTES) {
      setSelectedFile(null);
      setValidationError(
        `File size (${(file.size / (1024 * 1024)).toFixed(2)} MB) exceeds the 5.0 MB maximum limit.`
      );
      return;
    }

    setSelectedFile(file);
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    validateAndSelect(e.target.files?.[0]);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    validateAndSelect(e.dataTransfer.files?.[0]);
  };

  const handleAnalyzeClick = async () => {
    if (!selectedFile || analyzing || disabledReason) return;
    setValidationError(null);
    try {
      await onAnalyzeFile(selectedFile);
    } catch (error) {
      setValidationError(error instanceof Error ? error.message : 'Unable to analyze CV file.');
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-slate-50 border border-slate-200 rounded-md p-3.5 flex items-start gap-2.5 text-xs text-slate-600">
        <Lock className="w-4 h-4 text-slate-700 shrink-0 mt-0.5" aria-hidden="true" />
        <span>
          <strong>Temporary Memory Processing Only:</strong> Original PDF/DOCX bytes are inspected
          and parsed temporarily in server memory, then immediately discarded. Raw CV files are
          never persisted to Firebase Storage.
        </span>
      </div>

      {disabledReason && (
        <div
          role="alert"
          className="bg-amber-50 border border-amber-200 rounded-md p-3.5 text-xs text-amber-950"
        >
          {disabledReason}
        </div>
      )}

      {validationError && (
        <div
          role="alert"
          className="bg-red-50 border border-red-200 rounded-md p-3.5 flex items-start gap-2.5 text-xs text-red-900"
        >
          <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{validationError}</span>
        </div>
      )}

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        className={`border-2 border-dashed rounded-lg p-6 text-center transition-colors ${
          dragging ? 'border-emerald-700 bg-emerald-50' : 'border-slate-300 bg-white'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          aria-label="Upload PDF or DOCX CV document"
          accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          onChange={handleFileChange}
          className="sr-only"
          id="cv-intelligence-upload-input"
        />

        <div className="flex flex-col items-center gap-2">
          <FileUp className="w-7 h-7 text-slate-400" aria-hidden="true" />
          <div className="text-sm font-medium text-slate-900">
            {selectedFile ? selectedFile.name : 'Select or drop your CV document (.pdf or .docx)'}
          </div>
          <p className="text-xs text-slate-500 tabular-nums">
            {selectedFile
              ? `${(selectedFile.size / 1024).toFixed(1)} KB · ${selectedFile.type || 'Validated document'}`
              : 'Maximum file size: 5 MB · Executables and unsupported files automatically rejected'}
          </p>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              disabled={analyzing}
              onClick={() => inputRef.current?.click()}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed rounded-md whitespace-nowrap cursor-pointer"
            >
              {selectedFile ? 'Choose Different File' : 'Browse PDF / DOCX'}
            </button>

            <button
              type="button"
              disabled={!selectedFile || analyzing || Boolean(disabledReason)}
              onClick={() => void handleAnalyzeClick()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-300 disabled:text-slate-600 disabled:cursor-not-allowed rounded-md whitespace-nowrap cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{analyzing ? 'Extracting & Verifying CV...' : 'Run CV Intelligence Agent'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
