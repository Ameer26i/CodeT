import type { Lang } from '../i18n';
import type { LangId } from '../data/languages';

export type ServiceRequest =
  | { action: 'translate'; code: string; from: LangId; to: LangId }
  | { action: 'explain'; code: string; from: LangId; explainLang: Lang }
  | { action: 'fix'; code: string; from: LangId }
  | { action: 'run'; code: string; from: LangId }
  | { action: 'generate'; prompt: string; to: LangId }
  | {
    action: 'ask';
    code: string;
    from: LangId;
    explainLang: Lang;
    question: string;
  };
export interface ServiceResult { code: string; notes: string[]; warnings: string[] }
export interface CodeService { run(req: ServiceRequest): Promise<ServiceResult> }

export type CodeServiceErrorCode =
  | 'AI_NOT_CONFIGURED'
  | 'AI_AUTH_FAILED'
  | 'AI_RATE_LIMITED'
  | 'AI_UNAVAILABLE'
  | 'AI_INVALID_RESPONSE'
  | 'AI_REQUEST_FAILED';

export class CodeServiceError extends Error {
  constructor(readonly code: CodeServiceErrorCode) {
    super(code);
    this.name = 'CodeServiceError';
  }
}

const SERVICE_ERROR_CODES = new Set<CodeServiceErrorCode>([
  'AI_NOT_CONFIGURED',
  'AI_AUTH_FAILED',
  'AI_RATE_LIMITED',
  'AI_UNAVAILABLE',
  'AI_INVALID_RESPONSE',
  'AI_REQUEST_FAILED',
]);

export const codeService: CodeService = {
  async run(request) {
    let response: Response;
    try {
      response = await fetch('/api/ai', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(request),
        signal: AbortSignal.timeout(70_000),
      });
    } catch {
      throw new CodeServiceError('AI_REQUEST_FAILED');
    }

    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      throw new CodeServiceError('AI_REQUEST_FAILED');
    }

    if (!response.ok) {
      const code =
        typeof payload === 'object' &&
          payload !== null &&
          'error' in payload &&
          typeof payload.error === 'string' &&
          SERVICE_ERROR_CODES.has(payload.error as CodeServiceErrorCode)
          ? (payload.error as CodeServiceErrorCode)
          : 'AI_REQUEST_FAILED';
      throw new CodeServiceError(code);
    }

    if (
      typeof payload !== 'object' ||
      payload === null ||
      !('code' in payload) ||
      typeof payload.code !== 'string' ||
      !('notes' in payload) ||
      !Array.isArray(payload.notes) ||
      !payload.notes.every((item) => typeof item === 'string') ||
      !('warnings' in payload) ||
      !Array.isArray(payload.warnings) ||
      !payload.warnings.every((item) => typeof item === 'string')
    ) {
      throw new CodeServiceError('AI_INVALID_RESPONSE');
    }

    return {
      code: payload.code,
      notes: payload.notes,
      warnings: payload.warnings,
    };
  },
};
