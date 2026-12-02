import { useCallback, useState } from 'react';
import { codeService, type ServiceRequest, type ServiceResult } from '../services/codeService';

export type Status = 'idle' | 'loading' | 'done' | 'error';

export function useServiceAction() {
  const [status, setStatus] = useState<Status>('idle');
  const [result, setResult] = useState<ServiceResult | null>(null);
  const run = useCallback(async (req: ServiceRequest) => {
    setStatus('loading');
    try {
      setResult(await codeService.run(req));
      setStatus('done');
    } catch {
      setStatus('error');
    }
  }, []);
  const reset = useCallback(() => { setResult(null); setStatus('idle'); }, []);
  return { status, result, run, reset };
}
