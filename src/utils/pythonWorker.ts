/// <reference lib="webworker" />

import { loadPyodide } from 'pyodide';

interface PythonRunMessage {
  type: 'run';
  code: string;
  inputBuffer: SharedArrayBuffer;
}

const scope = self as DedicatedWorkerGlobalScope;

const cleanTrace = (raw: string): string => {
  const index = raw.indexOf('File "<exec>"');
  return index >= 0
    ? `Traceback (most recent call last):\n  ${raw.slice(index)}`
    : raw;
};

scope.addEventListener('message', async (event: MessageEvent<PythonRunMessage>) => {
  if (event.data.type !== 'run') return;

  const { code, inputBuffer } = event.data;
  const control = new Int32Array(inputBuffer, 0, 2);
  const input = new Uint8Array(inputBuffer, 8);
  let namespace: ReturnType<Awaited<ReturnType<typeof loadPyodide>>['globals']['get']>;

  try {
    const pyodide = await loadPyodide({ indexURL: '/pyodide/' });
    pyodide.setStdout({
      batched: (text: string) => scope.postMessage({ type: 'output', text: `${text}\n` }),
    });
    pyodide.setStderr({
      batched: (text: string) => scope.postMessage({ type: 'output', text: `${text}\n` }),
    });
    pyodide.globals.set('__read_input', (prompt: string) => {
      scope.postMessage({ type: 'input', prompt });
      Atomics.wait(control, 0, 0);
      if (Atomics.load(control, 0) === 2) {
        throw new Error('Input cancelled.');
      }
      const length = Atomics.load(control, 1);
      const answer = new TextDecoder().decode(input.slice(0, length));
      Atomics.store(control, 0, 0);
      return answer;
    });
    pyodide.runPython(`
import builtins

def __interactive_input(prompt=''):
    answer = __read_input(str(prompt))
    return answer

builtins.input = __interactive_input
`);

    namespace = pyodide.globals.get('dict')();
    namespace.set('__name__', '__main__');
    await pyodide.runPythonAsync(code, { globals: namespace });
    scope.postMessage({ type: 'done' });
  } catch (error) {
    scope.postMessage({
      type: 'error',
      error: cleanTrace(error instanceof Error ? error.message : String(error)),
    });
  } finally {
    namespace?.destroy();
  }
});
