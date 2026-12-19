import assert from 'node:assert/strict';
import { test } from 'node:test';
import { prepareJava, runCode } from './runCode.mjs';

const judgeLanguages = [
    'Kotlin (JVM)',
    'Assembly (NASM 2.15.05)',
    'SQLite (3.41.2)',
    'MATLAB (R2023b)',
    'Objective-C (Clang 7.0.1)',
    'Perl (5.36.0)',
    'Bash (5.2.0)',
    'Haskell (GHC 9.0.1)',
    'R (4.2.1)',
    'Lua (5.4.4)',
    'Ruby (3.2.2)',
    'Dart (2.19.6)',
    'Scala (3.2.2)',
    'Elixir (1.14.2)',
].map((name, index) => ({ id: index + 1, name }));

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
            return new Response(JSON.stringify(judgeLanguages));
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

test('routes each added language to its Judge0 runtime', async () => {
    const originalFetch = globalThis.fetch;
    const originalSetTimeout = globalThis.setTimeout;
    const submittedIds = [];
    let tokenIndex = 0;

    globalThis.setTimeout = (callback) => {
        queueMicrotask(callback);
        return 0;
    };
    globalThis.fetch = async (input, init = {}) => {
        const url = new URL(input);
        if (url.pathname === '/submissions' && init.method === 'POST') {
            submittedIds.push(JSON.parse(init.body).language_id);
            return new Response(JSON.stringify({ token: `token-${tokenIndex++}` }));
        }
        if (url.pathname.startsWith('/submissions/token-')) {
            return new Response(JSON.stringify({
                status: { id: 3, description: 'Accepted' },
                stdout: '',
            }));
        }
        throw new Error(`Unexpected Judge0 request: ${url.pathname}`);
    };

    const addedLanguages = [
        'assembly', 'sql', 'matlab', 'objectivec', 'perl', 'bash', 'haskell',
        'r', 'lua', 'ruby', 'dart', 'scala', 'elixir',
    ];
    const idByName = new Map(judgeLanguages.map(({ id, name }) => [name, id]));
    const expectedNames = [
        'Assembly (NASM 2.15.05)', 'SQLite (3.41.2)', 'MATLAB (R2023b)',
        'Objective-C (Clang 7.0.1)', 'Perl (5.36.0)', 'Bash (5.2.0)',
        'Haskell (GHC 9.0.1)', 'R (4.2.1)', 'Lua (5.4.4)', 'Ruby (3.2.2)',
        'Dart (2.19.6)', 'Scala (3.2.2)',
        'Elixir (1.14.2)',
    ];

    try {
        for (const lang of addedLanguages) {
            const result = await runCode({ code: 'sample', lang });
            assert.equal(result.status, 200, lang);
        }
        assert.deepEqual(
            submittedIds,
            expectedNames.map((name) => idByName.get(name)),
        );
    } finally {
        globalThis.fetch = originalFetch;
        globalThis.setTimeout = originalSetTimeout;
    }
});

test('hides Scala JVM startup warnings but retains other diagnostics', async () => {
    const originalFetch = globalThis.fetch;
    const originalSetTimeout = globalThis.setTimeout;

    globalThis.setTimeout = (callback) => {
        queueMicrotask(callback);
        return 0;
    };
    globalThis.fetch = async (input, init = {}) => {
        const url = new URL(input);
        if (url.pathname === '/languages') {
            return new Response(JSON.stringify(judgeLanguages));
        }
        if (url.pathname === '/submissions' && init.method === 'POST') {
            return new Response(JSON.stringify({ token: 'scala-token' }));
        }
        if (url.pathname === '/submissions/scala-token') {
            return new Response(JSON.stringify({
                status: { id: 3, description: 'Accepted' },
                stdout: Buffer.from('Hello World!\n').toString('base64'),
                stderr: Buffer.from([
                    'WARNING: A terminally deprecated method in sun.misc.Unsafe has been called',
                    'WARNING: sun.misc.Unsafe::objectFieldOffset has been called by scala.runtime.LazyVals$',
                    'WARNING: Please consider reporting this to the maintainers of class scala.runtime.LazyVals$',
                    'WARNING: sun.misc.Unsafe::objectFieldOffset will be removed in a future release',
                    '',
                    'WARNING: A terminally deprecated method in sun.misc.Unsafe has been called',
                    'WARNING: sun.misc.Unsafe::objectFieldOffset has been called by dotty.tools.dotc.util.Stats$',
                    'WARNING: Please consider reporting this to the maintainers of class dotty.tools.dotc.util.Stats$',
                    'WARNING: sun.misc.Unsafe::objectFieldOffset will be removed in a future release',
                ].join('\n')).toString('base64'),
            }));
        }
        throw new Error(`Unexpected Judge0 request: ${url.pathname}`);
    };

    try {
        const result = await runCode({ code: 'object Main {}', lang: 'scala' });
        assert.equal(result.status, 200);
        assert.equal(result.body.output, 'Hello World!\n');
        assert.equal(result.body.error, undefined);
    } finally {
        globalThis.fetch = originalFetch;
        globalThis.setTimeout = originalSetTimeout;
    }
});

test('hides Haskell GHC progress lines but retains real diagnostics', async () => {
    const originalFetch = globalThis.fetch;
    const originalSetTimeout = globalThis.setTimeout;

    globalThis.setTimeout = (callback) => {
        queueMicrotask(callback);
        return 0;
    };
    globalThis.fetch = async (input, init = {}) => {
        const url = new URL(input);
        if (url.pathname === '/languages') {
            return new Response(JSON.stringify(judgeLanguages));
        }
        if (url.pathname === '/submissions' && init.method === 'POST') {
            return new Response(JSON.stringify({ token: 'haskell-token' }));
        }
        if (url.pathname === '/submissions/haskell-token') {
            return new Response(JSON.stringify({
                status: { id: 3, description: 'Accepted' },
                stdout: Buffer.from('120\n').toString('base64'),
                compile_output: Buffer.from([
                    '[1 of 1] Compiling Main             ( main.hs, main.o )',
                    'Linking main ...',
                ].join('\n')).toString('base64'),
            }));
        }
        throw new Error(`Unexpected Judge0 request: ${url.pathname}`);
    };

    try {
        const result = await runCode({ code: 'main = print 120', lang: 'haskell' });
        assert.equal(result.status, 200);
        assert.equal(result.body.output, '120\n');
        assert.equal(result.body.error, undefined);
    } finally {
        globalThis.fetch = originalFetch;
        globalThis.setTimeout = originalSetTimeout;
    }
});

test('hides Dart compiler information but retains other diagnostics', async () => {
    const originalFetch = globalThis.fetch;
    const originalSetTimeout = globalThis.setTimeout;

    globalThis.setTimeout = (callback) => {
        queueMicrotask(callback);
        return 0;
    };
    globalThis.fetch = async (input, init = {}) => {
        const url = new URL(input);
        if (url.pathname === '/submissions' && init.method === 'POST') {
            return new Response(JSON.stringify({ token: 'dart-token' }));
        }
        if (url.pathname === '/submissions/dart-token') {
            return new Response(JSON.stringify({
                status: { id: 3, description: 'Accepted' },
                stdout: Buffer.from('Hello Farabi!\n').toString('base64'),
                stderr: Buffer.from([
                    'Info: Compiling with sound null safety.',
                    'Generated: /box/main.exe',
                    'user warning: keep me',
                ].join('\n')).toString('base64'),
            }));
        }
        throw new Error(`Unexpected Judge0 request: ${url.pathname}`);
    };

    try {
        const result = await runCode({ code: 'void main() {}', lang: 'dart' });
        assert.equal(result.status, 200);
        assert.equal(result.body.output, 'Hello Farabi!\n');
        assert.equal(result.body.error, 'user warning: keep me');
    } finally {
        globalThis.fetch = originalFetch;
        globalThis.setTimeout = originalSetTimeout;
    }
});

test('wraps the class containing main with a Main entry class', () => {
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
            'class SimpleExample {',
            '    public static void main(String[] args) {',
            '        SimpleExample example = new SimpleExample();',
            '    }',
            '}',
            '',
            'public class Main {',
            '    public static void main(String[] args) throws Exception {',
            '        SimpleExample.main(args);',
            '    }',
            '}',
            '',
        ].join('\n'),
    );
});

test('leaves Java source unchanged when main is absent or class is already Main', () => {
    const noMain = 'public class Example {}';
    const mainClass = 'public class Main { public static void main(String[] args) {} }';

    assert.equal(prepareJava(noMain), noMain);
    assert.equal(prepareJava(mainClass), mainClass);
});

test('falls back to PISTON_URL when Judge0 lacks a runtime', async () => {
    const originalFetch = globalThis.fetch;
    const originalPistonUrl = process.env.PISTON_URL;
    const originalJudge0Url = process.env.JUDGE0_URL;
    process.env.JUDGE0_URL = 'http://judge0.local';
    process.env.PISTON_URL = 'http://localhost:2000';

    globalThis.fetch = async (input, init = {}) => {
        const url = new URL(input);
        if (url.origin === 'http://localhost:2000' && url.pathname === '/api/v2/runtimes') {
            return new Response(JSON.stringify([
                { language: 'elixir', version: '1.11.3', aliases: [] },
            ]));
        }
        if (url.origin === 'http://localhost:2000' && url.pathname === '/api/v2/execute' && init.method === 'POST') {
            const payload = JSON.parse(init.body);
            assert.equal(payload.language, 'elixir');
            assert.equal(payload.version, '1.11.3');
            return new Response(JSON.stringify({
                run: { stdout: 'Hello Farabi!\n', stderr: '', code: 0, signal: null },
            }));
        }
        if (url.origin === 'http://judge0.local' && url.pathname === '/languages') {
            return new Response(JSON.stringify(
                judgeLanguages.filter((l) => !l.name.startsWith('Elixir')),
            ));
        }
        throw new Error(`Unexpected request: ${url.href}`);
    };

    try {
        const result = await runCode({ code: 'IO.puts("Hello Farabi!")', lang: 'elixir' });
        assert.equal(result.status, 200);
        assert.equal(result.body.output, 'Hello Farabi!\n');
        assert.equal(result.body.error, undefined);
    } finally {
        globalThis.fetch = originalFetch;
        if (originalPistonUrl === undefined) delete process.env.PISTON_URL;
        else process.env.PISTON_URL = originalPistonUrl;
        if (originalJudge0Url === undefined) delete process.env.JUDGE0_URL;
        else process.env.JUDGE0_URL = originalJudge0Url;
    }
});

test('normalizes CRLF line endings before submitting code and stdin', async () => {
    const originalFetch = globalThis.fetch;
    const originalSetTimeout = globalThis.setTimeout;
    let submittedSource = '';
    let submittedStdin = '';

    globalThis.setTimeout = (callback) => {
        queueMicrotask(callback);
        return 0;
    };
    globalThis.fetch = async (input, init = {}) => {
        const url = new URL(input);
        if (url.pathname === '/languages') {
            return new Response(JSON.stringify(judgeLanguages));
        }
        if (url.pathname === '/submissions' && init.method === 'POST') {
            const body = JSON.parse(init.body);
            submittedSource = Buffer.from(body.source_code, 'base64').toString('utf8');
            submittedStdin = Buffer.from(body.stdin, 'base64').toString('utf8');
            return new Response(JSON.stringify({ token: 'bash-token' }));
        }
        if (url.pathname === '/submissions/bash-token') {
            return new Response(JSON.stringify({
                status: { id: 3, description: 'Accepted' },
                stdout: Buffer.from('Hello Farabi!\n').toString('base64'),
            }));
        }
        throw new Error(`Unexpected Judge0 request: ${url.pathname}`);
    };

    try {
        const result = await runCode({
            code: '#!/bin/bash\r\n\r\nname="Farabi"\r\necho "Hello $name!"\r\n',
            lang: 'bash',
            stdin: 'line1\r\nline2\r\n',
        });
        assert.equal(result.status, 200);
        assert.equal(submittedSource, '#!/bin/bash\n\nname="Farabi"\necho "Hello $name!"\n');
        assert.equal(submittedStdin, 'line1\nline2\n');
    } finally {
        globalThis.fetch = originalFetch;
        globalThis.setTimeout = originalSetTimeout;
    }
});

test('ignores nested classes declared before main', () => {
    const code = 'public class App { static class Node {} public static void main(String[] a) {} }';

    assert.equal(
        prepareJava(code),
        [
            'class App { static class Node {} public static void main(String[] a) {} }',
            '',
            'public class Main {',
            '    public static void main(String[] args) throws Exception {',
            '        App.main(args);',
            '    }',
            '}',
            '',
        ].join('\n'),
    );
});