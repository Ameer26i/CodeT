const fetchT = (url, options = {}, ms = 10_000) =>
    fetch(url, { ...options, signal: AbortSignal.timeout(ms) });
const judge0Bases = () =>
    (process.env.JUDGE0_URL || 'https://ce.judge0.com')
        .split(',')
        .map((u) => u.trim().replace(/\/$/, ''))
        .filter(Boolean);

function headers(base) {
    const h = { 'Content-Type': 'application/json' };
    const host = new URL(base).host;
    if (process.env.JUDGE0_RAPIDAPI_KEY && host.endsWith('rapidapi.com')) {
        h['X-RapidAPI-Key'] = process.env.JUDGE0_RAPIDAPI_KEY;
        h['X-RapidAPI-Host'] = host;
    } else if (process.env.JUDGE0_AUTH_TOKEN && host !== 'ce.judge0.com') {
        h['X-Auth-Token'] = process.env.JUDGE0_AUTH_TOKEN;
    }
    return h;
}

const NAMES = {
    assembly: /^Assembly \(/,
    sql: /^(?:SQLite|SQL) \(/i,
    matlab: /^(?:MATLAB|Octave) \(/i,
    objectivec: /^Objective-C \(/i,
    perl: /^Perl \(/,
    bash: /^Bash \(/i,
    haskell: /^Haskell \(/,
    r: /^R \(/,
    lua: /^Lua \(/,
    ruby: /^Ruby \(/,
    dart: /^Dart \(/,
    scala: /^Scala \(/,
    elixir: /^Elixir \(/,
    c: /^C \(GCC/,
    cpp: /^C\+\+ \(GCC/,
    java: /^Java \(/,
    csharp: /^C# \(/,
    cs: /^C# \(/,
    go: /^Go \(/,
    rust: /^Rust \(/,
    kotlin: /^Kotlin \(/,
    swift: /^Swift \(/,
    php: /^PHP \(/,
};

let languagesCache = null;
let languagesCacheBase = '';
const KNOWN_IDS = { cpp: 54, c: 50, java: 62, go: 60, rust: 73, php: 68 };
async function languages(base) {
    if (!languagesCache || languagesCacheBase !== base) {
        const r = await fetchT(`${base}/languages`, { headers: headers(base) });
        if (!r.ok) throw new Error(`Judge0 /languages: HTTP ${r.status}`);
        languagesCache = await r.json();
        languagesCacheBase = base;
    }
    return languagesCache;
}

const b64 = (s) => Buffer.from(s ?? '', 'utf8').toString('base64');
const unb64 = (s) => (s ? Buffer.from(s, 'base64').toString('utf8') : '');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const JVM_STARTUP_WARNINGS = [
    /^WARNING: A restricted method in java\.lang\.System has been called$/,
    /^WARNING: java\.lang\.System::load has been called by .+$/,
    /^WARNING: Use --enable-native-access=ALL-UNNAMED to avoid a warning for callers in this module$/,
    /^WARNING: Restricted methods will be blocked in a future release unless native access is enabled$/,
    /^WARNING: A terminally deprecated method in sun\.misc\.Unsafe has been called$/,
    /^WARNING: sun\.misc\.Unsafe::objectFieldOffset has been called by .+$/,
    /^WARNING: Please consider reporting this to the maintainers of class .+$/,
    /^WARNING: sun\.misc\.Unsafe::objectFieldOffset will be removed in a future release$/,
];

function stripJvmStartupWarnings(text) {
    return text
        .split(/\r?\n/)
        .filter((line) => !JVM_STARTUP_WARNINGS.some((pattern) => pattern.test(line)))
        .join('\n')
        .trim();
}

const DART_COMPILER_INFO = [
    /^Info: Compiling with sound null safety\.$/,
    /^Generated: \/.+$/,
];

const HASKELL_COMPILER_INFO = [
    /^\[\d+\s+of\s+\d+\]\s+Compiling\s+.+$/,
    /^Linking\s+.+\.\.\.$/,
];

function stripLines(text, patterns) {
    return text
        .split(/\r?\n/)
        .filter((line) => !patterns.some((pattern) => pattern.test(line)))
        .join('\n')
        .trim();
}

export function prepareJava(code) {
    const mainIdx = code.search(/static\s+void\s+main\s*\(/);
    if (mainIdx === -1) return code;
    let depth = 0;
    let name = null;
    const declarations = /\bclass\s+(\w+)|[{}]/g;
    for (let match; (match = declarations.exec(code)) && match.index < mainIdx;) {
        if (match[0] === '{') depth++;
        else if (match[0] === '}') depth--;
        else if (depth === 0) name = match[1];
    }
    if (!name || name === 'Main' || /\bclass\s+Main\b/.test(code)) return code;
    const unwrapped = code.replace(
        new RegExp(`\\bpublic\\s+((?:(?:final|abstract|strictfp)\\s+)*class\\s+${name}\\b)`),
        '$1',
    );
    return `${unwrapped}\n\npublic class Main {\n    public static void main(String[] args) throws Exception {\n        ${name}.main(args);\n    }\n}\n`;
}

const PISTON_NAMES = {
    assembly: ['nasm', 'nasm64'],
    sql: ['sqlite3'],
    matlab: ['octave'],
    objectivec: ['objectivec'],
    perl: ['perl'],
    bash: ['bash'],
    haskell: ['haskell'],
    r: ['rscript'],
    lua: ['lua'],
    ruby: ['ruby'],
    dart: ['dart'],
    scala: ['scala'],
    elixir: ['elixir'],
    c: ['c'],
    cpp: ['c++'],
    java: ['java'],
    csharp: ['csharp', 'csharp.net'],
    cs: ['csharp', 'csharp.net'],
    go: ['go'],
    rust: ['rust'],
    kotlin: ['kotlin'],
    swift: ['swift'],
    php: ['php'],
};

let pistonRuntimesCache = null;
let pistonRuntimesBase = '';
async function pistonRuntimes(pistonUrl) {
    if (!pistonRuntimesCache || pistonRuntimesBase !== pistonUrl) {
        const r = await fetchT(`${pistonUrl}/api/v2/runtimes`);
        if (!r.ok) throw new Error(`Piston /api/v2/runtimes: HTTP ${r.status}`);
        pistonRuntimesCache = await r.json();
        pistonRuntimesBase = pistonUrl;
    }
    return pistonRuntimesCache;
}

function filterDiagnostics(lang, diagnostics) {
    if (lang === 'kotlin' || lang === 'scala') {
        return stripJvmStartupWarnings(diagnostics);
    }
    if (lang === 'dart') {
        return stripLines(diagnostics, DART_COMPILER_INFO);
    }
    if (lang === 'haskell') {
        return stripLines(diagnostics, HASKELL_COMPILER_INFO);
    }
    return diagnostics;
}

async function runWithPiston({ pistonUrl, code, lang, stdin }) {
    const candidates = PISTON_NAMES[lang];
    if (!candidates) return null;

    const runtimes = await pistonRuntimes(pistonUrl);
    const runtime = candidates
        .map((name) => runtimes.find((rt) => rt.language === name || rt.aliases?.includes(name)))
        .find(Boolean);
    if (!runtime) return null;

    const res = await fetchT(`${pistonUrl}/api/v2/execute`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            language: runtime.language,
            version: runtime.version,
            files: [{ content: lang === 'java' ? prepareJava(code) : code }],
            stdin,
        }),
    });
    if (!res.ok) {
        return { status: 502, body: { error: `Piston error: HTTP ${res.status}` } };
    }
    const data = await res.json();
    const diagnostics = [
        data.compile?.stdout,
        data.compile?.stderr,
        data.run?.stderr,
        data.message,
    ]
        .filter(Boolean)
        .join('\n');
    const error = filterDiagnostics(lang, diagnostics);
    return {
        status: 200,
        body: {
            output: data.run?.stdout ?? '',
            error: error || undefined,
            timedOut: data.run?.signal === 'SIGKILL',
        },
    };
}

const WANDBOX_URL = (process.env.WANDBOX_URL || 'https://wandbox.org').replace(/\/$/, '');

const WANDBOX_LANGS = {
    c: { language: 'C', prefer: /^gcc-[\d.]+-c$/ },
    cpp: { language: 'C++', prefer: /^gcc-[\d.]+$/ },
    csharp: { language: 'C#', prefer: /^(dotnetcore|mono)/ },
    cs: { language: 'C#', prefer: /^(dotnetcore|mono)/ },
    java: { language: 'Java', prefer: /^openjdk/ },
    go: { language: 'Go', prefer: /^go-[\d.]+$/ },
    rust: { language: 'Rust', prefer: /^rust-[\d.]+$/ },
    php: { language: 'PHP' },
    ruby: { language: 'Ruby' },
    perl: { language: 'Perl' },
    lua: { language: 'Lua' },
    bash: { language: 'Bash script' },
    haskell: { language: 'Haskell' },
    elixir: { language: 'Elixir' },
    scala: { language: 'Scala' },
    swift: { language: 'Swift' },
    sql: { language: 'SQL' },
    r: { language: 'R' },
};

let wandboxListCache = null;
async function wandboxCompiler(lang) {
    const spec = WANDBOX_LANGS[lang];
    if (!spec) return null;
    if (!wandboxListCache) {
        const r = await fetchT(`${WANDBOX_URL}/api/list.json`);
        if (!r.ok) throw new Error(`Wandbox list: HTTP ${r.status}`);
        wandboxListCache = await r.json();
    }
    const stable = wandboxListCache
        .filter((c) => c.language === spec.language && !/head/i.test(c.name))
        .sort((a, b) =>
            String(b.version).localeCompare(String(a.version), undefined, { numeric: true }),
        );
    return (spec.prefer && stable.find((c) => spec.prefer.test(c.name))) || stable[0] || null;
}

const WANDBOX_INFRA_ERROR = /OCI runtime error|Resource temporarily unavailable|crun:/i;

async function runWithWandbox(args) {
    for (let attempt = 0; attempt < 3; attempt++) {
        const result = await runWithWandboxOnce(args);
        if (!result) return result;
        const text = String(result.body?.error ?? '');
        if (result.status === 200 && !WANDBOX_INFRA_ERROR.test(text)) return result;
        console.error('wandbox infra error, attempt', attempt + 1, text.slice(0, 120));
        await sleep(700 * (attempt + 1));
    }
    return { status: 502, body: { error: 'Wandbox is busy, try again.' } };
}

async function runWithWandboxOnce({ code, lang, stdin }) {
    const compiler = await wandboxCompiler(lang);
    if (!compiler) return null;

    const res = await fetchT(
        `${WANDBOX_URL}/api/compile.json`,
        {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                compiler: compiler.name,
                code: lang === 'java' ? prepareJava(code) : code,
                stdin,
                save: false,
            }),
        },
        30_000,
    );
    if (!res.ok) {
        return { status: 502, body: { error: `Wandbox error: HTTP ${res.status}` } };
    }
    const data = await res.json();
    const exitCode = Number(data.status ?? 0);
    const diagnostics =
        exitCode === 0
            ? data.program_error
            : [data.compiler_error, data.program_error].filter(Boolean).join('\n');
    const error =
        filterDiagnostics(lang, diagnostics || '') ||
        (exitCode !== 0 ? `Exit code ${data.status}` : '');
    return {
        status: 200,
        body: {
            output: data.program_output ?? '',
            error: error || undefined,
            timedOut: /kill|term/i.test(String(data.signal ?? '')),
        },
    };
}

async function createSubmission(base, payload) {
    let res = null;
    for (let attempt = 0; attempt < 2; attempt++) {
        try {
            res = await fetchT(`${base}/submissions?base64_encoded=true&wait=false`, {
                method: 'POST',
                headers: headers(base),
                body: JSON.stringify(payload),
            });
            if (![502, 503, 504].includes(res.status)) return res;
            console.error(
                'judge0 create failed',
                res.status,
                (await res.clone().text().catch(() => '')).slice(0, 300),
            );
        } catch (error) {
            console.error('judge0 create threw', error?.cause?.code ?? error?.message);
            res = null;
        }
        await sleep(600 * (attempt + 1));
    }
    return res;
}

export async function runCode({ code, lang, stdin = '' }) {
    const normalizedCode = code.replace(/\r\n?/g, '\n');
    const normalizedStdin = stdin.replace(/\r\n?/g, '\n');

    const re = NAMES[lang];
    if (!re) return { status: 400, body: { error: `Unsupported language: ${lang}` } };

    const pistonUrl = (process.env.PISTON_URL || '').replace(/\/$/, '');
    const tryPiston = () =>
        pistonUrl
            ? runWithPiston({
                pistonUrl,
                code: normalizedCode,
                lang,
                stdin: normalizedStdin,
            }).catch(() => null)
            : null;

    const tryWandbox = async () => {
        const t0 = Date.now();
        try {
            return await runWithWandbox({ code: normalizedCode, lang, stdin: normalizedStdin });
        } catch (error) {
            console.error('wandbox failed', error?.message);
            return null;
        } finally {
            console.log('wandbox took', Date.now() - t0, 'ms');
        }
    };

    if ((process.env.RUN_PROVIDER || 'wandbox') === 'wandbox') {
        const first = await tryWandbox();
        if (first && first.status === 200) return first;
    }

    let base = null;
    let created = null;
    let languageId = null;
    let lastStatus = 'unreachable';
    let sawRuntime = false;
    let lookupFailed = false;

    for (const candidate of judge0Bases()) {
        let id = KNOWN_IDS[lang];
        if (!id) {
            try {
                const list = await languages(candidate);
                id = list.filter((l) => re.test(l.name)).sort((a, b) => b.id - a.id)[0]?.id;
            } catch {
                lookupFailed = true;
                continue;
            }
            if (!id) continue;
        }
        sawRuntime = true;
        const res = await createSubmission(candidate, {
            language_id: id,
            source_code: b64(lang === 'java' ? prepareJava(normalizedCode) : normalizedCode),
            stdin: b64(normalizedStdin),
        });
        if (res?.ok) {
            base = candidate;
            created = res;
            languageId = id;
            break;
        }
        lastStatus = res?.status ?? 'unreachable';
        console.error('judge0 base failed:', candidate, lastStatus);
    }

    if (!created) {
        const fallback = await tryPiston();
        if (fallback) return fallback;
        const viaWandbox = await tryWandbox();
        if (viaWandbox && viaWandbox.status === 200) return viaWandbox;
        if (!sawRuntime && !lookupFailed) {
            return { status: 400, body: { error: `No ${lang} runtime on this Judge0 server` } };
        }
        if (lastStatus === 429) {
            return { status: 429, body: { error: 'Execution service is busy, try again in a moment.' } };
        }
        return { status: 502, body: { error: `Judge0 error: HTTP ${lastStatus}` } };
    }
    const { token } = await created.json();
    console.log('token', token, 'lang id', languageId);

    const fields = 'stdout,stderr,compile_output,message,status';
    const maxPolls = lang === 'kotlin' ? 50 : 60;
    let delay = lang === 'kotlin' ? 800 : 250;
    for (let i = 0; i < maxPolls; i++) {
        await sleep(delay);
        if (lang !== 'kotlin') delay = Math.min(Math.round(delay * 1.3), 1000);
        const r = await fetchT(
            `${base}/submissions/${token}?base64_encoded=true&fields=${fields}`,
            { headers: headers(base) },
        );
        if (!r.ok) {
            console.error('poll failed', r.status, await r.text().catch(() => ''));
            continue;
        }
        const s = await r.json();
        console.log('poll', i, s.status?.id, s.status?.description);
        if (!s.status || s.status.id <= 2) continue; // 1 = queue, 2 = processing

        const diagnostics = [
            unb64(s.compile_output),
            unb64(s.stderr),
            unb64(s.message),
        ]
            .filter(Boolean)
            .join('\n');
        const filteredDiagnostics = filterDiagnostics(lang, diagnostics);
        const error = filteredDiagnostics
            || (s.status.id !== 3 ? s.status.description : '');
        return {
            status: 200,
            body: {
                output: unb64(s.stdout),
                error: error || undefined,
                timedOut: s.status.id === 5,
            },
        };
    }
    return { status: 504, body: { error: 'Execution timed out waiting for the result.' } };
}