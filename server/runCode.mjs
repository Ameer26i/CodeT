const BASE = (process.env.JUDGE0_URL || 'https://ce.judge0.com').replace(/\/$/, '');

function headers() {
    const h = { 'Content-Type': 'application/json' };
    if (process.env.JUDGE0_RAPIDAPI_KEY) {
        h['X-RapidAPI-Key'] = process.env.JUDGE0_RAPIDAPI_KEY;
        h['X-RapidAPI-Host'] = new URL(BASE).host;
    } else if (process.env.JUDGE0_AUTH_TOKEN) {
        h['X-Auth-Token'] = process.env.JUDGE0_AUTH_TOKEN;
    }
    return h;
}

const NAMES = {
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
async function languages() {
    if (!languagesCache) {
        const r = await fetch(`${BASE}/languages`, { headers: headers() });
        if (!r.ok) throw new Error(`Judge0 /languages: HTTP ${r.status}`);
        languagesCache = await r.json();
    }
    return languagesCache;
}

const b64 = (s) => Buffer.from(s ?? '', 'utf8').toString('base64');
const unb64 = (s) => (s ? Buffer.from(s, 'base64').toString('utf8') : '');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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
    if (!name || name === 'Main') return code;
    return code.replace(new RegExp(`\\b${name}\\b`, 'g'), 'Main');
}

export async function runCode({ code, lang, stdin = '' }) {
    const re = NAMES[lang];
    if (!re) return { status: 400, body: { error: `Unsupported language: ${lang}` } };

    const list = await languages();
    const match = list.filter((l) => re.test(l.name)).sort((a, b) => b.id - a.id)[0];
    if (!match) {
        return { status: 400, body: { error: `No ${lang} runtime on this Judge0 server` } };
    }

    const created = await fetch(`${BASE}/submissions?base64_encoded=true&wait=false`, {
        method: 'POST',
        headers: headers(),
        body: JSON.stringify({
            language_id: match.id,
            source_code: b64(lang === 'java' ? prepareJava(code) : code),
            stdin: b64(stdin),
        }),
    });
    if (created.status === 429) {
        return { status: 429, body: { error: 'Execution service is busy, try again in a moment.' } };
    }
    if (!created.ok) {
        return { status: 502, body: { error: `Judge0 error: HTTP ${created.status}` } };
    }
    const { token } = await created.json();

    const fields = 'stdout,stderr,compile_output,message,status';
    for (let i = 0; i < 25; i++) {
        await sleep(600);
        const r = await fetch(
            `${BASE}/submissions/${token}?base64_encoded=true&fields=${fields}`,
            { headers: headers() },
        );
        if (!r.ok) continue;
        const s = await r.json();
        if (!s.status || s.status.id <= 2) continue; // 1 = queue, 2 = processing

        const error =
            [unb64(s.compile_output), unb64(s.stderr), unb64(s.message)]
                .filter(Boolean)
                .join('\n') || (s.status.id !== 3 ? s.status.description : '');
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