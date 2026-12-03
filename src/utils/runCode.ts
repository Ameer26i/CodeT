import type { LangId } from '../data/languages';
import { canRunLocally, runJs, type RunOutcome } from './runJs';
import { canRunPython, runPython } from './runPython';
import { runPythonInteractive } from './runPythonInteractive';

export type RunIO = {
  onOutput: (text: string) => void;
  onInput: (
    prompt: string,
    opts?: { multiline?: boolean },
  ) => Promise<string | null>;
  onStop?: (stop: () => void) => void;
};

const NEEDS_INPUT =
  /\b(cin|scanf|gets|getline|fgets|getchar|Scanner|BufferedReader|readLine|readln|readline|read_line|stdin|STDIN|NewScanner|NewReader|read|getLine|get_line|input|scan)\b|Console\.Read\w*|fmt\.Scan\w*|os\.Stdin|Read-Host\b|IO\.gets\b/i;

async function runRemote(
  code: string,
  lang: string,
  io?: RunIO,
): Promise<RunOutcome> {
  let stdin = '';
  if (NEEDS_INPUT.test(code)) {
    if (io) {
      const answer = await io.onInput('stdin', { multiline: true });
      if (answer === null) return { output: '' };
      stdin = answer;
    } else {
      const answer = window.prompt(
        'Input (stdin)\nاكتب المدخلات. استخدم \\n للسطر الجديد',
        '',
      );
      if (answer === null) return { output: '' };
      stdin = answer.replace(/\\n/g, '\n');
    }
  }
  try {
    const res = await fetch('/api/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, lang, stdin }),
    });
    const data = (await res.json().catch(() => null)) as
      | (RunOutcome & { error?: string })
      | null;
    if (!res.ok || !data) {
      return { output: '', error: data?.error ?? `HTTP ${res.status}` };
    }
    return data;
  } catch (e) {
    return { output: '', error: e instanceof Error ? e.message : String(e) };
  }
}

export async function runAnyCode(
  code: string,
  lang: LangId,
  io?: RunIO,
): Promise<RunOutcome> {
  if (canRunPython(lang)) {
    if (
      io &&
      typeof SharedArrayBuffer !== 'undefined' &&
      crossOriginIsolated
    ) {
      const run = runPythonInteractive(code, {
        onOutput: io.onOutput,
        onInput: (prompt) => io.onInput(prompt),
      });
      io.onStop?.(run.stop);
      return run.done;
    }
    return runPython(code);
  }
  if (lang === 'typescript') {
    try {
      const { transform } = await import('sucrase');
      return runJs(transform(code, { transforms: ['typescript'] }).code);
    } catch (e) {
      return { output: '', error: e instanceof Error ? e.message : String(e) };
    }
  }
  if (canRunLocally(lang)) return runJs(code);
  return runRemote(code, lang, io);
}
