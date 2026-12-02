import { useCallback, useState } from 'react';
import { codeService, CodeServiceError, type ServiceRequest, type ServiceResult } from '../services/codeService';
import { useI18n } from '../i18n';

export type Status = 'idle' | 'loading' | 'done' | 'error';

const ERROR_KEYS = {
  AI_NOT_CONFIGURED: 'ai.notConfigured',
  AI_AUTH_FAILED: 'ai.authFailed',
  AI_RATE_LIMITED: 'ai.rateLimited',
  AI_UNAVAILABLE: 'ai.unavailable',
  AI_INVALID_RESPONSE: 'ai.invalidResponse',
  AI_REQUEST_FAILED: 'err.service',
} as const;

export function useServiceAction() {
  const { t } = useI18n();
  const [status, setStatus] = useState<Status>('idle');
  const [result, setResult] = useState<ServiceResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const run = useCallback(async (req: ServiceRequest) => {
    setStatus('loading');
    setError(null);
    try {
      setResult(await codeService.run(req));
      setStatus('done');
    } catch (reason) {
      setResult(null);
      setError(
        reason instanceof CodeServiceError
          ? t(ERROR_KEYS[reason.code])
          : t('err.service'),
      );
      setStatus('error');
    }
  }, [t]);
  const reset = useCallback(() => {
    setResult(null);
    setError(null);
    setStatus('idle');
  }, []);
  return { status, result, error, run, reset };
}
