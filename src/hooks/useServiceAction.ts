import { useCallback, useRef, useState } from 'react';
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
  const ticket = useRef(0);
  const run = useCallback(async (req: ServiceRequest) => {
    const mine = ++ticket.current;
    setStatus('loading');
    setError(null);
    try {
      const out = await codeService.run(req);
      if (mine !== ticket.current) return; // طلب أحدث أخذ مكانه
      setResult(out);
      setStatus('done');
    } catch (reason) {
      if (mine !== ticket.current) return;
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
    ticket.current++;
    setResult(null);
    setError(null);
    setStatus('idle');
  }, []);
  return { status, result, error, run, reset };
}