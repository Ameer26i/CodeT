/*
 * analyzeCode.ts — local "strong Fix" engine + beginner suggestions.
 * Runs entirely in the browser: no API, works in demo mode.
 *
 *  analyzeCode()      -> fixes typos, headers, quotes, brackets, ; and : ...
 *  getSuggestions()   -> beginner tips for the code on screen (some with a one-click fix)
 *  getTips()          -> starter tips per language (shown when there is nothing to flag)
 *  applySuggestion()  -> applies a suggestion's one-line fix
 */

export type UiLang = 'ar' | 'en';
export type Severity = 'error' | 'warning' | 'info';

export interface Issue {
    line: number;
    severity: Severity;
    message: string;
    fixed: boolean;
}
export interface LineFix {
    line: number;
    from: string;
    to: string;
}
export interface Suggestion {
    id: string;
    severity: Severity;
    line?: number;
    title: string;
    detail: string;
    fix?: LineFix;
}
export interface Tip {
    title: string;
    detail: string;
}
export interface AnalysisResult {
    fixed: string;
    changed: boolean;
    issues: Issue[];
}

type Family =
    | 'c'
    | 'cpp'
    | 'python'
    | 'js'
    | 'java'
    | 'csharp'
    | 'rust'
    | 'go'
    | 'php'
    | 'other';

type AddFn = (
    line: number,
    severity: Severity,
    ar: string,
    en: string,
    fixed?: boolean,
) => void;

/** Map your LangId values to a family. Extend the regexes if your ids differ. */
export function normLang(lang: string): Family {
    const k = String(lang).toLowerCase().replace(/\s+/g, '');
    if (/^(cpp|c\+\+|cplusplus|cxx)$/.test(k)) return 'cpp';
    if (k === 'c') return 'c';
    if (/^(python|py|python3)$/.test(k)) return 'python';
    if (/^(javascript|js|jsx|typescript|ts|tsx|node|nodejs)$/.test(k)) return 'js';
    if (k === 'java') return 'java';
    if (/^(csharp|c#|cs|dotnet)$/.test(k)) return 'csharp';
    if (/^(rust|rs)$/.test(k)) return 'rust';
    if (/^(go|golang)$/.test(k)) return 'go';
    if (k === 'php') return 'php';
    return 'other';
}

/* ------------------------------------------------------------------ */
/* small helpers                                                       */
/* ------------------------------------------------------------------ */

const words = (s: string) => s.split(/\s+/).filter(Boolean);
const say = (ui: UiLang) => (ar: string, en: string) => (ui === 'ar' ? ar : en);

const lineAt = (s: string, idx: number) => {
    let n = 1;
    for (let i = 0; i < idx && i < s.length; i++) if (s.charCodeAt(i) === 10) n++;
    return n;
};

/** Optimal-string-alignment distance (counts a swap of two letters as 1). */
function osa(a: string, b: string): number {
    const n = a.length;
    const m = b.length;
    const d: number[][] = [];
    for (let i = 0; i <= n; i++) d[i] = [i];
    for (let j = 0; j <= m; j++) (d[0] as number[])[j] = j;
    for (let i = 1; i <= n; i++) {
        for (let j = 1; j <= m; j++) {
            const row = d[i] as number[];
            const up = d[i - 1] as number[];
            const cost = a[i - 1] === b[j - 1] ? 0 : 1;
            row[j] = Math.min(
                (up[j] ?? 0) + 1,
                (row[j - 1] ?? 0) + 1,
                (up[j - 1] ?? 0) + cost,
            );
            if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
                const up2 = d[i - 2] as number[];
                row[j] = Math.min(row[j] ?? 0, (up2[j - 2] ?? 0) + 1);
            }
        }
    }
    return (d[n] as number[])[m] ?? 99;
}

/** Closest candidate within `max` edits (case-insensitive), or null. */
function nearest(word: string, list: readonly string[], max: number): string | null {
    const w = word.toLowerCase();
    let best: string | null = null;
    let bd = max + 1;
    for (const c of list) {
        if (Math.abs(c.length - w.length) > max) continue;
        const dist = osa(w, c.toLowerCase());
        if (dist < bd) {
            bd = dist;
            best = c;
        }
    }
    return bd <= max ? best : null;
}
const tol = (len: number) => (len >= 8 ? 2 : 1);

/* ------------------------------------------------------------------ */
/* masking: blank out strings and comments, keep every index           */
/* ------------------------------------------------------------------ */

function mask(code: string, fam: Family): { text: string; bad: number[] } {
    const n = code.length;
    const out = code.split('');
    const bad: number[] = [];
    const hash = fam === 'python' || fam === 'php' || fam === 'other';
    const slash = fam !== 'python';
    const blank = (a: number, b: number) => {
        for (let k = a; k < b && k < n; k++) if (out[k] !== '\n') out[k] = ' ';
    };
    let i = 0;
    while (i < n) {
        const c = code.charAt(i);
        const d = code.charAt(i + 1);
        if (slash && c === '/' && d === '/') {
            let j = code.indexOf('\n', i);
            if (j < 0) j = n;
            blank(i, j);
            i = j;
            continue;
        }
        if (slash && c === '/' && d === '*') {
            let j = code.indexOf('*/', i + 2);
            j = j < 0 ? n : j + 2;
            blank(i, j);
            i = j;
            continue;
        }
        if (hash && c === '#') {
            let j = code.indexOf('\n', i);
            if (j < 0) j = n;
            blank(i, j);
            i = j;
            continue;
        }
        if (fam === 'python' && (code.startsWith('"""', i) || code.startsWith("'''", i))) {
            const q = code.slice(i, i + 3);
            let j = code.indexOf(q, i + 3);
            j = j < 0 ? n : j + 3;
            blank(i, j);
            i = j;
            continue;
        }
        if (c === '"' || c === "'" || c === '`') {
            if (c === '`' && fam !== 'js' && fam !== 'go') {
                i++;
                continue;
            }
            if (c === "'" && (fam === 'rust' || fam === 'other')) {
                if (!/^'(?:\\.|[^\\'\n])'/.test(code.slice(i, i + 6))) {
                    i++;
                    continue;
                }
            }
            const multi = c === '`';
            let j = i + 1;
            while (j < n && code.charAt(j) !== c && (multi || code.charAt(j) !== '\n')) {
                if (code.charAt(j) === '\\') j++;
                j++;
            }
            if (j < n && code.charAt(j) === c) {
                blank(i + 1, j);
                i = j + 1;
            } else {
                bad.push(i);
                blank(i + 1, Math.min(j, n));
                i = Math.min(j, n);
            }
            continue;
        }
        i++;
    }
    return { text: out.join(''), bad };
}

type Edit = { s: number; e: number; t: string };
const applyEdits = (str: string, edits: Edit[]) =>
    [...edits]
        .sort((a, b) => b.s - a.s)
        .reduce((acc, ed) => acc.slice(0, ed.s) + ed.t + acc.slice(ed.e), str);

/** Find matches on the masked line, edit the raw line at the same indexes. */
function replaceMasked(
    raw: string,
    msk: string,
    re: RegExp,
    repl: (m: RegExpExecArray) => string,
): string {
    const g = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g');
    const edits: Edit[] = [];
    let m: RegExpExecArray | null;
    while ((m = g.exec(msk))) {
        edits.push({ s: m.index, e: m.index + m[0].length, t: repl(m) });
        if (m[0].length === 0) g.lastIndex++;
    }
    return applyEdits(raw, edits);
}

function eachLine(
    code: string,
    fam: Family,
    fn: (raw: string, msk: string, no: number) => string | void,
): string {
    const raw = code.split('\n');
    const msk = mask(code, fam).text.split('\n');
    for (let i = 0; i < raw.length; i++) {
        const r = fn(raw[i] ?? '', msk[i] ?? '', i + 1);
        if (typeof r === 'string') raw[i] = r;
    }
    return raw.join('\n');
}

/* ------------------------------------------------------------------ */
/* dictionaries                                                        */
/* ------------------------------------------------------------------ */

interface Dict {
    known: Set<string>;
    start: string[];
    types: string[];
    calls: string[];
    objects: string[];
    classes: string[];
}
const mk = (
    start: string,
    types: string,
    calls: string,
    objects: string,
    classes: string,
    extra: string,
): Dict => {
    const s = words(start);
    const t = words(types);
    const c = words(calls);
    const o = words(objects);
    const cl = words(classes);
    return {
        start: s,
        types: t,
        calls: c,
        objects: o,
        classes: cl,
        known: new Set([...s, ...t, ...c, ...o, ...cl, ...words(extra)]),
    };
};

const C_KW =
    'auto break case char const continue default do double else enum extern float for goto if inline int long register return short signed sizeof static struct switch typedef union unsigned void volatile while NULL EOF FILE size_t include define ifdef ifndef endif pragma undef main printf scanf puts gets getchar putchar fgets fputs fopen fclose fprintf fscanf malloc calloc realloc free memset memcpy memcmp strlen strcpy strncpy strcmp strncmp strcat strstr strchr atoi atof atol abs labs sqrt pow floor ceil fabs sin cos tan exp log rand srand time exit system isdigit isalpha isalnum isspace isupper islower toupper tolower qsort perror true false bool INT_MAX INT_MIN uint8_t uint16_t uint32_t uint64_t int8_t int16_t int32_t int64_t';

const CPP_EXTRA =
    'alignas bool catch class delete explicit false friend namespace new nullptr operator private protected public template this throw true try typename using virtual override final std cout cin cerr clog endl string vector map set pair getline setw setprecision fixed sort reverse swap min max round find count accumulate fill to_string stoi stod make_pair make_shared make_unique unique_ptr shared_ptr unordered_map unordered_set queue stack deque list array tuple bitset iterator begin end push_back pop_back size empty clear insert erase front back first second ifstream ofstream stringstream istringstream ostringstream flush ws boolalpha hex dec oct left right uppercase nullptr_t ends M_PI RAND_MAX LLONG_MAX';

const DICTS: Partial<Record<Family, Dict>> = {
    python: mk(
        'return while for elif else def class import from print try except finally with break continue pass raise yield global assert',
        '',
        'print input range len int str float list dict set tuple open enumerate sorted sum max min abs round zip map filter isinstance bool reversed',
        '',
        '',
        'and as async await del if in is lambda nonlocal not or True False None self cls super bytes chr ord id iter next any all format pow divmod hash help dir vars exit quit repr slice staticmethod classmethod property object Exception ValueError TypeError KeyError IndexError RuntimeError ZeroDivisionError sys os math random json time datetime re collections itertools',
    ),
    c: mk(
        'return while for else switch case break continue do printf scanf',
        'int float double char void long short unsigned',
        'printf scanf puts strlen strcpy strcmp strcat malloc free sqrt pow getchar putchar fgets atoi',
        '',
        '',
        C_KW,
    ),
    cpp: mk(
        'return while for else switch case break continue do try catch throw class struct cout cin cerr printf scanf',
        'int float double char void bool long short string unsigned auto const',
        'printf scanf puts strlen strcpy strcmp strcat malloc free sqrt pow getchar putchar fgets atoi',
        '',
        '',
        `${C_KW} ${CPP_EXTRA}`,
    ),
    java: mk(
        'return while for else switch case break continue try catch throw class import public private protected static',
        'int double float char boolean long short void String byte',
        '',
        'System Math Arrays Collections Integer Double String Character',
        'Scanner ArrayList HashMap HashSet LinkedList Random StringBuilder',
        'abstract assert const default do enum extends final finally goto if implements instanceof interface native new package super synchronized this throws transient volatile true false null main args out in err Boolean Long Float Short Byte Object List Map Set Queue Deque Stack Vector TreeMap TreeSet Optional Stream IOException Exception RuntimeException BufferedReader InputStreamReader PrintStream File var record length size',
    ),
    csharp: mk(
        'return while for foreach else switch case break continue try catch throw class using namespace public private protected static',
        'int double float char bool long short void string var byte decimal',
        '',
        'Console Math Convert Environment',
        'List Dictionary Random StringBuilder',
        'abstract as base checked const default delegate do enum event explicit extern false finally fixed goto if implicit in interface internal is lock new null object operator out override params readonly ref sealed sizeof stackalloc struct this true typeof unchecked unsafe virtual volatile Main args String Int32 Double Boolean Array Linq System Collections Generic Text async await Task Exception',
    ),
    js: mk(
        'return while for else switch case break continue try catch throw class function const let var import export async await',
        'const let var',
        'parseInt parseFloat setTimeout setInterval require alert prompt fetch isNaN',
        'console document window Math JSON',
        '',
        'debugger default delete do extends false finally if in instanceof new null super this true typeof void with yield of undefined NaN Infinity Object Array String Number Boolean Date Promise Map Set WeakMap Symbol RegExp Error TypeError RangeError localStorage sessionStorage navigator location history process module exports Buffer global globalThis confirm clearTimeout clearInterval requestAnimationFrame React useState useEffect useRef useMemo useCallback interface type enum implements private public protected readonly number string boolean any unknown never declare namespace abstract static get set constructor from as',
    ),
};

const CPP_HEADERS = words(
    'iostream fstream sstream iomanip vector string map unordered_map set unordered_set queue stack deque list algorithm cmath cstdio cstdlib cstring ctime cctype climits cfloat cassert numeric utility functional memory thread mutex chrono random array tuple bitset limits iterator exception stdexcept cstdint bits/stdc++.h',
);
const CPP_MAX_INITIALIZER = /\b(?:std\s*::\s*)?max\s*\(\s*\{/;

function cppMaxAlgorithmFix(code: string): LineFix | null {
    const raw = code.split('\n');
    const masked = mask(code, 'cpp').text.split('\n');
    if (!CPP_MAX_INITIALIZER.test(masked.join('\n'))) return null;

    const hasHeader = raw.some((line, i) =>
        /^\s*#\s*include\b/.test(masked[i] ?? '') &&
        /^\s*#\s*include\s*[<"]\s*(?:algorithm|bits\/stdc\+\+\.h)\s*[>"]/.test(line),
    );
    if (hasHeader) return null;

    let includeIndex = -1;
    for (let i = 0; i < masked.length; i++) {
        if (/^\s*#\s*include\b/.test(masked[i] ?? '')) includeIndex = i;
    }

    const anchorIndex = includeIndex >= 0
        ? includeIndex
        : raw.findIndex((line) => line.trim().length > 0);
    if (anchorIndex < 0) return null;

    const from = raw[anchorIndex] ?? '';
    return {
        line: anchorIndex + 1,
        from,
        to: includeIndex >= 0
            ? `${from}\n#include <algorithm>`
            : `#include <algorithm>\n${from}`,
    };
}

const C_HEADERS = words(
    'stdio.h stdlib.h string.h math.h ctype.h time.h limits.h stdbool.h stdint.h assert.h float.h errno.h signal.h stddef.h unistd.h',
);
const DIRECTIVES = words(
    'include define ifdef ifndef endif pragma if else elif undef error line',
);

const MEMBERS: Partial<Record<Family, Record<string, string[]>>> = {
    js: {
        console: words('log error warn info table debug clear group groupEnd time timeEnd assert dir count trace'),
        Math: words('floor ceil round random sqrt pow abs max min PI E sin cos tan log exp trunc sign cbrt hypot atan atan2 asin acos log10 log2'),
        document: words('getElementById querySelector querySelectorAll createElement getElementsByClassName getElementsByTagName addEventListener write body title cookie createTextNode location head forms documentElement'),
        JSON: words('stringify parse'),
    },
    java: {
        System: words('out in err exit currentTimeMillis nanoTime getProperty lineSeparator arraycopy getenv'),
        'System.out': words('println print printf flush write format'),
        Math: words('abs max min pow sqrt floor ceil round random PI E sin cos tan log exp cbrt hypot signum floorDiv floorMod'),
    },
    csharp: {
        Console: words('WriteLine Write ReadLine ReadKey Clear Read Error Out In'),
        Math: words('Abs Max Min Pow Sqrt Floor Ceiling Round PI E Sin Cos Tan Log Exp Truncate Sign'),
    },
};

/* ------------------------------------------------------------------ */
/* declared names (anything the user defined must never be "fixed")    */
/* ------------------------------------------------------------------ */

function collectDeclared(msk: string): Set<string> {
    const s = new Set<string>();
    const addWords = (txt: string) => {
        for (const w of txt.match(/[A-Za-z_$][\w$]*/g) ?? []) s.add(w);
    };
    const decl =
        /\b(?:int|long|short|float|double|char|bool|boolean|byte|decimal|string|String|auto|var|let|const|unsigned|signed|size_t|void|def|class|struct|enum|union|interface|namespace|function|func|fn|typedef|using|import|from|as|catch|for|foreach|new)\b([^;{}\n]*)/g;
    let m: RegExpExecArray | null;
    while ((m = decl.exec(msk))) {
        const tail = m[1] ?? '';
        // split on top-level commas
        let depth = 0;
        let cur = '';
        const parts: string[] = [];
        for (const ch of tail) {
            if ('([<{'.includes(ch)) depth++;
            else if (')]>}'.includes(ch)) depth = Math.max(0, depth - 1);
            if (ch === ',' && depth === 0) {
                parts.push(cur);
                cur = '';
            } else cur += ch;
        }
        parts.push(cur);
        for (const p of parts) addWords(p.includes('(') ? p : (p.split('=')[0] ?? ''));
    }
    const assign =
        /(?:^|[;{}\n])\s*([A-Za-z_$][\w$]*(?:\s*,\s*[A-Za-z_$][\w$]*)*)\s*(?:=|\+=|-=|\*=|\/=|%=)(?!=)/g;
    while ((m = assign.exec(msk))) addWords(m[1] ?? '');
    const lambda = /\blambda\b([^:\n]*):/g;
    while ((m = lambda.exec(msk))) addWords(m[1] ?? '');
    const arrow = /(?:\(([^()]*)\)|\b([A-Za-z_$][\w$]*))\s*=>/g;
    while ((m = arrow.exec(msk))) addWords((m[1] ?? '') + ' ' + (m[2] ?? ''));
    const params = /\b[A-Za-z_$][\w$]*\s*\(([^()]*)\)\s*\{/g;
    while ((m = params.exec(msk))) addWords(m[1] ?? '');
    const destruct = /\b(?:const|let|var)\s*[[{]([^\]}]*)[\]}]/g;
    while ((m = destruct.exec(msk))) addWords(m[1] ?? '');
    const capType = /\b[A-Z][A-Za-z0-9_]*\s*[*&]*\s+([a-z_]\w*)\s*(?:=|;|,|\[)/g;
    while ((m = capType.exec(msk))) addWords(m[1] ?? '');
    const gen = />\s*[*&]*\s*([A-Za-z_]\w*)\s*(?:=|;|\[|\(|\{|,)/g;
    while ((m = gen.exec(msk))) addWords(m[1] ?? '');
    return s;
}

const countWords = (msk: string) => {
    const map = new Map<string, number>();
    for (const w of msk.match(/[A-Za-z_$][\w$]*/g) ?? []) map.set(w, (map.get(w) ?? 0) + 1);
    return map;
};

/* ------------------------------------------------------------------ */
/* phase 1: invisible characters, smart quotes, Arabic punctuation     */
/* ------------------------------------------------------------------ */

function phaseChars(code: string, fam: Family, add: AddFn): string {
    let cur = code;
    const inv = /[\u200B-\u200D\uFEFF\u00A0]/.exec(cur);
    if (inv) {
        add(
            lineAt(cur, inv.index),
            'warning',
            'فيه حروف مخفية أو مسافات غير عادية (من النسخ واللصق) وتم حذفها',
            'Hidden or non-breaking characters from copy-paste were removed',
        );
        cur = cur.replace(/[\u200B-\u200D\uFEFF]/g, '').replace(/\u00A0/g, ' ');
    }
    if (fam === 'other') return cur;
    return eachLine(cur, fam, (raw, msk, no) => {
        if (!/[“”„‟‘’‚‛؛،؟]/.test(msk)) return;
        add(
            no,
            'error',
            'علامات اقتباس ذكية أو فواصل عربية (؛ ، ؟) داخل الكود، تم تحويلها لرموز الكود العادية',
            'Smart quotes or Arabic punctuation (؛ ، ؟) inside code were replaced with plain code symbols',
        );
        return replaceMasked(raw, msk, /[“”„‟‘’‚‛؛،؟]/g, (m) => {
            const c = m[0];
            if (/[“”„‟]/.test(c)) return '"';
            if (/[‘’‚‛]/.test(c)) return "'";
            return c === '؛' ? ';' : c === '،' ? ',' : '?';
        });
    });
}

/* ------------------------------------------------------------------ */
/* phase 2: #include / using namespace                                 */
/* ------------------------------------------------------------------ */

function fixUsing(raw: string): string | null {
    const m = /^(\s*)([A-Za-z]{4,6})\s+([A-Za-z]{6,10})\s+([A-Za-z][A-Za-z\s]{0,6}?)\s*;?\s*$/.exec(raw);
    if (!m) return null;
    const ind = m[1] ?? '';
    const w1 = (m[2] ?? '').toLowerCase();
    const w2 = (m[3] ?? '').toLowerCase();
    const nm = (m[4] ?? '').replace(/\s+/g, '').toLowerCase();
    if (osa(w1, 'using') > 1 || osa(w2, 'namespace') > 2) return null;
    if (nm.length < 2 || osa(nm, 'std') > 1) return null;
    return `${ind}using namespace std;`;
}

function phasePre(code: string, fam: Family, add: AddFn): string {
    if (fam !== 'c' && fam !== 'cpp') return code;
    const headers = fam === 'cpp' ? [...CPP_HEADERS, ...C_HEADERS] : C_HEADERS;
    return eachLine(code, fam, (raw, msk, no) => {
        if (!/^\s*#/.test(msk)) {
            if (fam === 'cpp') {
                const u = fixUsing(raw);
                if (u && u !== raw) {
                    add(
                        no,
                        'error',
                        `سطر using غلط: «${raw.trim()}» ← «${u.trim()}»`,
                        `Broken using line: "${raw.trim()}" → "${u.trim()}"`,
                    );
                    return u;
                }
            }
            return;
        }
        const d = /^(\s*)#\s*([A-Za-z]+)(.*)$/.exec(raw);
        if (!d) return;
        const ind = d[1] ?? '';
        const word = d[2] ?? '';
        const rest = d[3] ?? '';
        let dir = word;
        if (!DIRECTIVES.includes(word) && word.length >= 4) {
            const c = nearest(word, DIRECTIVES, tol(word.length));
            if (c) dir = c;
        }
        let line = `${ind}#${dir}${rest}`;
        if (dir === 'include') {
            const r = /^\s*([<"]?)\s*([^<>"\s]+)\s*([>"]?)\s*(\/\/.*|\/\*.*)?$/.exec(rest);
            if (r) {
                const open = r[1] ?? '';
                let name = r[2] ?? '';
                const trail = r[4] ?? '';
                const exact = headers.includes(name);
                const near = exact || name.length < 3 ? null : nearest(name, headers, tol(name.length));
                if (near) name = near;
                const std = exact || !!near;
                const quote = open === '"' ? '"' : open === '<' ? '<' : std ? '<' : '"';
                const body = quote === '"' ? `"${name}"` : `<${name}>`;
                line = `${ind}#include ${body}${trail ? ' ' + trail : ''}`;
            }
        }
        if (line.replace(/\s+/g, '') === raw.replace(/\s+/g, '')) return;
        add(
            no,
            'error',
            `سطر #include فيه خطأ: «${raw.trim()}» ← «${line.trim()}»`,
            `Fixed preprocessor line: "${raw.trim()}" → "${line.trim()}"`,
        );
        return line;
    });
}

/* ------------------------------------------------------------------ */
/* phase 3: misspelled keywords / types / functions / variables        */
/* ------------------------------------------------------------------ */

function okShape(cand: string, after: string, fam: Family): boolean {
    if (cand === 'cout' || cand === 'cerr') return /^<</.test(after);
    if (cand === 'cin') return /^>>/.test(after);
    if (cand === 'for' || cand === 'foreach')
        return fam === 'python'
            ? /^[\w\s,]+\bin\b/.test(after)
            : cand === 'foreach'
                ? /^\(/.test(after)
                : /^\([^;()]*;[^;()]*;/.test(after);
    if (cand === 'def' || cand === 'function')
        return /^[A-Za-z_$][\w$]*\s*\(/.test(after) || (cand === 'function' && /^\(/.test(after));
    if (['class', 'struct', 'interface', 'enum', 'namespace'].includes(cand))
        return /^[A-Za-z_$]/.test(after);
    if (cand === 'import' || cand === 'from') return /^[A-Za-z_.{*"'$]/.test(after);
    if (['else', 'try', 'finally', 'do', 'pass', 'break', 'continue'].includes(cand))
        return after === '' || /^[:{;]/.test(after) || (cand === 'else' && /^if\b/.test(after));
    if (['printf', 'scanf', 'print'].includes(cand))
        return fam === 'python' ? /^[\s("'\w]/.test(after) : /^\(/.test(after);
    if (cand === 'return') return after === '' || /^[;\w("'\-!~*&[{]/.test(after);
    if (['public', 'private', 'protected', 'static', 'using', 'const', 'let', 'var', 'async', 'await', 'export'].includes(cand))
        return /^[A-Za-z_$]/.test(after);
    return /^[\s("'\w!\-[]/.test(after);
}

function phaseTokens(code: string, fam: Family, add: AddFn): string {
    const D = DICTS[fam];
    if (!D) return code;
    const msk0 = mask(code, fam).text;
    const declared = collectDeclared(msk0);
    const counts = countWords(msk0);

    // `int mian()` : the function is declared, but it is clearly a typo of main
    let mainTypo: string | null = null;
    if ((fam === 'c' || fam === 'cpp' || fam === 'java') && !/\bmain\s*\(/.test(msk0)) {
        const re = /\b(?:int|void)\s+([A-Za-z_]\w*)\s*\(/g;
        let mm: RegExpExecArray | null;
        while ((mm = re.exec(msk0))) {
            const nm = mm[1] ?? '';
            if (nm.length >= 4 && nearest(nm, ['main'], 1)) {
                mainTypo = nm;
                declared.delete(nm);
                break;
            }
        }
    }

    const vars = [...declared].filter(
        (w) => w.length >= 4 && !D.known.has(w) && (counts.get(w) ?? 0) >= 2,
    );

    return eachLine(code, fam, (raw, msk, no) => {
        const edits: Edit[] = [];
        const re = /[A-Za-z_$][\w$]*/g;
        let m: RegExpExecArray | null;
        while ((m = re.exec(msk))) {
            const tok = m[0];
            const s = m.index;
            const e = s + tok.length;
            if (tok.length < 3) continue;
            const before = msk.slice(0, s);
            const after = msk.slice(e).trimStart();
            if (/[\w$]$/.test(before) || /(?:\.|->|::)\s*$/.test(before)) continue;
            let fix: string | null = null;

            if (mainTypo && tok === mainTypo) fix = 'main';
            if (!fix && (D.known.has(tok) || declared.has(tok))) continue;

            const upper = /^[A-Z]/.test(tok);
            const t = upper ? 0 : tol(tok.length);
            const isStart = /^[\s{};]*$/.test(before);

            if (!fix && isStart) {
                const c = nearest(tok, D.start, t);
                if (c && okShape(c, after, fam)) fix = c;
            }
            if (
                !fix &&
                (isStart || /\b(?:for|foreach)\s*\(\s*$/.test(before) || /\bconst\s+$/.test(before))
            ) {
                const c = nearest(tok, D.types, t);
                if (c && /^[*&\s]*[A-Za-z_$][\w$]*\s*(?:=|;|\[|\(|,|:|\))/.test(after)) fix = c;
                if (!fix && D.classes.length && tok.length >= 5) {
                    const k = nearest(tok, D.classes, 1);
                    if (k && /^[A-Za-z_$][\w$]*\s*(?:=|;)/.test(after)) fix = k;
                }
            }
            if (!fix && /\bnew\s+$/.test(before) && D.classes.length && tok.length >= 4) {
                const k = nearest(tok, D.classes, 1);
                if (k) fix = k;
            }
            if (!fix && tok.length >= 4 && /^\(/.test(after)) {
                const c = nearest(tok, D.calls, t);
                if (c) fix = c;
            }
            if (!fix && tok.length >= 5 && /^\./.test(after)) {
                const c = nearest(tok, D.objects, 1);
                if (c) fix = c;
            }
            if (!fix && tok.length >= 4 && counts.get(tok) === 1) {
                const c = nearest(tok, vars, 1);
                if (c && c !== tok) fix = c;
            }
            if (fix && fix !== tok) {
                edits.push({ s, e, t: fix });
                add(
                    no,
                    'error',
                    `خطأ إملائي: «${tok}» ← «${fix}»`,
                    `Typo: "${tok}" → "${fix}"`,
                );
            }
        }
        return edits.length ? applyEdits(raw, edits) : undefined;
    });
}

/* ------------------------------------------------------------------ */
/* phase 4: members (console.log, System.out.println, Console.WriteLine) */
/* ------------------------------------------------------------------ */

function phaseMembers(code: string, fam: Family, add: AddFn): string {
    const table = MEMBERS[fam];
    if (!table) return code;
    return eachLine(code, fam, (raw, msk, no) => {
        const edits: Edit[] = [];
        for (const [obj, list] of Object.entries(table)) {
            const re = new RegExp(
                `\\b${obj.replace(/\./g, '\\s*\\.\\s*')}\\s*\\.\\s*([A-Za-z_$][\\w$]*)`,
                'g',
            );
            let m: RegExpExecArray | null;
            while ((m = re.exec(msk))) {
                const member = m[1] ?? '';
                if (member.length < 3 || list.includes(member)) continue;
                const c = nearest(member, list, tol(member.length));
                if (!c) continue;
                const s = m.index + m[0].length - member.length;
                edits.push({ s, e: s + member.length, t: c });
                add(no, 'error', `خطأ إملائي: «${member}» ← «${c}»`, `Typo: "${member}" → "${c}"`);
            }
        }
        return edits.length ? applyEdits(raw, edits) : undefined;
    });
}

/* ------------------------------------------------------------------ */
/* phase 5: language specific mistakes                                 */
/* ------------------------------------------------------------------ */

function singleEq(m: string, start: number): number {
    let depth = 0;
    for (let i = start; i < m.length; i++) {
        const ch = m.charAt(i);
        if ('([{'.includes(ch)) depth++;
        else if (')]}'.includes(ch)) depth = Math.max(0, depth - 1);
        else if (depth === 0 && ch === ':' && m.charAt(i + 1) !== '=') return -1;
        else if (
            depth === 0 &&
            ch === '=' &&
            m.charAt(i + 1) !== '=' &&
            !'=!<>:+-*/%&|^@'.includes(m.charAt(i - 1) || ' ')
        )
            return i;
    }
    return -1;
}

function phasePython(code: string, add: AddFn): string {
    const declared = collectDeclared(mask(code, 'python').text);
    return eachLine(code, 'python', (raw, msk, no) => {
        if (!msk.trim() && !/^\s*\/\//.test(raw)) return;
        let line = raw;
        let m = msk;
        const upd = (nl: string, ar: string, en: string) => {
            if (nl === line) return;
            line = nl;
            m = mask(line, 'python').text;
            add(no, 'error', ar, en);
        };
        if (/^\s*\/\/(?!\/)/.test(line))
            upd(line.replace(/^(\s*)\/+/, '$1#'), 'التعليق في بايثون يبدأ بـ # وليس //', 'Python comments start with #, not //');
        upd(
            replaceMasked(line, m, /^(\s*)(?:else\s+if|elseif|elsif)\b/, (x) => `${x[1] ?? ''}elif`),
            'في بايثون نكتب elif وليس else if',
            'In Python write elif, not else if',
        );
        {
            const cut = m.trimEnd().length;
            const pm = /^(\s*)print\s+(?![(=,.\s])(\S.*?)\s*;?$/.exec(line.slice(0, cut));
            if (pm && /^\s*print\b/.test(m))
                upd(
                    `${pm[1] ?? ''}print(${pm[2] ?? ''})${line.slice(cut)}`,
                    'print في بايثون 3 دالة، لازم أقواس: print(...)',
                    'In Python 3 print is a function: print(...)',
                );
        }
        if (/&&|\|\|/.test(m))
            upd(
                replaceMasked(line, m, /\s*(&&|\|\|)\s*/g, (x) => (x[1] === '&&' ? ' and ' : ' or ')),
                'بايثون تستخدم and / or بدل && / ||',
                'Python uses and / or instead of && / ||',
            );
        if (/!(?!=)/.test(m))
            upd(
                replaceMasked(line, m, /!(?!=)\s*/g, () => 'not '),
                'بايثون تستخدم not بدل !',
                'Python uses not instead of !',
            );
        if (/(?<![\w.$])(?:true|false|null|NULL|nil)(?![\w$])/.test(m))
            upd(
                replaceMasked(line, m, /(?<![\w.$])(true|false|null|NULL|nil)(?![\w$])/g, (x) => {
                    const w = x[1] ?? '';
                    if (declared.has(w)) return w;
                    return w === 'true' ? 'True' : w === 'false' ? 'False' : 'None';
                }),
                'في بايثون: True / False / None بحرف كبير',
                'In Python the values are True / False / None (capitalised)',
            );
        {
            const cut = m.trimEnd().length;
            const tail = line.slice(cut);
            const im = /^(\s*)([A-Za-z_]\w*)\s*(\+\+|--)\s*;?\s*$/.exec(m);
            const pre = /^(\s*)(\+\+|--)([A-Za-z_]\w*)\s*;?\s*$/.exec(m);
            if (im)
                upd(
                    `${im[1] ?? ''}${im[2] ?? ''} ${im[3] === '++' ? '+=' : '-='} 1${tail}`,
                    'بايثون ما فيها ++ أو --، استخدم += 1',
                    'Python has no ++ or --, use += 1',
                );
            else if (pre)
                upd(
                    `${pre[1] ?? ''}${pre[3] ?? ''} ${pre[2] === '++' ? '+=' : '-='} 1${tail}`,
                    'بايثون ما فيها ++ أو --، استخدم += 1',
                    'Python has no ++ or --, use += 1',
                );
        }
        {
            const cm = /^(\s*)(if|elif|while)\b/.exec(m);
            if (cm) {
                const pos = singleEq(m, cm[0].length);
                if (pos >= 0)
                    upd(
                        line.slice(0, pos) + '==' + line.slice(pos + 1),
                        'داخل الشرط استخدم == للمقارنة (علامة = للتخصيص فقط)',
                        'Inside a condition use == to compare (= is only for assignment)',
                    );
            }
        }
        {
            const cut = m.trimEnd().length;
            if (cut > 0 && m.charAt(cut - 1) === ';' && m.indexOf(';') === cut - 1)
                upd(
                    line.slice(0, cut - 1) + line.slice(cut),
                    'بايثون ما تحتاج ; بنهاية السطر',
                    'Python does not need ; at the end of a line',
                );
        }
        return line === raw ? undefined : line;
    });
}

function phaseCLike(code: string, fam: Family, add: AddFn): string {
    if (!['c', 'cpp', 'java', 'csharp', 'js'].includes(fam)) return code;
    return eachLine(code, fam, (raw, msk, no) => {
        if (!msk.trim()) return;
        let line = raw;
        let m = msk;
        const upd = (nl: string, ar: string, en: string) => {
            if (nl === line) return;
            line = nl;
            m = mask(line, fam).text;
            add(no, 'error', ar, en);
        };
        if (fam === 'cpp') {
            upd(
                replaceMasked(line, m, /\bcin\s*<</g, () => 'cin >>'),
                'cin يستخدم >> (اتجاه الإدخال) وليس <<',
                'cin uses >> (input direction), not <<',
            );
            upd(
                replaceMasked(line, m, /\bcout\s*>>/g, () => 'cout <<'),
                'cout يستخدم << (اتجاه الإخراج) وليس >>',
                'cout uses << (output direction), not >>',
            );
        }
        upd(
            replaceMasked(line, m, /\b(?:elseif|elsif|elif)\b(?=\s*\()/g, () => 'else if'),
            'الصيغة الصحيحة else if (بمسافة)',
            'The correct form is else if (with a space)',
        );
        if (fam === 'js')
            upd(
                replaceMasked(line, m, /(?<![<>=!])=\s+>(?!=)/g, () => '=>'),
                'دالة السهم تُكتب => بدون مسافة',
                'Arrow functions are written => with no space',
            );
        if (fam === 'js' || fam === 'java' || fam === 'csharp')
            upd(
                replaceMasked(
                    line,
                    m,
                    /\.\s*(?:lenght|legnth|lengh|lentgh|lenth|lnegth|lengt)\b/g,
                    () => (fam === 'csharp' ? '.Length' : '.length'),
                ),
                'خطأ إملائي في length',
                'Typo in length',
            );
        if (fam === 'java')
            upd(
                replaceMasked(
                    line,
                    m,
                    /(?<![\w.])string(?=\s+[A-Za-z_]\w*\s*(?:=|;|,|\)|\[))/g,
                    () => 'String',
                ),
                'في جافا نوع النص String بحرف كبير',
                'In Java the text type is String (capital S)',
            );
        return line === raw ? undefined : line;
    });
}

/* ------------------------------------------------------------------ */
/* phase 6: unterminated strings                                       */
/* ------------------------------------------------------------------ */

function phaseQuotes(code: string, fam: Family, add: AddFn): string {
    if (fam === 'other' || fam === 'rust') return code;
    const { bad } = mask(code, fam);
    if (!bad.length) return code;
    const edits: Edit[] = [];
    for (const idx of bad) {
        const q = code.charAt(idx);
        if (q === '`') continue;
        let end = code.indexOf('\n', idx);
        if (end < 0) end = code.length;
        const rest = code.slice(idx + 1, end);
        const tail = /[\s)\];,{:]*$/.exec(rest)?.[0] ?? '';
        const pos = end - tail.length;
        edits.push({ s: pos, e: pos, t: q });
        add(
            lineAt(code, idx),
            'error',
            `نص (string) مفتوح وما انغلق، أضفت علامة الإغلاق ${q}`,
            `Unclosed string literal, added the closing ${q}`,
        );
    }
    return applyEdits(code, edits);
}

/* ------------------------------------------------------------------ */
/* phase 7: missing ; (C-family) or missing : and indentation (Python) */
/* ------------------------------------------------------------------ */

const CTRL_START =
    /^(?:\}\s*)?(?:else\s+)?(?:if|for|foreach|while|switch|catch|using|lock|synchronized)\s*\(/;

function phaseSemicolons(code: string, fam: Family, add: AddFn): string {
    if (!['c', 'cpp', 'java', 'csharp'].includes(fam)) return code;
    const raw = code.split('\n');
    const msk = mask(code, fam).text.split('\n');
    const kinds: ('block' | 'init' | 'enum')[] = [];
    let depth = 0;
    let multiCtrl = false;
    let prevSig = '';
    let stmt = '';
    let prevBS = false;
    const nextCode = (i: number) => {
        for (let k = i + 1; k < msk.length; k++) {
            const x = (msk[k] ?? '').trim();
            if (x) return x;
        }
        return '';
    };
    for (let i = 0; i < msk.length; i++) {
        const ml = msk[i] ?? '';
        const t = ml.trim();
        const startDepth = depth;
        const startKind = kinds[kinds.length - 1];
        for (const ch of ml) {
            if (/\s/.test(ch)) {
                stmt += ' ';
                continue;
            }
            if (ch === '(' || ch === '[') depth++;
            else if (ch === ')' || ch === ']') depth = Math.max(0, depth - 1);
            if (ch === '{') {
                kinds.push(/\benum\b/.test(stmt) ? 'enum' : '=,({['.includes(prevSig) && prevSig ? 'init' : 'block');
                stmt = '';
            } else if (ch === '}') {
                kinds.pop();
                stmt = '';
            } else if (ch === ';') stmt = '';
            else stmt += ch;
            prevSig = ch;
        }
        const endKind = kinds[kinds.length - 1];
        const inMacro = prevBS;
        prevBS = (raw[i] ?? '').trimEnd().endsWith('\\');
        if (!t || inMacro) continue;
        if (t.startsWith('#') && fam !== 'java') continue;
        if (t.startsWith('@') || (fam === 'csharp' && t.startsWith('['))) continue;
        const endDepth = depth;
        const ctrl = CTRL_START.test(t);
        if (startDepth === 0 && endDepth > 0) {
            multiCtrl = ctrl;
            continue;
        }
        if (endDepth > 0) continue;
        if (startDepth > 0 && multiCtrl) {
            multiCtrl = false;
            continue;
        }
        if (startKind === 'init' || startKind === 'enum' || endKind === 'init' || endKind === 'enum') continue;
        if (!/[\w)\]"'`]$/.test(t) && !/(\+\+|--)$/.test(t)) continue;
        if (/^(?:\}\s*)?(?:else|do|try|finally)$/.test(t)) continue;
        if (ctrl && t.endsWith(')')) continue;
        if (/^(?:class|struct|enum|union|interface|namespace|template)\b/.test(t)) continue;
        const nt = nextCode(i);
        if (nt.startsWith('{')) continue;
        if (/^(?:[.,?:)\]%|^=<>]|\/|\*\s|&&?\s|&&|\+(?!\+)|-(?!-))/.test(nt)) continue;
        const p = ml.trimEnd().length;
        raw[i] = (raw[i] ?? '').slice(0, p) + ';' + (raw[i] ?? '').slice(p);
        add(
            i + 1,
            'error',
            'ناقص ; بنهاية السطر',
            'Missing ; at the end of the statement',
        );
    }
    return raw.join('\n');
}

const PY_BLOCK =
    /^(?:async\s+)?(?:if|elif|else|for|while|def|class|try|except|finally|with)\b/;

function hasTopColon(t: string): boolean {
    let depth = 0;
    for (let i = 0; i < t.length; i++) {
        const ch = t.charAt(i);
        if ('([{'.includes(ch)) depth++;
        else if (')]}'.includes(ch)) depth = Math.max(0, depth - 1);
        else if (ch === ':' && depth === 0 && t.charAt(i + 1) !== '=') return true;
    }
    return false;
}

function phasePyBlocks(code: string, add: AddFn): string {
    let lines = code.split('\n');
    let msk = mask(code, 'python').text.split('\n');

    // tabs -> 4 spaces in the leading whitespace
    let tabbed = false;
    lines = lines.map((l, i) => {
        if (!(msk[i] ?? '').trim()) return l;
        const lead = /^[ \t]+/.exec(l)?.[0] ?? '';
        if (!lead.includes('\t')) return l;
        if (!tabbed) {
            tabbed = true;
            add(i + 1, 'warning', 'تم استبدال Tab بـ 4 مسافات (خلط Tab والمسافات يسبب IndentationError)', 'Tabs were replaced with 4 spaces (mixing tabs and spaces causes IndentationError)');
        }
        return lead.replace(/\t/g, '    ') + l.slice(lead.length);
    });
    msk = mask(lines.join('\n'), 'python').text.split('\n');

    // missing colon after if / for / def ...
    let depth = 0;
    let prevBS = false;
    for (let i = 0; i < lines.length; i++) {
        const ml = msk[i] ?? '';
        const t = ml.trim();
        const startDepth = depth;
        for (const ch of ml) {
            if ('([{'.includes(ch)) depth++;
            else if (')]}'.includes(ch)) depth = Math.max(0, depth - 1);
        }
        const inCont = prevBS;
        prevBS = (lines[i] ?? '').trimEnd().endsWith('\\');
        if (!t || startDepth > 0 || depth > 0 || inCont) continue;
        if (!PY_BLOCK.test(t) || hasTopColon(t) || /[,\\]$/.test(t)) continue;
        const p = ml.trimEnd().length;
        lines[i] = (lines[i] ?? '').slice(0, p) + ':' + (lines[i] ?? '').slice(p);
        add(i + 1, 'error', 'ناقص : بنهاية السطر (if / for / def / while ...)', 'Missing : at the end of the line (if / for / def / while ...)');
    }
    msk = mask(lines.join('\n'), 'python').text.split('\n');

    // body of a block must be indented
    const indentOf = (s: string) => (/^ */.exec(s)?.[0] ?? '').length;
    const n = lines.length;
    for (let i = 0; i < n; i++) {
        const t = (msk[i] ?? '').trim();
        if (!t.endsWith(':') || !PY_BLOCK.test(t)) continue;
        let j = i + 1;
        while (j < n && !(msk[j] ?? '').trim()) j++;
        const ih = indentOf(lines[i] ?? '');
        if (j >= n) {
            lines.push(' '.repeat(ih + 4) + 'pass');
            msk.push('');
            add(i + 1, 'error', 'بعد النقطتين لازم سطر داخل البلوك، أضفت pass', 'The block has no body, added pass');
            break;
        }
        const ij = indentOf(lines[j] ?? '');
        if (ij > ih) continue;
        let k = j;
        let fixedCount = 0;
        while (k < n) {
            const tk = (msk[k] ?? '').trim();
            if ((lines[k] ?? '').trim() === '') break;
            if (tk) {
                if (indentOf(lines[k] ?? '') !== ij) break;
                if (k > j && PY_BLOCK.test(tk)) break;
            }
            lines[k] = ' '.repeat(ih + 4) + (lines[k] ?? '').trimStart();
            fixedCount++;
            k++;
        }
        if (fixedCount)
            add(j + 1, 'error', 'سطر داخل البلوك ناقصه المسافة البادئة (Indentation)', 'Block body is not indented');
    }
    return lines.join('\n');
}

/* ------------------------------------------------------------------ */
/* phase 8: brackets                                                   */
/* ------------------------------------------------------------------ */

function phaseBrackets(code: string, fam: Family, add: AddFn): string {
    if (fam === 'other') return code;
    const msk = mask(code, fam).text;
    const open: Record<string, string> = { ')': '(', ']': '[', '}': '{' };
    const closer: Record<string, string> = { '(': ')', '[': ']', '{': '}' };
    const stack: { ch: string; idx: number }[] = [];
    const unclosed: { ch: string; idx: number }[] = [];
    const strays: { ch: string; idx: number }[] = [];
    for (let i = 0; i < msk.length; i++) {
        const ch = msk.charAt(i);
        if (ch === '(' || ch === '[' || ch === '{') stack.push({ ch, idx: i });
        else if (ch === ')' || ch === ']' || ch === '}') {
            const want = open[ch];
            let k = stack.length - 1;
            while (k >= 0 && stack[k]?.ch !== want) {
                if (stack[k]?.ch === '{' && want !== '{') {
                    k = -1;
                    break;
                }
                k--;
            }
            if (k < 0) {
                strays.push({ ch, idx: i });
                continue;
            }
            for (let u = stack.length - 1; u > k; u--) {
                const x = stack[u];
                if (x) unclosed.push(x);
            }
            stack.length = k;
        }
    }
    unclosed.push(...stack);
    if (!unclosed.length && !strays.length) return code;

    const edits: Edit[] = [];
    let remainingStrays = 0;
    for (const s of strays) {
        const lineEnd = (() => {
            const j = msk.indexOf('\n', s.idx);
            return j < 0 ? msk.length : j;
        })();
        const rest = msk.slice(s.idx + 1, lineEnd);
        if ((s.ch === ')' || s.ch === ']') && /^\s*;?\s*$/.test(rest)) {
            edits.push({ s: s.idx, e: s.idx + 1, t: '' });
            add(lineAt(code, s.idx), 'error', `قوس زائد «${s.ch}» تم حذفه`, `Extra "${s.ch}" was removed`);
        } else {
            remainingStrays++;
            add(lineAt(code, s.idx), 'error', `قوس «${s.ch}» زائد أو بالمكان الغلط (يحتاج مراجعة يدوية)`, `Extra or misplaced "${s.ch}" (needs a manual check)`, false);
        }
    }
    const lineStarts: number[] = [0];
    for (let i = 0; i < code.length; i++) if (code.charCodeAt(i) === 10) lineStarts.push(i + 1);
    const lineIndex = (idx: number) => {
        let lo = 0;
        for (let k = 0; k < lineStarts.length; k++) if ((lineStarts[k] ?? 0) <= idx) lo = k;
        return lo;
    };
    const byLine = new Map<number, { ch: string; idx: number }[]>();
    const braces: { ch: string; idx: number }[] = [];
    for (const u of unclosed) {
        if (u.ch === '{') {
            braces.push(u);
            continue;
        }
        const li = lineIndex(u.idx);
        byLine.set(li, [...(byLine.get(li) ?? []), u]);
    }
    const canFix = remainingStrays === 0;
    for (const [li, list] of byLine) {
        const start = lineStarts[li] ?? 0;
        const end = code.indexOf('\n', start) < 0 ? code.length : code.indexOf('\n', start);
        const lineMsk = msk.slice(start, end);
        const trimmed = lineMsk.replace(/[\s;:{]*$/, '');
        const ends = /[,+\-*/%=&|<>?(\[]$/.test(trimmed);
        const sorted = [...list].sort((a, b) => b.idx - a.idx);
        if (!canFix || ends) {
            for (const u of sorted)
                add(li + 1, 'error', `قوس «${u.ch}» ما انغلق (يحتاج مراجعة يدوية)`, `"${u.ch}" is never closed (needs a manual check)`, false);
            continue;
        }
        const pos = start + trimmed.length;
        edits.push({ s: pos, e: pos, t: sorted.map((u) => closer[u.ch] ?? '').join('') });
        for (const u of sorted)
            add(li + 1, 'error', `قوس «${u.ch}» ما انغلق، أضفت «${closer[u.ch] ?? ''}»`, `"${u.ch}" was never closed, added "${closer[u.ch] ?? ''}"`);
    }
    let result = applyEdits(code, edits);
    if (canFix && braces.length) {
        const lines = code.split('\n');
        for (const b of [...braces].sort((a, c) => c.idx - a.idx)) {
            const li = lineIndex(b.idx);
            const ind = /^\s*/.exec(lines[li] ?? '')?.[0] ?? '';
            result += `\n${ind}}`;
            add(li + 1, 'error', 'قوس { ما انغلق، أضفت } بنهاية الكود', '{ was never closed, added } at the end of the code');
        }
    } else {
        for (const b of braces)
            add(lineAt(code, b.idx), 'error', 'قوس { ما انغلق (يحتاج مراجعة يدوية)', '{ is never closed (needs a manual check)', false);
    }
    return result;
}

/* ------------------------------------------------------------------ */
/* public: analyzeCode                                                 */
/* ------------------------------------------------------------------ */

export function analyzeCode(code: string, lang: string, ui: UiLang): AnalysisResult {
    const fam = normLang(lang);
    const t = say(ui);
    const issues: Issue[] = [];
    const add: AddFn = (line, severity, ar, en, fixed = true) =>
        issues.push({ line, severity, message: t(ar, en), fixed });
    const src = code.replace(/\r\n?/g, '\n');
    if (!src.trim()) return { fixed: code, changed: false, issues };
    let cur = src;
    if (fam === 'cpp') {
        const fix = cppMaxAlgorithmFix(cur);
        if (fix) {
            cur = applyLineFix(cur, fix);
            const call = CPP_MAX_INITIALIZER.exec(mask(cur, fam).text);
            add(
                call ? lineAt(cur, call.index) : fix.line,
                'error',
                'استخدام max مع قائمة قيم يحتاج #include <algorithm>، أضفته',
                'max with an initializer list needs #include <algorithm>; added it',
            );
        }
    }
    cur = phaseChars(cur, fam, add);
    cur = phasePre(cur, fam, add);
    cur = phaseTokens(cur, fam, add);
    cur = phaseMembers(cur, fam, add);
    cur = fam === 'python' ? phasePython(cur, add) : phaseCLike(cur, fam, add);
    cur = phaseQuotes(cur, fam, add);
    cur = fam === 'python' ? phasePyBlocks(cur, add) : phaseSemicolons(cur, fam, add);
    cur = phaseBrackets(cur, fam, add);
    issues.sort((a, b) => a.line - b.line);
    return { fixed: cur, changed: cur !== src, issues };
}

/* ------------------------------------------------------------------ */
/* suggestions                                                         */
/* ------------------------------------------------------------------ */

const SEV: Record<Severity, number> = { error: 0, warning: 1, info: 2 };
const C_LIKE: Family[] = ['c', 'cpp', 'java', 'csharp', 'js', 'php'];

function applyLineFix(code: string, fix: LineFix): string {
    const lines = code.split('\n');
    const at = fix.line - 1;
    if (lines[at] === fix.from) lines[at] = fix.to;
    else {
        const k = lines.indexOf(fix.from);
        if (k < 0) return code;
        lines[k] = fix.to;
    }
    return lines.join('\n');
}

export function applySuggestion(code: string, s: Suggestion): string {
    return s.fix ? applyLineFix(code, s.fix) : code;
}

export function getExecutionSuggestion(
    error: string,
    lang: string,
    ui: UiLang,
): Suggestion | null {
    const text = error.trim();
    if (
        !text ||
        /^(?:HTTP \d+|Judge0 error:|Execution service is busy|Execution timed out|Execution service unavailable|Unsupported language:|No .+ runtime on this Judge0 server)/i.test(text)
    ) {
        return null;
    }

    const diagnosticPattern =
        /\b(?:error|warning|fatal|exception|traceback|syntaxerror|typeerror|referenceerror|rangeerror|nameerror|valueerror|indentationerror|zerodivisionerror|keyerror|indexerror|attributeerror|importerror|modulenotfounderror|panic)\b|undefined reference|undefined:|undefined (?:variable|function|symbol)|not defined|not declared|cannot find|unresolved reference|not in scope|failed to compile|compilation failed|syntax error|type mismatch|segmentation fault|assertion failed/i;
    if (!diagnosticPattern.test(text)) return null;

    const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    const errorLinePattern =
        /\berror\b|\bfatal\b|\b(?:syntax|type|reference|range|name|value|indentation|zero.?division|key|index|attribute|import|module.?not.?found)error\b|exception|panic|undefined reference|undefined:|undefined (?:variable|function|symbol)|not defined|not declared|cannot find|unresolved reference|not in scope|segmentation fault|assertion failed|compilation failed/i;
    const warningLinePattern = /\bwarning\b/i;
    const diagnostic =
        lines.find((line) => errorLinePattern.test(line)) ??
        lines.find((line) => warningLinePattern.test(line)) ??
        lines[lines.length - 1] ??
        text;
    const locationPatterns = [
        /\bFile ["'][^"']+["'],\s*line\s+(\d+)/i,
        /-->\s+[^:\r\n]+:(\d+):\d+/,
        /<anonymous>:(\d+):\d+/,
        /\b[\w./-]+\.(?:c|cc|cpp|cxx|java|cs|go|rs|kt|swift|php|py|js|jsx|ts|tsx):(\d+)(?::\d+)?/i,
        /\b[\w./-]+\.cs\((\d+),\d+\)/i,
        /\((\d+):\d+\)/,
        /\bon line (\d+)\b/i,
    ];
    let line: number | undefined;
    const locationText =
        lang === 'javascript' || lang === 'typescript'
            ? text.replace(/javascript-worker\.js:\d+:\d+/g, '')
            : text;
    for (const pattern of locationPatterns) {
        const match = pattern.exec(locationText);
        const value = Number(match?.[1]);
        if (Number.isInteger(value) && value > 0) {
            line = value;
            break;
        }
    }

    const t = say(ui);
    let hint = t(
        'راجع السطر المحدد والسطر الذي قبله، ثم تحقق من صياغة الكود وأسماء المتغيرات والأنواع.',
        'Check the reported line and the one before it, then verify syntax, names, and value types.',
    );
    if (/no matching function|too many arguments|too few arguments|argument.*(?:type|count)|does not take \d+ arguments/i.test(text)) {
        hint = t(
            'تحقق من عدد الوسائط وأنواعها مقارنة بتعريف الدالة، ومن تضمين المكتبة المطلوبة.',
            'Check the argument count and types against the function signature, and include the required library.',
        );
    } else if (/undefined reference|undefined:|undefined (?:variable|function|symbol)|not defined|not declared|cannot find|unresolved reference|not in scope/i.test(text)) {
        hint = t(
            'تحقق من تهجئة الاسم، وأنه معرّف قبل الاستخدام، وأضف الاستيراد أو الترويسة المطلوبة.',
            'Check the spelling, define the name before use, and add any required import or header.',
        );
    } else if (/syntaxerror|expected\b|expected\b.*(?:;|:|,|\)|\})/i.test(text)) {
        hint = t(
            'راجع الصياغة قرب موضع الخطأ، فقد يكون السبب فاصلة منقوطة أو قوسًا ناقصًا في السطر السابق.',
            'Check syntax near the reported location; a missing semicolon or bracket on the previous line may be the cause.',
        );
    } else if (/typeerror|type mismatch|incompatible types|cannot convert|invalid conversion/i.test(text)) {
        hint = t(
            'تحقق من نوع القيمة التي تمررها أو تسندها، وحوّلها للنوع المتوقع عند الحاجة.',
            'Check the type of the value being passed or assigned, and convert it to the expected type if needed.',
        );
    }

    const warningOnly =
        warningLinePattern.test(diagnostic) &&
        !errorLinePattern.test(diagnostic);
    const compilation = /\berror\s*:|\berror\s+[A-Z]{0,3}\d+\b|\bfatal\b|cannot find|unresolved reference|undefined reference|undefined:|failed to compile|compilation failed|syntaxerror/i.test(diagnostic);

    return {
        id: 'execution-diagnostic',
        severity: warningOnly ? 'warning' : 'error',
        line,
        title: warningOnly
            ? t('تحذير من المترجم', 'Compiler warning')
            : compilation
              ? t('خطأ ترجمة', 'Compilation error')
              : t('خطأ أثناء التشغيل', 'Runtime error'),
        detail: `${diagnostic} — ${hint}`,
    };
}

export function getSuggestions(code: string, lang: string, ui: UiLang): Suggestion[] {
    if (!code.trim()) return [];
    const fam = normLang(lang);
    const t = say(ui);
    const src = code.replace(/\r\n?/g, '\n');
    const raw = src.split('\n');
    const msk = mask(src, fam).text.split('\n');
    const out: Suggestion[] = [];
    const ids = new Set<string>();
    const push = (s: Suggestion) => {
        const key = `${s.id}:${s.line ?? 0}`;
        if (ids.has(key) || out.length >= 60) return;
        ids.add(key);
        out.push(s);
    };
    const R = (i: number) => raw[i] ?? '';
    const M = (i: number) => msk[i] ?? '';
    const nonBlank = (i: number) => M(i).trim() !== '';
    const nextNonBlank = (i: number) => {
        for (let k = i + 1; k < msk.length; k++) if (nonBlank(k)) return k;
        return -1;
    };
    const indentOf = (s: string) => (/^[ \t]*/.exec(s)?.[0] ?? '').replace(/\t/g, '    ').length;
    const lineFix = (i: number, to: string): LineFix => ({ line: i + 1, from: R(i), to });

    const all = msk.join('\n');
    const counts = countWords(all);

    if (fam === 'cpp') {
        const fix = cppMaxAlgorithmFix(src);
        const call = CPP_MAX_INITIALIZER.exec(all);
        if (fix && call) {
            push({
                id: 'cpp-max-algorithm',
                severity: 'error',
                line: lineAt(src, call.index),
                title: t('ناقص #include <algorithm>', 'Missing #include <algorithm>'),
                detail: t(
                    'استخدام max({ ... }) يحتاج ترويسة <algorithm>. أضفها لتعمل الدالة.',
                    'max({ ... }) needs the <algorithm> header. Add it so this overload is available.',
                ),
                fix,
            });
        }
    }

    for (let i = 0; i < raw.length; i++) {
        const r = R(i);
        const m = M(i);
        const ln = i + 1;

        if (r.length > 110)
            push({
                id: 'long-line', severity: 'info', line: ln,
                title: t('سطر طويل جداً', 'Very long line'),
                detail: t('قسّم السطر إلى أكثر من سطر ليكون أسهل بالقراءة.', 'Split this line in two or more so it is easier to read.'),
            });

        if (/(?<![\w.])\d+(?:\.\d+)?\s*[/%]\s*0(?![\d.xX\w])/.test(m) || /\w\s*[/%]\s*0(?![\d.xX\w])/.test(m))
            push({
                id: 'div-zero', severity: 'warning', line: ln,
                title: t('قسمة على صفر', 'Division by zero'),
                detail: t('القسمة على 0 تسبب خطأ أو توقف البرنامج. تأكد أن المقسوم عليه ما يساوي صفر.', 'Dividing by 0 crashes the program or gives an error. Make sure the divisor is never zero.'),
            });

        if (C_LIKE.includes(fam)) {
            const am = /\b(?:if|while)\s*\(([^()]*?[^=!<>+\-*/%&|^:\s])\s*=\s*([^=][^()]*)\)/.exec(m);
            if (am) {
                const open = m.indexOf('(', am.index);
                const inner = m.slice(open + 1);
                const eq = open + 1 + (am[1] ?? '').length + inner.slice((am[1] ?? '').length).indexOf('=');
                push({
                    id: 'assign-in-cond', severity: 'warning', line: ln,
                    title: t('= داخل الشرط', 'Single = inside a condition'),
                    detail: t('= تخصّص قيمة، و == تقارن. غالباً تقصد ==.', '= assigns a value, == compares. You most likely meant ==.'),
                    fix: lineFix(i, r.slice(0, eq) + '=' + r.slice(eq)),
                });
            }
        }

        if (fam === 'js') {
            if (/(?<![=!<>])(?:==|!=)(?!=)/.test(m) && !/(?:==|!=)\s*(?:null|undefined)\b/.test(m)) {
                const to = replaceMasked(r, m, /(?<![=!<>])(==|!=)(?!=)/g, (x) => (x[1] ?? '') + '=');
                push({
                    id: 'js-eqeq', severity: 'info', line: ln,
                    title: t('استخدم === بدل ==', 'Prefer === over =='),
                    detail: t('=== تقارن القيمة والنوع معاً وتتجنب مفاجآت التحويل التلقائي.', '=== compares value and type and avoids surprising automatic conversions.'),
                    fix: lineFix(i, to),
                });
            }
            if (/^\s*var\s+/.test(m))
                push({
                    id: 'js-var', severity: 'info', line: ln,
                    title: t('استخدم let أو const بدل var', 'Use let or const instead of var'),
                    detail: t('const للقيم الثابتة و let للقيم المتغيرة. var قديمة وسلوكها مربك للمبتدئين.', 'const for values that never change, let for values that do. var is old and its scoping confuses beginners.'),
                    fix: lineFix(i, r.replace(/^(\s*)var\s+/, '$1let ')),
                });
        }

        if (fam === 'java') {
            const sm = /([A-Za-z_]\w*)\s*(==|!=)\s*("(?:[^"\\]|\\.)*")/.exec(r);
            if (sm && /[A-Za-z_]\w*\s*(?:==|!=)\s*"/.test(m.replace(/"\s*"/g, '""').replace(/"[^"]*"/g, '""'))) {
                const to = r.replace(
                    /([A-Za-z_]\w*)\s*(==|!=)\s*("(?:[^"\\]|\\.)*")/,
                    (_a, v: string, op: string, lit: string) => (op === '==' ? `${v}.equals(${lit})` : `!${v}.equals(${lit})`),
                );
                push({
                    id: 'java-str-eq', severity: 'warning', line: ln,
                    title: t('قارن النصوص بـ equals', 'Compare strings with equals'),
                    detail: t('في جافا == تقارن المكان بالذاكرة مو محتوى النص. استخدم .equals().', 'In Java == compares memory references, not text. Use .equals().'),
                    fix: lineFix(i, to),
                });
            }
        }

        if (fam === 'csharp') {
            const rm = /\b(int|double|float|long)\s+(\w+)\s*=\s*Console\.ReadLine\(\)\s*;/.exec(m);
            if (rm)
                push({
                    id: 'cs-readline', severity: 'error', line: ln,
                    title: t('ReadLine ترجع نص', 'ReadLine returns text'),
                    detail: t('لازم تحوّل النص لرقم باستخدام Parse.', 'You have to convert the text to a number with Parse.'),
                    fix: lineFix(i, r.replace(/=\s*Console\.ReadLine\(\)/, `= ${rm[1] ?? 'int'}.Parse(Console.ReadLine())`)),
                });
        }

        if (fam === 'c' || fam === 'cpp') {
            if (/\bvoid\s+main\b/.test(m))
                push({
                    id: 'void-main', severity: 'warning', line: ln,
                    title: t('main لازم ترجع int', 'main must return int'),
                    detail: t('الصيغة القياسية: int main() وتنتهي بـ return 0;', 'The standard form is int main() ending with return 0;'),
                    fix: lineFix(i, replaceMasked(r, m, /\bvoid\s+main\b/, () => 'int main')),
                });
            if (/\bgets\s*\(/.test(m))
                push({
                    id: 'gets', severity: 'warning', line: ln,
                    title: t('gets غير آمنة', 'gets is unsafe'),
                    detail: t('gets ممنوعة لأنها تسبب تجاوز الذاكرة. استخدم fgets أو getline.', 'gets was removed because it overflows memory. Use fgets or getline.'),
                });
            if (/\bsystem\s*\(\s*"pause"\s*\)/.test(r) && /\bsystem\s*\(/.test(m))
                push({
                    id: 'system-pause', severity: 'info', line: ln,
                    title: t('تجنّب system("pause")', 'Avoid system("pause")'),
                    detail: t('تعمل على ويندوز فقط وبطيئة. استخدم cin.get() أو getchar().', 'It only works on Windows and is slow. Use cin.get() or getchar().'),
                });
            const sc = /\bscanf\s*\(\s*"([^"]*)"\s*,\s*([^)]*)\)/.exec(r);
            if (sc && /\bscanf\s*\(/.test(m)) {
                const specs = [...(sc[1] ?? '').matchAll(/%[*0-9]*(?:ll|l|h)?([a-zA-Z])/g)].map((x) => x[1] ?? '');
                const args = (sc[2] ?? '').split(',').map((a) => a.trim());
                let changed = false;
                const next = args.map((a, k) => {
                    const sp = specs[k];
                    if (!sp || sp === 's' || sp === '[' || !/^[A-Za-z_]\w*$/.test(a)) return a;
                    if (new RegExp(`\\b${a}\\s*\\[`).test(all) || new RegExp(`\\*\\s*${a}\\b`).test(all)) return a;
                    changed = true;
                    return '&' + a;
                });
                if (changed)
                    push({
                        id: 'scanf-amp', severity: 'error', line: ln,
                        title: t('scanf تحتاج & قبل المتغير', 'scanf needs & before the variable'),
                        detail: t('بدون & البرنامج يكتب بعنوان غلط ويتعطل. مثال: scanf("%d", &x);', 'Without & the program writes to a wrong address and crashes. Example: scanf("%d", &x);'),
                        fix: lineFix(i, r.replace(sc[2] ?? '', next.join(', '))),
                    });
            }
            const dm = /\b(float|double)\s+\w+\s*=\s*([A-Za-z_]\w*)\s*\/\s*([A-Za-z_]\w*)\s*;/.exec(m);
            if (dm && new RegExp(`\\bint\\s+[^;]*\\b${dm[2] ?? '#'}\\b`).test(all) && new RegExp(`\\bint\\s+[^;]*\\b${dm[3] ?? '#'}\\b`).test(all))
                push({
                    id: 'int-div', severity: 'warning', line: ln,
                    title: t('قسمة أعداد صحيحة', 'Integer division'),
                    detail: t('قسمة int على int تحذف الكسر (7/2 = 3). حوّل أحدهما: (double)a / b.', 'int divided by int drops the fraction (7/2 = 3). Cast one side: (double)a / b.'),
                    fix: lineFix(i, r.replace(/=\s*([A-Za-z_]\w*)\s*\/\s*([A-Za-z_]\w*)/, `= (${dm[1] ?? 'double'})$1 / $2`)),
                });
            const um = /^\s*(?:unsigned\s+|signed\s+|long\s+|short\s+)*(?:int|float|double|char|long|short|bool)\s+([A-Za-z_]\w*)\s*;/.exec(m);
            if (um) {
                const v = um[1] ?? '';
                const re = new RegExp(`(^|[^\\w.])${v}\\b`);
                for (let k = i + 1; k < msk.length; k++) {
                    if (!re.test(M(k))) continue;
                    const okInit = new RegExp(`(^|[^\\w.])${v}\\s*=(?!=)|>>\\s*${v}\\b|&\\s*${v}\\b|\\bfor\\s*\\(\\s*${v}\\s*=`).test(M(k));
                    if (!okInit)
                        push({
                            id: 'uninit', severity: 'warning', line: k + 1,
                            title: t(`«${v}» تُستخدم قبل ما تاخذ قيمة`, `"${v}" is used before it has a value`),
                            detail: t('المتغير اللي ما انعطى قيمة يحتوي قيمة عشوائية. ابدأه بقيمة: int x = 0;', 'A variable with no value holds garbage. Give it a start value: int x = 0;'),
                        });
                    break;
                }
            }
            const fm = /\bfor\s*\(\s*(?:int\s+)?(\w+)\s*=\s*[^;]*;\s*\1\s*<=\s*([A-Za-z_]\w*)\s*;/.exec(m);
            if (fm) {
                const v = fm[1] ?? '';
                let uses = false;
                for (let k = i; k < Math.min(msk.length, i + 5); k++)
                    if (new RegExp(`\\[\\s*${v}\\s*\\]`).test(M(k))) uses = true;
                if (uses)
                    push({
                        id: 'off-by-one', severity: 'warning', line: ln,
                        title: t('احتمال خطأ بالحد الأخير (off-by-one)', 'Possible off-by-one'),
                        detail: t('المصفوفات تبدأ من 0 وآخر عنصر رقمه الحجم - 1. استخدم < بدل <= إذا الحجم هو العدد.', 'Arrays start at 0 and the last index is size - 1. Use < instead of <= when the bound is the size.'),
                        fix: lineFix(i, replaceMasked(r, m, /<=/, () => '<')),
                    });
            }
        }

        if (fam === 'python') {
            if (/(?:==|!=)\s*None\b/.test(m))
                push({
                    id: 'py-none', severity: 'info', line: ln,
                    title: t('قارن مع None بـ is', 'Compare with None using is'),
                    detail: t('الصيغة المقبولة: x is None أو x is not None.', 'The accepted form is x is None or x is not None.'),
                    fix: lineFix(i, replaceMasked(r, m, /(==|!=)\s*None\b/g, (x) => (x[1] === '==' ? 'is None' : 'is not None'))),
                });
            if (/\b\w+\s*==\s*(?:True|False)\b/.test(m))
                push({
                    id: 'py-bool', severity: 'info', line: ln,
                    title: t('لا تقارن مع True / False', 'Do not compare with True / False'),
                    detail: t('اكتب if x: بدل if x == True: و if not x: بدل == False.', 'Write if x: instead of if x == True: and if not x: instead of == False.'),
                    fix: lineFix(i, replaceMasked(r, m, /\b(\w+)\s*==\s*(True|False)\b/g, (x) => (x[2] === 'True' ? (x[1] ?? '') : `not ${x[1] ?? ''}`))),
                });
            if (/^\s*except\s*:/.test(m))
                push({
                    id: 'py-except', severity: 'info', line: ln,
                    title: t('except بدون نوع', 'Bare except'),
                    detail: t('تلتقط كل شيء حتى Ctrl+C. حدّد النوع: except ValueError: أو على الأقل except Exception:', 'It catches everything, even Ctrl+C. Name the error: except ValueError: or at least except Exception:'),
                    fix: lineFix(i, r.replace(/except\s*:/, 'except Exception:')),
                });
            if (/\bdef\s+\w+\s*\([^)]*=\s*(?:\[\]|\{\}|set\(\))/.test(m))
                push({
                    id: 'py-mutable-default', severity: 'warning', line: ln,
                    title: t('قيمة افتراضية قابلة للتعديل', 'Mutable default argument'),
                    detail: t('القائمة الافتراضية [] تُشارك بين كل استدعاءات الدالة. استخدم None وأنشئها داخل الدالة.', 'A default [] is shared between every call. Use None and create it inside the function.'),
                });
            if (/^\s*\w+\s*=\s*open\s*\(/.test(m))
                push({
                    id: 'py-open', severity: 'info', line: ln,
                    title: t('استخدم with مع open', 'Use with when opening files'),
                    detail: t('with open(...) as f: يغلق الملف تلقائياً حتى لو صار خطأ.', 'with open(...) as f: closes the file automatically, even after an error.'),
                });
            const rl = /\bfor\s+(\w+)\s+in\s+range\s*\(\s*len\s*\(\s*(\w+)\s*\)\s*\)/.exec(m);
            if (rl)
                push({
                    id: 'py-range-len', severity: 'info', line: ln,
                    title: t('استخدم enumerate', 'Use enumerate'),
                    detail: t(`بدل range(len(${rl[2]})) اكتب: for ${rl[1]}, item in enumerate(${rl[2]}):`, `Instead of range(len(${rl[2]})) write: for ${rl[1]}, item in enumerate(${rl[2]}):`),
                });
            const im = /^(\s*)(\w+)\s*=\s*input\s*\(/.exec(m);
            if (im) {
                const v = im[2] ?? '';
                const arith = new RegExp(`\\b${v}\\b\\s*(?:[-*/%]|[<>]=?)\\s*[\\d(]|[\\d)]\\s*(?:[-*/%+<>])\\s*\\b${v}\\b`);
                const converted = new RegExp(`(?:int|float)\\s*\\(\\s*${v}\\b`);
                if (msk.some((x, k) => k !== i && arith.test(x)) && !msk.some((x) => converted.test(x))) {
                    const at = m.indexOf('input');
                    let depth = 0;
                    let end = -1;
                    for (let k = m.indexOf('(', at); k < m.length; k++) {
                        if (m.charAt(k) === '(') depth++;
                        else if (m.charAt(k) === ')' && --depth === 0) {
                            end = k;
                            break;
                        }
                    }
                    push({
                        id: 'py-input-num', severity: 'warning', line: ln,
                        title: t(`input ترجع نص، و«${v}» تُستخدم كرقم`, `input returns text, but "${v}" is used as a number`),
                        detail: t('حوّلها: x = int(input(...)) أو float(input(...)).', 'Convert it: x = int(input(...)) or float(input(...)).'),
                        fix: end > 0 ? lineFix(i, r.slice(0, at) + 'int(' + r.slice(at, end + 1) + ')' + r.slice(end + 1)) : undefined,
                    });
                }
            }
        }
    }

    /* unused variables */
    const declRe =
        fam === 'python'
            ? /^\s*([A-Za-z_]\w*)\s*=(?!=)/
            : fam === 'js'
                ? /^\s*(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?:=|;)/
                : /^\s*(?:const\s+|static\s+|final\s+|unsigned\s+|signed\s+|long\s+|short\s+)*(?:int|float|double|char|bool|boolean|byte|long|short|String|string|auto|var)\s+([A-Za-z_]\w*)\s*(?:=|;|\[)/;
    if (fam !== 'other' && fam !== 'rust' && fam !== 'go' && fam !== 'php') {
        for (let i = 0; i < msk.length; i++) {
            const dm = declRe.exec(M(i));
            const v = dm?.[1];
            if (!v || v === '_' || v.startsWith('_') || v === 'args') continue;
            if ((counts.get(v) ?? 0) === 1)
                push({
                    id: 'unused', severity: 'info', line: i + 1,
                    title: t(`المتغير «${v}» ما يُستخدم`, `Variable "${v}" is never used`),
                    detail: t('احذفه أو استخدمه. المتغيرات الزائدة تخلّي الكود أصعب بالقراءة.', 'Remove it or use it. Unused variables make code harder to read.'),
                });
        }
    }

    /* unreachable code after return */
    for (let i = 0; i < msk.length; i++) {
        const tt = M(i).trim();
        if (!/^(?:return\b|break\s*;|continue\s*;|raise\b)/.test(tt)) continue;
        const j = nextNonBlank(i);
        if (j < 0) continue;
        const nx = M(j).trim();
        if (/^(?:\}|case\b|default\b|else\b|elif\b|except\b|finally\b|#)/.test(nx)) continue;
        if (indentOf(R(i)) !== indentOf(R(j))) continue;
        const p = i > 0 ? msk.slice(0, i).reverse().find((x) => x.trim()) ?? '' : '';
        if ((CTRL_START.test(p.trim()) && p.trim().endsWith(')')) || /^(?:else|if\b.*:|elif\b.*:|else:)\s*$/.test(p.trim())) continue;
        push({
            id: 'unreachable', severity: 'warning', line: j + 1,
            title: t('كود بعد return ما يشتغل أبداً', 'Code after return never runs'),
            detail: t('أي سطر بعد return / break / continue بنفس البلوك يتجاهله البرنامج.', 'Anything after return / break / continue in the same block is ignored.'),
        });
    }

    /* infinite loops */
    for (let i = 0; i < msk.length; i++) {
        if (!/\bwhile\s*\(\s*(?:true|1)\s*\)|\bwhile\s+True\s*:|\bfor\s*\(\s*;\s*;\s*\)/.test(M(i))) continue;
        if (!/\b(?:break|return|exit|raise|throw|goto|quit)\b|sys\.exit|System\.exit/.test(msk.slice(i + 1).join('\n')))
            push({
                id: 'infinite', severity: 'warning', line: i + 1,
                title: t('حلقة ما تنتهي', 'Loop that never ends'),
                detail: t('ما لقيت break أو return بعد هذي الحلقة. تأكد إن فيه شرط يوقفها.', 'No break or return follows this loop. Make sure something stops it.'),
            });
    }

    /* switch fall-through */
    if (['c', 'cpp', 'java', 'csharp', 'js'].includes(fam)) {
        for (let i = 0; i < msk.length; i++) {
            if (!/^\s*(?:case\b[^:]*:|default\s*:)/.test(M(i))) continue;
            let depth = 0;
            let last = -1;
            let stmts = 0;
            let exit = false;
            let boundaryCase = false;
            const after = M(i).replace(/^\s*(?:case\b[^:]*:|default\s*:)/, '').trim();
            if (after) {
                stmts++;
                last = i;
                if (/\b(?:break|return|continue|throw|goto)\b/.test(after)) exit = true;
            }
            for (let k = i + 1; k < msk.length; k++) {
                const x = M(k);
                if (!x.trim()) continue;
                if (depth === 0 && /^\s*(?:case\b[^:]*:|default\s*:)/.test(x)) {
                    boundaryCase = true;
                    break;
                }
                for (const ch of x) {
                    if (ch === '{') depth++;
                    else if (ch === '}') depth--;
                }
                if (depth < 0) break;
                stmts++;
                last = k;
                if (/\b(?:break|return|continue|throw|goto)\b/.test(x)) exit = true;
            }
            if (boundaryCase && stmts > 0 && !exit && last >= 0)
                push({
                    id: 'fallthrough', severity: 'warning', line: i + 1,
                    title: t('case بدون break', 'case without break'),
                    detail: t('بدون break البرنامج يكمل وينفذ الـ case اللي بعده. أضف break; إذا ما تقصد ذلك.', 'Without break the program keeps running into the next case. Add break; unless that is intended.'),
                    fix: lineFix(last, R(last) + '\n' + (/^\s*/.exec(R(last))?.[0] ?? '') + 'break;'),
                });
        }
    }

    if (fam === 'cpp' && /\bnew\b/.test(all) && !/\bdelete\b|unique_ptr|shared_ptr|make_unique|make_shared/.test(all)) {
        const i = msk.findIndex((x) => /\bnew\b/.test(x));
        push({
            id: 'leak', severity: 'warning', line: i + 1,
            title: t('new بدون delete', 'new without delete'),
            detail: t('كل new لازم له delete، أو استخدم std::unique_ptr / std::vector وتنحذف تلقائياً.', 'Every new needs a delete, or use std::unique_ptr / std::vector which clean up by themselves.'),
        });
    }

    /* nesting depth */
    {
        const unit = Math.max(
            2,
            Math.min(4, ...raw.map((x, k) => (nonBlank(k) ? indentOf(x) : 99)).filter((x) => x > 0 && x < 99), 4),
        );
        for (let i = 0; i < raw.length; i++) {
            if (nonBlank(i) && Math.floor(indentOf(R(i)) / unit) >= 5) {
                push({
                    id: 'deep', severity: 'info', line: i + 1,
                    title: t('تداخل كثير (5 مستويات)', 'Deep nesting (5 levels)'),
                    detail: t('قسّم الكود إلى دوال أو استخدم return مبكر لتقليل التداخل.', 'Split the code into functions or return early to reduce nesting.'),
                });
                break;
            }
        }
    }

    /* comments */
    {
        const lines = raw.filter((_, k) => nonBlank(k)).length;
        const hasComment = raw.some((x, k) => (x.trim() && !M(k).trim()) || (nonBlank(k) && x.trimEnd().length > M(k).trimEnd().length));
        if (lines >= 12 && !hasComment)
            push({
                id: 'no-comments', severity: 'info',
                title: t('أضف تعليقات', 'Add comments'),
                detail: t(fam === 'python' ? 'اكتب تعليقاً بـ # فوق الأجزاء المهمة لتشرح الفكرة.' : 'اكتب تعليقاً بـ // فوق الأجزاء المهمة لتشرح الفكرة.', fam === 'python' ? 'Write a # comment above the important parts to explain the idea.' : 'Write a // comment above the important parts to explain the idea.'),
            });
    }

    return out.sort((a, b) => SEV[a.severity] - SEV[b.severity] || (a.line ?? 0) - (b.line ?? 0)).slice(0, 30);
}

/* ------------------------------------------------------------------ */
/* starter tips                                                        */
/* ------------------------------------------------------------------ */

export function getTips(lang: string, ui: UiLang): Tip[] {
    const fam = normLang(lang);
    const t = say(ui);
    const common: Tip[] = [
        { title: t('اختبر كودك على أجزاء صغيرة', 'Test your code in small pieces'), detail: t('اكتب جزء صغير، شغّله، تأكد إنه يشتغل، وبعدين كمّل. الأخطاء تنكشف أسرع.', 'Write a small piece, run it, check it works, then continue. Mistakes show up faster.') },
        { title: t('أسماء واضحة للمتغيرات', 'Use clear variable names'), detail: t('totalPrice أحسن من x1. بعد أسبوع أنت نفسك ما راح تتذكر شنو x1.', 'totalPrice beats x1. A week later even you will not remember what x1 was.') },
    ];
    const byFam: Partial<Record<Family, Tip[]>> = {
        python: [
            { title: t('المسافة البادئة هي البلوك', 'Indentation is the block'), detail: t('بعد if / for / def اكتب : وانزل سطر بـ 4 مسافات. كل السطور بنفس البلوك لازم بنفس المسافة.', 'After if / for / def write : and indent the next line by 4 spaces. Every line in a block needs the same indent.') },
            { title: t('input ترجع نص دائماً', 'input always returns text'), detail: t('للأرقام اكتب int(input("...")) أو float(input("...")).', 'For numbers write int(input("...")) or float(input("...")).') },
            { title: t('استخدم f-string للطباعة', 'Use f-strings to print'), detail: t('print(f"Hello {name}") أسهل من الجمع بـ +.', 'print(f"Hello {name}") is easier than joining with +.') },
        ],
        cpp: [
            { title: t('كل جملة تنتهي بـ ;', 'Every statement ends with ;'), detail: t('نسيان ; أكثر خطأ عند المبتدئين، والخطأ يظهر غالباً بالسطر اللي بعده.', 'A missing ; is the most common beginner error, and the compiler often reports it on the next line.') },
            { title: t('= للتخصيص و == للمقارنة', '= assigns, == compares'), detail: t('if (x == 5) صح، و if (x = 5) يغيّر x ويكون الشرط دائماً صحيح.', 'if (x == 5) is right; if (x = 5) overwrites x and is always true.') },
            { title: t('اتجاه cin و cout', 'Direction of cin and cout'), detail: t('cin >> x لقراءة، و cout << x للطباعة. الأسهم تشير لوين تروح البيانات.', 'cin >> x reads, cout << x prints. The arrows point to where the data goes.') },
            { title: t('المصفوفات تبدأ من 0', 'Arrays start at 0'), detail: t('مصفوفة حجمها 5 عناصرها من [0] لـ [4].', 'An array of size 5 has indexes [0] to [4].') },
        ],
        c: [
            { title: t('كل جملة تنتهي بـ ;', 'Every statement ends with ;'), detail: t('نسيان ; أكثر خطأ عند المبتدئين.', 'A missing ; is the most common beginner error.') },
            { title: t('scanf تحتاج &', 'scanf needs &'), detail: t('scanf("%d", &x); بدون & البرنامج يتعطل.', 'scanf("%d", &x); without & the program crashes.') },
            { title: t('= للتخصيص و == للمقارنة', '= assigns, == compares'), detail: t('if (x == 5) صح.', 'if (x == 5) is the right one.') },
        ],
        js: [
            { title: t('const أولاً ثم let', 'const first, then let'), detail: t('استخدم const للقيم اللي ما تتغير و let للمتغيرة وتجنب var.', 'Use const for values that never change, let for the ones that do, and avoid var.') },
            { title: t('=== بدل ==', '=== instead of =='), detail: t('=== تقارن القيمة والنوع.', '=== compares value and type.') },
            { title: t('console.log أفضل صديق', 'console.log is your best friend'), detail: t('اطبع القيم وسط الكود لتشوف شنو يصير فعلاً.', 'Print values in the middle of your code to see what really happens.') },
        ],
        java: [
            { title: t('اسم الكلاس = اسم الملف', 'Class name = file name'), detail: t('كلاس public اسمه Main لازم يكون بملف Main.java.', 'A public class called Main must live in Main.java.') },
            { title: t('قارن النصوص بـ equals', 'Compare strings with equals'), detail: t('s.equals("abc") وليس s == "abc".', 's.equals("abc"), not s == "abc".') },
            { title: t('كل جملة تنتهي بـ ;', 'Every statement ends with ;'), detail: t('وكلمة String بحرف S كبير.', 'And String has a capital S.') },
        ],
        csharp: [
            { title: t('Console.ReadLine ترجع نص', 'Console.ReadLine returns text'), detail: t('للأرقام: int.Parse(Console.ReadLine()).', 'For numbers: int.Parse(Console.ReadLine()).') },
            { title: t('كل جملة تنتهي بـ ;', 'Every statement ends with ;'), detail: t('وC# تفرّق بين الحروف الكبيرة والصغيرة: WriteLine مو writeline.', 'And C# is case-sensitive: WriteLine, not writeline.') },
        ],
    };
    return [...(byFam[fam] ?? []), ...common];
}