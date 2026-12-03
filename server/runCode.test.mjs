import assert from 'node:assert/strict';
import { test } from 'node:test';
import { prepareJava, runCode } from './runCode.mjs';

test('allows extra polling time for Kotlin compiler startup', async () => {
    const originalFetch = globalThis.fetch;
    const originalSetTimeout = globalThis.setTimeout;
    let polls = 0;

    globalThis.setTimeout = (callback) => {
        queueMicrotask(callback);
        return 0;
    };
    globalThis.fetch = async (input, init = {}) => {
        const url = new URL(input);
        if (url.pathname === '/languages') {
            return new Response(JSON.stringify([{ id: 1, name: 'Kotlin (JVM)' }]));
        }
        if (url.pathname === '/submissions' && init.method === 'POST') {
            return new Response(JSON.stringify({ token: 'kotlin-token' }));
        }
        if (url.pathname === '/submissions/kotlin-token') {
            polls++;
            const complete = polls > 25;
            return new Response(JSON.stringify({
                status: complete
                    ? { id: 3, description: 'Accepted' }
                    : { id: 2, description: 'Processing' },
                stdout: complete ? Buffer.from('Hi, Ameer\n').toString('base64') : '',
                stderr: complete
                    ? Buffer.from([
                        'WARNING: A restricted method in java.lang.System has been called',
                        'WARNING: java.lang.System::load has been called by KotlinCompileDaemon',
                        'WARNING: Use --enable-native-access=ALL-UNNAMED to avoid a warning for callers in this module',
                        'WARNING: Restricted methods will be blocked in a future release unless native access is enabled',
                        'WARNING: A terminally deprecated method in sun.misc.Unsafe has been called',
                        'WARNING: sun.misc.Unsafe::objectFieldOffset has been called by ReflectionUtil',
                        'WARNING: Please consider reporting this to the maintainers of class ReflectionUtil',
                        'WARNING: sun.misc.Unsafe::objectFieldOffset will be removed in a future release',
                        'user warning: keep me',
                    ].join('\n')).toString('base64')
                    : '',
            }));
        }
        throw new Error(`Unexpected Judge0 request: ${url.pathname}`);
    };

    try {
        const result = await runCode({ code: 'fun main() {}', lang: 'kotlin' });
        assert.equal(result.status, 200);
        assert.equal(result.body.output, 'Hi, Ameer\n');
        assert.equal(result.body.error, 'user warning: keep me');
        assert.equal(polls, 26);
    } finally {
        globalThis.fetch = originalFetch;
        globalThis.setTimeout = originalSetTimeout;
    }
});

test('renames the class containing main to Main', () => {
    const code = [
        'public class SimpleExample {',
        '    public static void main(String[] args) {',
        '        SimpleExample example = new SimpleExample();',
        '    }',
        '}',
    ].join('\n');

    assert.equal(
        prepareJava(code),
        [
            'public class Main {',
            '    public static void main(String[] args) {',
            '        Main example = new Main();',
            '    }',
            '}',
        ].join('\n'),
    );
});

test('leaves Java source unchanged when main is absent or class is already Main', () => {
    const noMain = 'public class Example {}';
    const mainClass = 'public class Main { public static void main(String[] args) {} }';

    assert.equal(prepareJava(noMain), noMain);
    assert.equal(prepareJava(mainClass), mainClass);
});

test('ignores nested classes declared before main', () => {
    const code = 'public class App { static class Node {} public static void main(String[] a) {} }';
    assert.equal(prepareJava(code), code.replace(/\bApp\b/g, 'Main'));
});
