import type { LangId } from '../data/languages';

export const canRunLocally = (lang: LangId): boolean => lang === 'javascript';

export interface RunOutcome {
  output: string;
  error?: string;
  timedOut?: boolean;
}

const WORKER_SRC = `
const format = (value) => {
  if (typeof value === 'string') return value;
  try { return JSON.stringify(value, null, 2) ?? String(value); }
  catch { return String(value); }
};
const lines = [];
const push = (...args) => lines.push(args.map(format).join(' '));
console.log = push;
console.info = push;
console.warn = push;
console.error = push;
self.onmessage = async (event) => {
  const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
  try {
    await new AsyncFunction(event.data)();
    self.postMessage({ output: lines.join('\\n') });
  } catch (error) {
    self.postMessage({
      output: lines.join('\\n'),
      error: String((error && error.stack) || error),
    });
  }
};`;

export function runJs(
  code: string,
  timeoutMs = 5000,
  signal?: AbortSignal,
): Promise<RunOutcome> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(
      new Blob([WORKER_SRC], { type: 'text/javascript' }),
    );
    let worker: Worker;
    try {
      worker = new Worker(url);
    } catch (error) {
      URL.revokeObjectURL(url);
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
      URL.revokeObjectURL(url);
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
