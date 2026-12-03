import type { RunOutcome } from './runJs';

export const canRunPython = (lang: string): boolean => lang === 'python';

type Py = Awaited<ReturnType<typeof import('pyodide').loadPyodide>>;
let pyReady: Promise<Py> | null = null;

function loadPy(): Promise<Py> {
    pyReady ??= import('pyodide')
        .then(({ loadPyodide }) => loadPyodide({ indexURL: '/pyodide/' }))
        .catch((e) => {
            pyReady = null; // لا نحفظ الفشل، حتى تنجح المحاولة الجاية
            throw e;
        });
    return pyReady;
}

// نخلي أسطر الكود حقك فقط ونشيل أسطر Pyodide الداخلية
function cleanTrace(raw: string): string {
    const i = raw.indexOf('File "<exec>"');
    return i >= 0
        ? 'Traceback (most recent call last):\n  ' + raw.slice(i)
        : raw;
}

export async function runPython(code: string): Promise<RunOutcome> {
    let output = '';
    try {
        const py = await loadPy();
        py.setStdout({ batched: (s: string) => (output += s + '\n') });
        py.setStderr({ batched: (s: string) => (output += s + '\n') });
        // input() يطلع نافذة المتصفح ويعرض نص السؤال نفسه
        py.globals.set('__js_prompt', (msg: string) => window.prompt(msg));
        py.runPython(`
import builtins

def __input(prompt=''):
    answer = __js_prompt(str(prompt))
    if answer is None:
        raise EOFError('input cancelled')
    print(f'{prompt}{answer}')
    return answer

builtins.input = __input
`);
        // namespace جديد لكل تشغيل، حتى ما تبقى متغيرات التشغيل السابق
        const ns = py.globals.get('dict')();
        ns.set('__name__', '__main__');
        try {
            await py.runPythonAsync(code, { globals: ns });
        } finally {
            ns.destroy();
        }
        return { output: output.trimEnd() };
    } catch (e) {
        return {
            output: output.trimEnd(),
            error: cleanTrace(e instanceof Error ? e.message : String(e)),
        };
    }
}