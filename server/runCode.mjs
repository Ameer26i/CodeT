const fetchT = (url, options = {}, ms = 10_000) =>
    fetch(url, { ...options, signal: AbortSignal.timeout(ms) });
const judge0Base = () => (process.env.JUDGE0_URL || 'https://ce.judge0.com').replace(/\/$/, '');

function headers(base) {
    const h = { 'Content-Type': 'application/json' };
    if (process.env.JUDGE0_RAPIDAPI_KEY) {
        h['X-RapidAPI-Key'] = process.env.JUDGE0_RAPIDAPI_KEY;
        h['X-RapidAPI-Host'] = new URL(base).host;
    } else if (process.env.JUDGE0_AUTH_TOKEN) {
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

async function createSubmission(base, payload) {
    let res = null;
    for (let attempt = 0; attempt < 3; attempt++) {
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

    const base = judge0Base();
    let match = KNOWN_IDS[lang] ? { id: KNOWN_IDS[lang] } : null;
    if (!match) {
        const list = await languages(base);
        match = list.filter((l) => re.test(l.name)).sort((a, b) => b.id - a.id)[0];
    }
    if (!match) {
        const pistonUrl = (process.env.PISTON_URL || '').replace(/\/$/, '');
        if (pistonUrl) {
            const pistonResult = await runWithPiston({
                pistonUrl,
                code: normalizedCode,
                lang,
                stdin: normalizedStdin,
            });
            if (pistonResult) return pistonResult;
        }
        return { status: 400, body: { error: `No ${lang} runtime on this Judge0 server` } };
    }

    const created = await createSubmission(base, {
        language_id: match.id,
        source_code: b64(lang === 'java' ? prepareJava(normalizedCode) : normalizedCode),
        stdin: b64(normalizedStdin),
    });
    if (created && created.status === 429) {
        return { status: 429, body: { error: 'Execution service is busy, try again in a moment.' } };
    }
    if (!created || !created.ok) {
        const pistonUrl = (process.env.PISTON_URL || '').replace(/\/$/, '');
        if (pistonUrl) {
            const fallback = await runWithPiston({
                pistonUrl,
                code: normalizedCode,
                lang,
                stdin: normalizedStdin,
            }).catch(() => null);
            if (fallback) return fallback;
        }
        return {
            status: 502,
            body: { error: `Judge0 error: HTTP ${created?.status ?? 'unreachable'}` },
        };
    }
    const { token } = await created.json();
    console.log('token', token, 'lang id', match.id);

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