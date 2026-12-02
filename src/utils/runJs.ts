import type { LangId } from '../data/languages';

export const canRunLocally = (lang: LangId): boolean => lang === 'javascript';

export interface RunOutcome {
  output: string;
  error?: string;
  timedOut?: boolean;
}

export function runJs(
  code: string,
  timeoutMs = 5000,
  signal?: AbortSignal,
): Promise<RunOutcome> {
  return new Promise((resolve, reject) => {
    let worker: Worker;
    try {
      worker = new Worker('/javascript-worker.js');
    } catch (error) {
      reject(error);
      return;
    }
    let timer = 0;
    let settled = false;
    const finish = (result: RunOutcome) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      worker.terminate();
      resolve(result);
    };
    const onAbort = () => finish({ output: '' });
    if (signal?.aborted) {
      onAbort();
      return;
    }
    timer = window.setTimeout(
      () => finish({ output: '', timedOut: true }),
      timeoutMs,
    );
    signal?.addEventListener('abort', onAbort, { once: true });

    worker.onmessage = (event: MessageEvent<RunOutcome>) => finish(event.data);
    worker.onerror = (event) => finish({ output: '', error: event.message });
    worker.postMessage(code);
  });
}
