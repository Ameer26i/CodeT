import type { RunOutcome } from './runJs';

const INPUT_BUFFER_SIZE = 64 * 1024;
const INPUT_HEADER_SIZE = 8;

interface PythonWorkerMessage {
  type: 'output' | 'input' | 'done' | 'error';
  text?: string;
  prompt?: string;
  error?: string;
}

interface PythonInteractiveOptions {
  onOutput: (text: string) => void;
  onInput: (prompt: string) => Promise<string | null>;
}

export function runPythonInteractive(
  code: string,
  { onOutput, onInput }: PythonInteractiveOptions,
): { done: Promise<RunOutcome>; stop: () => void } {
  const buffer = new SharedArrayBuffer(INPUT_HEADER_SIZE + INPUT_BUFFER_SIZE);
  const control = new Int32Array(buffer, 0, 2);
  const input = new Uint8Array(buffer, INPUT_HEADER_SIZE);
  const worker = new Worker(new URL('./pythonWorker.ts', import.meta.url), {
    type: 'module',
  });
  const encoder = new TextEncoder();

  let resolveDone: (outcome: RunOutcome) => void = () => {};
  let settled = false;
  const done = new Promise<RunOutcome>((resolve) => {
    resolveDone = resolve;
  });

  const finish = (outcome: RunOutcome) => {
    if (settled) return;
    settled = true;
    worker.terminate();
    resolveDone(outcome);
  };

  worker.onmessage = ({ data }: MessageEvent<PythonWorkerMessage>) => {
    if (data.type === 'output') {
      onOutput(data.text ?? '');
      return;
    }
    if (data.type === 'input') {
      void onInput(data.prompt ?? '').then((answer) => {
        if (answer === null) {
          finish({ output: '' });
          return;
        }
        const encoded = encoder.encode(answer);
        if (encoded.length > input.length) {
          finish({ output: '', error: 'Input exceeds the 10,000-character limit.' });
          return;
        }
        input.fill(0);
        input.set(encoded);
        Atomics.store(control, 1, encoded.length);
        Atomics.store(control, 0, 1);
        Atomics.notify(control, 0);
      }).catch((error: unknown) => {
        finish({
          output: '',
          error: error instanceof Error ? error.message : String(error),
        });
      });
      return;
    }
    finish({ output: '', error: data.type === 'error' ? data.error : undefined });
  };

  worker.onerror = (event) => {
    finish({ output: '', error: event.message || 'Python worker failed.' });
  };
  worker.postMessage({ type: 'run', code, inputBuffer: buffer });

  return {
    done,
    stop: () => finish({ output: '' }),
  };
}
