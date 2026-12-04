import type { LangId } from '../data/languages';

/**
 * Local, rule-based converter for SMALL and SIMPLE snippets (no AI, no network).
 *
 * Pipeline:  source text -> tokens -> AST (small shared IR) -> target code.
 *   Sources : Python, JavaScript, TypeScript
 *   Targets : Python, JavaScript, TypeScript, Ruby, PHP,
 *             Java, C#, C++, Go, Kotlin, Swift, Rust
 *
 * It tracks simple types (so `+` on strings becomes `.` in PHP, `/` is a real
 * division in typed languages, Java gets `.equals`, ...), infers parameter types
 * for typed targets from the first call, hoists variables that Python scopes
 * differently from block-scoped languages, and adds notes where semantics differ.
 *
 * If anything looks unsupported or ambiguous it returns null so the caller falls
 * back to the AI translator. It never guesses.
 */

export type Note = { en: string; ar: string };
export type LocalResult = { code: string; notes?: Note[] };

type Ty = 'int' | 'float' | 'str' | 'bool' | 'null' | 'list' | 'dict' | 'any';
type Src = 'python' | 'javascript' | 'typescript';
type Tg =
    | 'python'
    | 'javascript'
    | 'typescript'
    | 'ruby'
    | 'php'
    | 'java'
    | 'csharp'
    | 'cpp'
    | 'go'
    | 'kotlin'
    | 'swift'
    | 'rust';

const SOURCES: Src[] = ['python', 'javascript', 'typescript'];
const TARGETS: Tg[] = [
    'python',
    'javascript',
    'typescript',
    'ruby',
    'php',
    'java',
    'csharp',
    'cpp',
    'go',
    'kotlin',
    'swift',
    'rust',
];
const ALIAS: Record<string, string> = {
    py: 'python',
    python3: 'python',
    js: 'javascript',
    node: 'javascript',
    ts: 'typescript',
    'c#': 'csharp',
    cs: 'csharp',
    'c++': 'cpp',
    golang: 'go',
    rb: 'ruby',
    kt: 'kotlin',
    rs: 'rust',
};
const norm = (id: string) => {
    const k = id.toLowerCase().replace(/\s+/g, '');
    return ALIAS[k] ?? k;
};

export const SIMPLE_SOURCES: readonly string[] = SOURCES;
export const SIMPLE_TARGETS: readonly string[] = TARGETS;
export function localSupports(from: LangId | string, to: LangId | string) {
    const f = norm(from);
    const t = norm(to);
    return f !== t && SOURCES.includes(f as Src) && TARGETS.includes(t as Tg);
}

const MAX_LINES = 60;
const MAX_CHARS = 3000;

class Bail extends Error { }
const bail = (why = ''): never => {
    throw new Bail(why);
};

/* ================================================================== */
/* AST                                                                 */
/* ================================================================== */
type BinOp =
    | '+'
    | '-'
    | '*'
    | '/'
    | '//'
    | '%'
    | '**'
    | '=='
    | '!='
    | '<'
    | '>'
    | '<='
    | '>='
    | 'and'
    | 'or'
    | 'in'
    | 'notin';
const CMP = new Set<BinOp>(['==', '!=', '<', '>', '<=', '>=']);

type E =
    | { k: 'num'; v: string; f: boolean }
    | { k: 'str'; v: string }
    | { k: 'tpl'; parts: (string | E)[] }
    | { k: 'bool'; v: boolean }
    | { k: 'null' }
    | { k: 'name'; v: string }
    | { k: 'list'; items: E[] }
    | { k: 'dict'; items: [E, E][] }
    | { k: 'un'; op: '-' | '+' | 'not'; e: E }
    | { k: 'bin'; op: BinOp; l: E; r: E }
    | { k: 'cond'; c: E; a: E; b: E }
    | { k: 'call'; fn: string; args: E[]; b: boolean }
    | { k: 'meth'; m: string; o: E; args: E[] }
    | { k: 'idx'; o: E; i: E };

type Param = { n: string; t: Ty | null };
type AugOp = '+' | '-' | '*' | '/' | '//' | '%' | '**';
type S0 =
    | { k: 'assign'; n: string; e: E; t?: Ty | null }
    | { k: 'aug'; n: string; op: AugOp; e: E }
    | { k: 'expr'; e: E }
    | { k: 'if'; c: E; then: S[]; els: S[] | null; elif?: boolean }
    | { k: 'while'; c: E; body: S[] }
    | { k: 'range'; v: string; a: E; b: E; step: number; body: S[] }
    | { k: 'each'; v: string; it: E; body: S[] }
    | { k: 'func'; n: string; ps: Param[]; ret: Ty | null; body: S[] }
    | { k: 'ret'; e: E | null }
    | { k: 'brk' }
    | { k: 'cont' }
    | { k: 'pass' }
    | { k: 'cmt'; text: string }
    | { k: 'blank' };
type S = S0 & { tc?: string };

const numE = (n: number): E =>
    n < 0
        ? { k: 'un', op: '-', e: { k: 'num', v: String(-n), f: false } }
        : { k: 'num', v: String(n), f: false };
const lit = (e: E): number | null => {
    if (e.k === 'num' && !e.f) return Number(e.v);
    if (e.k === 'un' && e.op === '-' && e.e.k === 'num' && !e.e.f)
        return -Number(e.e.v);
    return null;
};
const addE = (e: E, n: number): E => {
    const l = lit(e);
    return l !== null
        ? numE(l + n)
        : { k: 'bin', op: n > 0 ? '+' : '-', l: e, r: numE(Math.abs(n)) };
};
const isCode = (s: S) => s.k !== 'blank' && s.k !== 'cmt';

function forNames(e: E, f: (n: string) => void): void {
    switch (e.k) {
        case 'name':
            f(e.v);
            break;
        case 'tpl':
            e.parts.forEach((p) => typeof p !== 'string' && forNames(p, f));
            break;
        case 'list':
            e.items.forEach((x) => forNames(x, f));
            break;
        case 'dict':
            e.items.forEach(([a, b]) => {
                forNames(a, f);
                forNames(b, f);
            });
            break;
        case 'un':
            forNames(e.e, f);
            break;
        case 'bin':
            forNames(e.l, f);
            forNames(e.r, f);
            break;
        case 'cond':
            forNames(e.c, f);
            forNames(e.a, f);
            forNames(e.b, f);
            break;
        case 'call':
            e.args.forEach((x) => forNames(x, f));
            break;
        case 'meth':
            forNames(e.o, f);
            e.args.forEach((x) => forNames(x, f));
            break;
        case 'idx':
            forNames(e.o, f);
            forNames(e.i, f);
            break;
        default:
            break;
    }
}

/* ================================================================== */
/* Tokenizer                                                           */
/* ================================================================== */
type Tok = {
    t: 'num' | 'str' | 'tpl' | 'id' | 'op' | 'cmt';
    v: string;
    nl: boolean; // newline before it
    bl: boolean; // blank line before it
    f?: boolean; // float literal
    parts?: (string | { src: string })[];
};

const ESC: Record<string, string> = {
    n: '\n',
    t: '\t',
    r: '\r',
    '\\': '\\',
    "'": "'",
    '"': '"',
    '0': '\0',
    '`': '`',
    $: '$',
};
function decode(raw: string): string {
    let out = '';
    for (let i = 0; i < raw.length; i++) {
        if (raw[i] !== '\\') {
            out += raw[i];
            continue;
        }
        const n = raw[++i];
        if (n === undefined || !(n in ESC)) bail('escape');
        out += ESC[n];
    }
    return out;
}

function splitTpl(
    raw: string,
    py: boolean,
): (string | { src: string })[] {
    const parts: (string | { src: string })[] = [];
    let text = '';
    const flush = () => {
        if (text) {
            parts.push(decode(text));
            text = '';
        }
    };
    for (let i = 0; i < raw.length; i++) {
        const c = raw[i];
        if (c === '\\') {
            text += c + (raw[++i] ?? '');
            continue;
        }
        if (py) {
            if (c === '{' && raw[i + 1] === '{') {
                text += '{';
                i++;
                continue;
            }
            if (c === '}' && raw[i + 1] === '}') {
                text += '}';
                i++;
                continue;
            }
            if (c === '}') bail('lone brace');
            if (c !== '{') {
                text += c;
                continue;
            }
        } else if (!(c === '$' && raw[i + 1] === '{')) {
            text += c;
            continue;
        }
        const start = i + (py ? 1 : 2);
        let j = start;
        let depth = 1;
        let q = '';
        for (; j < raw.length; j++) {
            const d = raw[j];
            if (q) {
                if (d === '\\') j++;
                else if (d === q) q = '';
                continue;
            }
            if (d === '"' || d === "'" || d === '`') q = d;
            else if (d === '{') depth++;
            else if (d === '}' && --depth === 0) break;
        }
        if (j >= raw.length) bail('unterminated expression');
        const src = raw.slice(start, j).trim();
        if (!src) bail('empty expression');
        if (py) {
            const bare = src.replace(/(["'])(?:\\.|(?!\1).)*\1/g, '');
            if (/[:=]\s*$/.test(bare) || bare.includes(':') || /![rsa]\b/.test(bare))
                bail('format spec');
        }
        flush();
        parts.push({ src });
        i = j;
    }
    flush();
    return parts;
}

const OPS3 = ['===', '!==', '**=', '//=', '...'];
const OPS2 = [
    '==',
    '!=',
    '<=',
    '>=',
    '&&',
    '||',
    '**',
    '//',
    '+=',
    '-=',
    '*=',
    '/=',
    '%=',
    '++',
    '--',
    '=>',
    '->',
    '??',
    '?.',
];

function tokenize(src: string, py: boolean): Tok[] {
    const toks: Tok[] = [];
    let nls = 0;
    const push = (t: Tok['t'], v: string, x: Partial<Tok> = {}) => {
        toks.push({ t, v, nl: nls > 0, bl: nls > 1, ...x });
        nls = 0;
    };
    for (let i = 0; i < src.length;) {
        if (src[i] === '\n') {
            nls++;
            i++;
            continue;
        }
        if (src[i] === ' ' || src[i] === '\t' || src[i] === '\r') {
            i++;
            continue;
        }
        if (py ? src[i] === '#' : src.startsWith('//', i)) {
            let j = src.indexOf('\n', i);
            if (j < 0) j = src.length;
            push('cmt', src.slice(i + (py ? 1 : 2), j).trimEnd());
            i = j;
            continue;
        }
        if (!py && src.startsWith('/*', i)) bail('block comment');

        let isF = false;
        if (py && /^[fF]["']/.test(src.slice(i, i + 2))) {
            isF = true;
            i++;
        } else if (py && /^(?:[rRbBuU]|[rR][bB]|[bB][rR])["']/.test(src.slice(i, i + 3)))
            bail('string prefix');
        const c = src[i];

        if (c === '"' || c === "'" || (!py && c === '`')) {
            if (src.startsWith(c.repeat(3), i)) bail('triple quote');
            let j = i + 1;
            while (j < src.length && src[j] !== c) {
                if (src[j] === '\n') bail('multi-line string');
                j += src[j] === '\\' ? 2 : 1;
            }
            if (j >= src.length) bail('unterminated string');
            const raw = src.slice(i + 1, j);
            if (isF || c === '`') push('tpl', '', { parts: splitTpl(raw, py) });
            else push('str', decode(raw));
            i = j + 1;
            continue;
        }

        const num = /^(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?/.exec(src.slice(i));
        if (num) {
            const raw = num[0];
            if (/^[A-Za-z_$]/.test(src[i + raw.length] ?? '')) bail('number suffix');
            push('num', raw, { f: /[.eE]/.test(raw) });
            i += raw.length;
            continue;
        }

        const id = /^[A-Za-z_$][\w$]*/.exec(src.slice(i));
        if (id) {
            push('id', id[0]);
            i += id[0].length;
            continue;
        }

        const three = src.slice(i, i + 3);
        const two = src.slice(i, i + 2);
        if (OPS3.includes(three)) {
            push('op', three);
            i += 3;
        } else if (OPS2.includes(two)) {
            push('op', two);
            i += 2;
        } else if ('+-*/%<>=!?:,.()[]{};'.includes(c)) {
            push('op', c);
            i++;
        } else bail('character ' + c);
    }
    return toks;
}

/* ================================================================== */
/* Parser (expressions)                                                */
/* ================================================================== */
const KW_PY = new Set([
    'lambda', 'yield', 'await', 'async', 'del', 'global', 'nonlocal', 'class',
    'import', 'from', 'with', 'try', 'except', 'finally', 'raise', 'assert',
    'is', 'in', 'self', 'elif', 'else', 'def', 'if', 'while', 'for', 'return',
    'pass', 'break', 'continue', '__name__',
]);
const KW_JS = new Set([
    'new', 'typeof', 'instanceof', 'delete', 'void', 'this', 'function', 'class',
    'await', 'async', 'yield', 'super', 'import', 'export', 'switch', 'case',
    'try', 'catch', 'finally', 'throw', 'default', 'do', 'with', 'debugger',
    'var', 'let', 'const', 'of', 'in', 'if', 'else', 'while', 'for', 'return',
    'break', 'continue',
]);
const BADCALL = new Set([
    'input', 'open', 'sorted', 'reversed', 'enumerate', 'zip', 'map', 'filter',
    'list', 'dict', 'set', 'tuple', 'sum', 'round', 'isinstance', 'type',
    'super', 'range', 'setTimeout', 'setInterval', 'require', 'eval', 'exec',
    'repr', 'format', 'bool', 'chr', 'ord', 'any', 'all', 'divmod', 'pow', 'hex',
    'bin', 'id', 'vars', 'dir', 'iter', 'next', 'slice', 'Array', 'Object',
    'Boolean', 'Symbol', 'Date', 'Promise', 'fetch', 'alert', 'prompt',
    'confirm', 'isNaN', 'Map', 'Set',
]);

const PYM: Record<string, [string, number]> = {
    upper: ['upper', 0],
    lower: ['lower', 0],
    strip: ['strip', 0],
    append: ['append', 1],
    startswith: ['startswith', 1],
    endswith: ['endswith', 1],
    join: ['join', 1],
    split: ['split', 1],
    replace: ['replace', 2],
};
const JSM: Record<string, [string, number]> = {
    toUpperCase: ['upper', 0],
    toLowerCase: ['lower', 0],
    trim: ['strip', 0],
    push: ['append', 1],
    startsWith: ['startswith', 1],
    endsWith: ['endswith', 1],
    join: ['join', 1],
    split: ['split', 1],
    replaceAll: ['replace', 2],
    includes: ['contains', 1],
};
const ANNP: Record<string, Ty> = {
    int: 'int', float: 'float', str: 'str', bool: 'bool', None: 'null',
    list: 'list', List: 'list', dict: 'dict', Dict: 'dict', Any: 'any',
};
const ANNJ: Record<string, Ty> = {
    number: 'float', string: 'str', boolean: 'bool', void: 'null', any: 'any',
    Array: 'list',
};

class Parser {
    i = 0;
    constructor(
        public toks: Tok[],
        public py: boolean,
    ) { }

    raw(): Tok | undefined {
        return this.toks[this.i];
    }
    private idx(): number {
        let j = this.i;
        while (this.toks[j]?.t === 'cmt' && this.toks[j].nl) j++;
        return j;
    }
    peek(): Tok | undefined {
        const t = this.toks[this.idx()];
        return t && t.t === 'cmt' ? undefined : t;
    }
    adv(): void {
        this.i = this.idx() + 1;
    }
    done(): boolean {
        return this.peek() === undefined;
    }
    end(): void {
        if (!this.done()) bail('trailing tokens');
    }
    is(v: string): boolean {
        const t = this.peek();
        return !!t && t.t === 'op' && t.v === v;
    }
    isId(v: string): boolean {
        const t = this.peek();
        return !!t && t.t === 'id' && t.v === v;
    }
    eat(v: string): boolean {
        if (this.is(v)) {
            this.adv();
            return true;
        }
        return false;
    }
    eatId(v: string): boolean {
        if (this.isId(v)) {
            this.adv();
            return true;
        }
        return false;
    }
    need(v: string): void {
        if (!this.eat(v)) bail('expected ' + v);
    }
    next(): Tok {
        const t = this.peek();
        if (!t) return bail('unexpected end');
        this.adv();
        return t;
    }

    expr(): E {
        const e = this.bp(0);
        if (this.py) {
            if (this.isId('if')) {
                this.adv();
                const c = this.bp(1);
                if (!this.eatId('else')) bail('ternary');
                return { k: 'cond', c, a: e, b: this.expr() };
            }
            return e;
        }
        if (this.is('?')) {
            this.adv();
            const a = this.expr();
            this.need(':');
            return { k: 'cond', c: e, a, b: this.expr() };
        }
        return e;
    }

    private infix(
        t: Tok,
    ): { op: BinOp; l: number; len: number; cmp?: boolean } | null {
        if (t.t === 'id') {
            if (!this.py) return null;
            switch (t.v) {
                case 'or':
                    return { op: 'or', l: 2, len: 1 };
                case 'and':
                    return { op: 'and', l: 3, len: 1 };
                case 'in':
                    return { op: 'in', l: 5, len: 1, cmp: true };
                case 'not':
                    return this.toks[this.i + 1]?.v === 'in'
                        ? { op: 'notin', l: 5, len: 2, cmp: true }
                        : null;
                case 'is':
                    return bail('is');
            }
            return null;
        }
        if (t.t !== 'op') return null;
        const v = t.v;
        if (this.py && (v === '&&' || v === '||' || v === '===' || v === '!=='))
            bail('js operator in python');
        const T: Record<string, [BinOp, number, boolean?]> = {
            '||': ['or', 2],
            '&&': ['and', 3],
            '==': ['==', 5, true],
            '===': ['==', 5, true],
            '!=': ['!=', 5, true],
            '!==': ['!=', 5, true],
            '<': ['<', 5, true],
            '>': ['>', 5, true],
            '<=': ['<=', 5, true],
            '>=': ['>=', 5, true],
            '+': ['+', 7],
            '-': ['-', 7],
            '*': ['*', 8],
            '/': ['/', 8],
            '%': ['%', 8],
            '//': ['//', 8],
            '**': ['**', 10],
        };
        const x = T[v];
        return x ? { op: x[0], l: x[1], len: 1, cmp: x[2] } : null;
    }

    bp(min: number): E {
        let left = this.nud();
        let cmp = false;
        for (; ;) {
            const t = this.peek();
            if (!t) break;
            const o = this.infix(t);
            if (!o || o.l < min) break;
            if (o.cmp && cmp) bail('chained comparison');
            this.adv();
            if (o.len === 2) this.adv();
            const r = this.bp(o.op === '**' ? o.l : o.l + 1);
            left = { k: 'bin', op: o.op, l: left, r };
            cmp = !!o.cmp;
        }
        return left;
    }

    args(): E[] {
        this.need('(');
        const a: E[] = [];
        while (!this.is(')')) {
            a.push(this.expr());
            if (!this.eat(',')) break;
        }
        this.need(')');
        return a;
    }

    private call(name: string, args: E[]): E {
        const n = args.length;
        const B = (fn: string, ok: boolean): E =>
            ok ? { k: 'call', fn, args, b: true } : bail('arguments of ' + name);
        if (this.py) {
            switch (name) {
                case 'print':
                    return B('print', true);
                case 'len':
                case 'str':
                case 'int':
                case 'float':
                case 'abs':
                    return B(name, n === 1);
                case 'max':
                case 'min':
                    return B(name, n >= 2);
            }
        } else {
            switch (name) {
                case 'String':
                    return B('str', n === 1);
                case 'Number':
                case 'parseFloat':
                    return B('float', n === 1);
                case 'parseInt':
                    if (n === 2 && lit(args[1]) === 10) args = [args[0]];
                    return B('int', args.length === 1);
            }
        }
        if (BADCALL.has(name)) bail('call ' + name);
        return { k: 'call', fn: name, args, b: false };
    }

    private meth(o: E, m: string, a: E[]): E {
        const c = (this.py ? PYM : JSM)[m];
        if (!c) return bail('method ' + m);
        const [name, n] = c;
        if (a.length !== n) bail('method arguments');
        if (name === 'contains') return { k: 'bin', op: 'in', l: a[0], r: o };
        if (this.py && name === 'join') return { k: 'meth', m: 'join', o: a[0], args: [o] };
        return { k: 'meth', m: name, o, args: a };
    }

    private post(e: E): E {
        for (; ;) {
            if (this.is('.')) {
                this.adv();
                const n = this.next();
                if (n.t !== 'id') bail('member');
                if (!this.is('(')) {
                    if (!this.py && n.v === 'length') {
                        e = { k: 'call', fn: 'len', args: [e], b: true };
                        continue;
                    }
                    bail('property ' + n.v);
                }
                e = this.meth(e, n.v, this.args());
            } else if (this.is('[')) {
                this.adv();
                const i = this.expr();
                this.need(']');
                e = { k: 'idx', o: e, i };
            } else if (this.is('(')) bail('call on expression');
            else return e;
        }
    }

    private nud(): E {
        const t = this.next();
        if (t.t === 'num') {
            let v = t.v;
            if (v.startsWith('.')) v = '0' + v;
            if (v.endsWith('.')) v += '0';
            return { k: 'num', v, f: !!t.f };
        }
        if (t.t === 'str') return this.post({ k: 'str', v: t.v });
        if (t.t === 'tpl')
            return this.post({
                k: 'tpl',
                parts: (t.parts ?? []).map((x) => {
                    if (typeof x === 'string') return x;
                    const p = new Parser(tokenize(x.src, this.py), this.py);
                    const e = p.expr();
                    p.end();
                    return e;
                }),
            });
        if (t.t === 'id') {
            const v = t.v;
            if (this.py) {
                if (v === 'True' || v === 'False') return { k: 'bool', v: v === 'True' };
                if (v === 'None') return { k: 'null' };
                if (v === 'not') return { k: 'un', op: 'not', e: this.bp(4) };
                if (KW_PY.has(v)) bail('keyword ' + v);
            } else {
                if (v === 'true' || v === 'false') return { k: 'bool', v: v === 'true' };
                if (v === 'null' || v === 'undefined') return { k: 'null' };
                if (v === 'console' && this.is('.')) {
                    this.adv();
                    const m = this.next();
                    if (m.v !== 'log' || !this.is('(')) bail('console');
                    return { k: 'call', fn: 'print', args: this.args(), b: true };
                }
                if (v === 'Math' && this.is('.')) {
                    this.adv();
                    const m = this.next();
                    if (!['max', 'min', 'abs'].includes(m.v) || !this.is('(')) bail('Math');
                    const a = this.args();
                    if (m.v === 'abs' ? a.length !== 1 : a.length < 2) bail('Math args');
                    return { k: 'call', fn: m.v, args: a, b: true };
                }
                if (KW_JS.has(v)) bail('keyword ' + v);
            }
            if (this.is('(')) return this.post(this.call(v, this.args()));
            return this.post({ k: 'name', v });
        }
        if (t.t === 'op') {
            if (t.v === '(') {
                const e = this.expr();
                this.need(')');
                return this.post(e);
            }
            if (t.v === '[') {
                const items: E[] = [];
                while (!this.is(']')) {
                    items.push(this.expr());
                    if (!this.eat(',')) break;
                }
                this.need(']');
                return this.post({ k: 'list', items });
            }
            if (t.v === '{') {
                const items: [E, E][] = [];
                while (!this.is('}')) {
                    let k = this.expr();
                    if (!this.py && k.k === 'name') k = { k: 'str', v: k.v };
                    this.need(':');
                    items.push([k, this.expr()]);
                    if (!this.eat(',')) break;
                }
                this.need('}');
                return this.post({ k: 'dict', items });
            }
            if (t.v === '-' || t.v === '+') return { k: 'un', op: t.v, e: this.bp(9) };
            if (!this.py && t.v === '!') return { k: 'un', op: 'not', e: this.bp(9) };
        }
        return bail('unexpected ' + t.v);
    }
}

/* ================================================================== */
/* Parser (statements)                                                 */
/* ================================================================== */
function ann(p: Parser, py: boolean): Ty {
    const t = p.next();
    if (t.t !== 'id') bail('annotation');
    let r: Ty = (py ? ANNP : ANNJ)[t.v] ?? 'any';
    if (p.is('[')) {
        if (py) {
            let d = 0;
            do {
                const x = p.next();
                if (x.v === '[') d++;
                else if (x.v === ']') d--;
            } while (d > 0);
            r = t.v === 'List' || t.v === 'list' ? 'list' : t.v === 'Dict' || t.v === 'dict' ? 'dict' : 'any';
        } else {
            while (p.is('[')) {
                p.adv();
                p.need(']');
                r = 'list';
            }
        }
    }
    return r;
}

function params(p: Parser, py: boolean): Param[] {
    p.need('(');
    const ps: Param[] = [];
    while (!p.is(')')) {
        const t = p.next();
        if (t.t !== 'id' || (py ? KW_PY : KW_JS).has(t.v)) bail('parameter');
        ps.push({ n: t.v, t: p.eat(':') ? ann(p, py) : null });
        if (!p.eat(',')) break;
    }
    p.need(')');
    return ps;
}

const AUGP: Record<string, AugOp> = {
    '+=': '+', '-=': '-', '*=': '*', '/=': '/', '//=': '//', '%=': '%', '**=': '**',
};

function parsePy(src: string): S[] {
    type L = { ind: number; toks: Tok[]; c?: string; blank?: boolean };
    const L: L[] = src.split('\n').map((raw): L => {
        if (!raw.trim()) return { ind: -1, toks: [], blank: true };
        const toks = tokenize(raw.trim(), true);
        let c: string | undefined;
        if (toks[toks.length - 1]?.t === 'cmt') c = toks.pop()!.v;
        if (!toks.length) return { ind: -1, toks: [], c };
        return { ind: raw.length - raw.trimStart().length, toks, c };
    });
    let pos = 0;

    const nextCode = () => {
        for (let k = pos; k < L.length; k++) if (L[k].ind >= 0) return k;
        return -1;
    };
    const nested = (ind: number): S[] => {
        const k = nextCode();
        if (k < 0 || L[k].ind <= ind) bail('missing body');
        const b = block(L[k].ind);
        if (!b.some(isCode)) bail('empty body');
        return b;
    };
    const ifRest = (ind: number): S[] | null => {
        let k = pos;
        while (k < L.length && L[k].ind < 0) k++;
        const ln = L[k];
        if (!ln || ln.ind !== ind) return null;
        const f = ln.toks[0];
        if (f.t !== 'id' || (f.v !== 'elif' && f.v !== 'else')) return null;
        pos = k + 1;
        const p = new Parser(ln.toks, true);
        p.i = 1;
        if (f.v === 'else') {
            p.need(':');
            p.end();
            return nested(ind);
        }
        const c = p.expr();
        p.need(':');
        p.end();
        const then = nested(ind);
        const s: S = { k: 'if', c, then, els: ifRest(ind), elif: true };
        return [ln.c ? { ...s, tc: ln.c } : s];
    };

    const stmt = (ln: L, ind: number): S => {
        const p = new Parser(ln.toks, true);
        const f = p.peek()!;
        const done = (s: S0): S => (ln.c !== undefined ? { ...s, tc: ln.c } : s);
        if (f.t === 'id') {
            switch (f.v) {
                case 'def': {
                    p.adv();
                    const n = p.next();
                    if (n.t !== 'id' || KW_PY.has(n.v)) bail('function name');
                    const ps = params(p, true);
                    const ret = p.eat('->') ? ann(p, true) : null;
                    p.need(':');
                    p.end();
                    return done({ k: 'func', n: n.v, ps, ret, body: nested(ind) });
                }
                case 'if': {
                    p.adv();
                    const c = p.expr();
                    p.need(':');
                    p.end();
                    const then = nested(ind);
                    return done({ k: 'if', c, then, els: ifRest(ind) });
                }
                case 'while': {
                    p.adv();
                    const c = p.expr();
                    p.need(':');
                    p.end();
                    return done({ k: 'while', c, body: nested(ind) });
                }
                case 'for': {
                    p.adv();
                    const v = p.next();
                    if (v.t !== 'id' || KW_PY.has(v.v)) bail('loop variable');
                    if (!p.eatId('in')) bail('for');
                    if (p.isId('range') && p.toks[p.i + 1]?.v === '(') {
                        p.adv();
                        const a = p.args();
                        p.need(':');
                        p.end();
                        if (a.length < 1 || a.length > 3) bail('range');
                        const start: E = a.length > 1 ? a[0] : numE(0);
                        const end = a.length > 1 ? a[1] : a[0];
                        const step = a.length === 3 ? lit(a[2]) : 1;
                        if (!step) bail('range step');
                        return done({ k: 'range', v: v.v, a: start, b: end, step: step as number, body: nested(ind) });
                    }
                    const it = p.expr();
                    p.need(':');
                    p.end();
                    return done({ k: 'each', v: v.v, it, body: nested(ind) });
                }
                case 'return': {
                    p.adv();
                    const e = p.done() ? null : p.expr();
                    p.end();
                    return done({ k: 'ret', e });
                }
                case 'break':
                case 'continue':
                case 'pass': {
                    p.adv();
                    p.end();
                    return done({ k: f.v === 'break' ? 'brk' : f.v === 'continue' ? 'cont' : 'pass' });
                }
                case 'elif':
                case 'else':
                    return bail('dangling ' + f.v);
            }
            if (KW_PY.has(f.v)) bail('keyword ' + f.v);
            const t2 = p.toks[p.i + 1];
            if (t2?.t === 'op') {
                if (t2.v === '=') {
                    p.adv();
                    p.adv();
                    const e = p.expr();
                    p.end();
                    return done({ k: 'assign', n: f.v, e });
                }
                if (t2.v === ':') {
                    p.adv();
                    p.adv();
                    const t = ann(p, true);
                    p.need('=');
                    const e = p.expr();
                    p.end();
                    return done({ k: 'assign', n: f.v, e, t });
                }
                const a = AUGP[t2.v];
                if (a) {
                    p.adv();
                    p.adv();
                    const e = p.expr();
                    p.end();
                    return done({ k: 'aug', n: f.v, op: a, e });
                }
            }
        }
        const e = p.expr();
        p.end();
        if (e.k !== 'call' && e.k !== 'meth') bail('expression statement');
        return done({ k: 'expr', e });
    };

    function block(ind: number): S[] {
        const out: S[] = [];
        while (pos < L.length) {
            const ln = L[pos];
            if (ln.ind < 0) {
                out.push(ln.blank ? { k: 'blank' } : { k: 'cmt', text: ln.c! });
                pos++;
                continue;
            }
            if (ln.ind < ind) break;
            if (ln.ind > ind) bail('unexpected indent');
            pos++;
            out.push(stmt(ln, ind));
        }
        while (out.length && !isCode(out[out.length - 1])) {
            out.pop();
            pos--;
        }
        return out;
    }

    const first = nextCode();
    if (first < 0) return [];
    const prog = block(L[first].ind);
    if (pos < L.length && nextCode() >= 0) bail('leftover');
    return prog;
}

const AUGJ: Record<string, AugOp> = {
    '+=': '+', '-=': '-', '*=': '*', '/=': '/', '%=': '%', '**=': '**',
};

function jsBlock(p: Parser): S[] {
    if (!p.is('{')) return [jsStmt(p)]; // single statement without braces
    p.need('{');
    const b = jsStmts(p, true);
    p.need('}');
    return b;
}

function jsIf(p: Parser, elif = false): S0 {
    p.adv();
    p.need('(');
    const c = p.expr();
    p.need(')');
    const then = jsBlock(p);
    let els: S[] | null = null;
    if (p.isId('else')) {
        p.adv();
        els = p.isId('if') ? [jsIf(p, true)] : jsBlock(p);
    }
    return { k: 'if', c, then, els, elif };
}

function jsFor(p: Parser): S0 {
    p.adv();
    p.need('(');
    if (p.isId('let') || p.isId('const') || p.isId('var')) p.adv();
    else bail('for header');
    const v = p.next();
    if (v.t !== 'id') bail('loop variable');
    if (p.eatId('of')) {
        const it = p.expr();
        p.need(')');
        return { k: 'each', v: v.v, it, body: jsBlock(p) };
    }
    p.need('=');
    const a = p.expr();
    p.need(';');
    if (p.next().v !== v.v) bail('for condition');
    const op = p.next();
    if (op.t !== 'op' || !['<', '<=', '>', '>='].includes(op.v)) bail('for condition');
    const b0 = p.expr();
    p.need(';');
    if (p.next().v !== v.v) bail('for update');
    const u = p.next();
    let step = 0;
    if (u.v === '++') step = 1;
    else if (u.v === '--') step = -1;
    else if (u.v === '+=' || u.v === '-=') {
        const n = p.next();
        if (n.t !== 'num' || n.f) bail('for step');
        step = (u.v === '+=' ? 1 : -1) * Number(n.v);
    } else bail('for update');
    p.need(')');
    const asc = op.v === '<' || op.v === '<=';
    if (step === 0 || asc !== step > 0) bail('for direction');
    const b = op.v === '<=' ? addE(b0, 1) : op.v === '>=' ? addE(b0, -1) : b0;
    return { k: 'range', v: v.v, a, b, step, body: jsBlock(p) };
}

function jsStmt(p: Parser): S {
    const t = p.peek()!;
    const fin = (s: S0, semi: boolean): S => {
        const r0 = p.raw();
        if (r0 && r0.t === 'op' && r0.v === ';') p.i++;
        else if (semi) {
            const n = p.raw();
            if (n && !(n.nl || n.t === 'cmt' || (n.t === 'op' && n.v === '}')))
                bail('statement end');
        }
        const c = p.raw();
        if (c && c.t === 'cmt' && !c.nl) {
            p.i++;
            return { ...s, tc: c.v };
        }
        return s;
    };

    if (t.t === 'id') {
        switch (t.v) {
            case 'function': {
                p.adv();
                const n = p.next();
                if (n.t !== 'id' || KW_JS.has(n.v)) bail('function name');
                const ps = params(p, false);
                const ret = p.eat(':') ? ann(p, false) : null;
                return fin({ k: 'func', n: n.v, ps, ret, body: jsBlock(p) }, false);
            }
            case 'if':
                return fin(jsIf(p), false);
            case 'while': {
                p.adv();
                p.need('(');
                const c = p.expr();
                p.need(')');
                return fin({ k: 'while', c, body: jsBlock(p) }, false);
            }
            case 'for':
                return fin(jsFor(p), false);
            case 'return': {
                p.adv();
                const n = p.raw();
                const none =
                    !n || n.nl || n.t === 'cmt' || (n.t === 'op' && (n.v === ';' || n.v === '}'));
                return fin({ k: 'ret', e: none ? null : p.expr() }, true);
            }
            case 'break':
                p.adv();
                return fin({ k: 'brk' }, true);
            case 'continue':
                p.adv();
                return fin({ k: 'cont' }, true);
            case 'let':
            case 'const':
            case 'var': {
                p.adv();
                const n = p.next();
                if (n.t !== 'id' || KW_JS.has(n.v)) bail('variable name');
                const ty = p.eat(':') ? ann(p, false) : null;
                const e: E = p.eat('=') ? p.expr() : { k: 'null' };
                return fin({ k: 'assign', n: n.v, e, t: ty }, true);
            }
        }
        if (!KW_JS.has(t.v)) {
            const t2 = p.toks[p.i + 1];
            if (t2?.t === 'op') {
                if (t2.v === '=') {
                    p.adv();
                    p.adv();
                    return fin({ k: 'assign', n: t.v, e: p.expr() }, true);
                }
                const a = AUGJ[t2.v];
                if (a) {
                    p.adv();
                    p.adv();
                    return fin({ k: 'aug', n: t.v, op: a, e: p.expr() }, true);
                }
                if (t2.v === '++' || t2.v === '--') {
                    p.adv();
                    p.adv();
                    return fin({ k: 'aug', n: t.v, op: t2.v === '++' ? '+' : '-', e: numE(1) }, true);
                }
            }
        }
    }
    const e = p.expr();
    if (e.k !== 'call' && e.k !== 'meth') bail('expression statement');
    return fin({ k: 'expr', e }, true);
}

function jsStmts(p: Parser, inner: boolean): S[] {
    const out: S[] = [];
    for (; ;) {
        const r = p.raw();
        if (!r) break;
        if (r.bl && out.length) out.push({ k: 'blank' });
        if (r.t === 'cmt') {
            p.i++;
            out.push({ k: 'cmt', text: r.v });
            continue;
        }
        if (r.t === 'op' && r.v === '}') {
            if (!inner) bail('unexpected }');
            break;
        }
        if (r.t === 'op' && r.v === ';') {
            p.i++;
            continue;
        }
        out.push(jsStmt(p));
    }
    return out;
}

function parseJs(src: string): S[] {
    const p = new Parser(tokenize(src, false), false);
    const out = jsStmts(p, false);
    if (p.raw()) bail('leftover');
    return out;
}

/* ================================================================== */
/* Code generation                                                     */
/* ================================================================== */
type R = { s: string; p: number }; // text + precedence
// precedence: cond 1, or 2, and 3, not(py) 4, cmp 5, concat 6, add 7, mul 8,
//             unary/cast 9, pow 10, postfix 12, atom 13
const atom = (s: string): R => ({ s, p: 13 });
const wrap = (r: R, min: number): string => (r.p >= min ? r.s : `(${r.s})`);
const fun = (n: string, a: R[]): R => ({
    s: `${n}(${a.map((x) => x.s).join(', ')})`,
    p: 12,
});

const NUM = (x: Ty) => x === 'int' || x === 'float';
const SIMPLE = new Set<Ty>(['int', 'float', 'str', 'bool']);
const DYN = new Set<Tg>(['python', 'javascript', 'typescript', 'ruby', 'php']);
const assignable = (from: Ty, to: Ty) =>
    from === to || (from === 'int' && to === 'float');
const merge = (a: Ty, b: Ty): Ty =>
    a === b ? a : NUM(a) && NUM(b) ? 'float' : 'any';

const CFG: Record<Tg, { ind: string; semi: string; brace: boolean }> = {
    python: { ind: '    ', semi: '', brace: false },
    ruby: { ind: '  ', semi: '', brace: false },
    javascript: { ind: '  ', semi: ';', brace: true },
    typescript: { ind: '  ', semi: ';', brace: true },
    php: { ind: '    ', semi: ';', brace: true },
    java: { ind: '    ', semi: ';', brace: true },
    csharp: { ind: '    ', semi: ';', brace: true },
    cpp: { ind: '    ', semi: ';', brace: true },
    go: { ind: '\t', semi: '', brace: true },
    kotlin: { ind: '    ', semi: '', brace: true },
    swift: { ind: '    ', semi: '', brace: true },
    rust: { ind: '    ', semi: ';', brace: true },
};

const TY: Partial<Record<Tg, Record<'int' | 'float' | 'str' | 'bool', string>>> = {
    java: { int: 'int', float: 'double', str: 'String', bool: 'boolean' },
    csharp: { int: 'int', float: 'double', str: 'string', bool: 'bool' },
    cpp: { int: 'int', float: 'double', str: 'std::string', bool: 'bool' },
    go: { int: 'int', float: 'float64', str: 'string', bool: 'bool' },
    kotlin: { int: 'Int', float: 'Double', str: 'String', bool: 'Boolean' },
    swift: { int: 'Int', float: 'Double', str: 'String', bool: 'Bool' },
    rust: { int: 'i64', float: 'f64', str: 'String', bool: 'bool' },
};
const PYT: Record<Ty, string> = {
    int: 'int', float: 'float', str: 'str', bool: 'bool', null: 'None',
    list: 'list', dict: 'dict', any: 'object',
};
const TST: Record<Ty, string> = {
    int: 'number', float: 'number', str: 'string', bool: 'boolean', null: 'void',
    list: 'any[]', dict: 'Record<string, any>', any: 'any',
};

const words = (s: string) => new Set(s.split(/\s+/).filter(Boolean));
const RESV: Record<Tg, Set<string>> = {
    python: words('False None True and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield print len str int float max min abs'),
    javascript: words('break case catch class const continue debugger default delete do else enum export extends false finally for function if import in instanceof new null return super switch this throw true try typeof var void while with yield let static await async of console Math String Number parseInt Object Array JSON'),
    typescript: words('break case catch class const continue debugger default delete do else enum export extends false finally for function if import in instanceof new null return super switch this throw true try typeof var void while with yield let static await async of console Math String Number parseInt Object Array JSON type interface'),
    ruby: words('alias and begin break case class def defined do else elsif end ensure false for if in module next nil not or redo rescue retry return self super then true undef unless until when while yield puts'),
    php: words('abstract and array as break callable case catch class clone const continue declare default do echo else elseif empty eval exit extends final finally fn for foreach function global goto if implements include instanceof interface isset list match namespace new or print private protected public require return static switch throw trait try unset use var while xor yield max min abs count strlen'),
    java: words('abstract assert boolean break byte case catch char class const continue default do double else enum extends final finally float for goto if implements import instanceof int interface long native new package private protected public return short static strictfp super switch synchronized this throw throws transient try void volatile while true false null var record String Math System main args Integer Double'),
    csharp: words('abstract as base bool break byte case catch char checked class const continue decimal default delegate do double else enum event explicit extern false finally fixed float for foreach goto if implicit in int interface internal is lock long namespace new null object operator out override params private protected public readonly ref return sbyte sealed short sizeof stackalloc static string struct switch this throw true try typeof uint ulong unchecked unsafe ushort using virtual void volatile while var Console Math Main'),
    cpp: words('alignas auto bool break case catch char class const continue default delete do double else enum explicit export extern false float for friend goto if inline int long namespace new nullptr operator private protected public register return short signed sizeof static struct switch template this throw true try typedef typename union unsigned using virtual void volatile while std main string cout endl'),
    go: words('break case chan const continue default defer else fallthrough for func go goto if import interface map package range return select struct switch type var fmt strings math string int float64 bool len main max min'),
    kotlin: words('as break class continue do else false for fun if in interface is null object package return super this throw true try typealias typeof val var when while main println abs maxOf minOf'),
    swift: words('associatedtype class deinit enum extension fileprivate func import init inout internal let open operator private protocol public rethrows static struct subscript typealias var break case continue default defer do else fallthrough for guard if in repeat return switch where while Any as catch false is nil super self throw throws true try print Int Double String Bool max min abs'),
    rust: words('as break const continue crate else enum extern false fn for if impl in let loop match mod move mut pub ref return self Self static struct super trait true type unsafe use where while async await dyn main println'),
};

type TT = Partial<Record<Tg, string>>;
const JSS = (s: string): TT => ({ javascript: s, typescript: s });
// member-style string methods: "@" is replaced by the arguments
const MEM: Record<string, TT> = {
    upper: { python: 'upper()', ...JSS('toUpperCase()'), ruby: 'upcase', java: 'toUpperCase()', csharp: 'ToUpper()', kotlin: 'uppercase()', swift: 'uppercased()' },
    lower: { python: 'lower()', ...JSS('toLowerCase()'), ruby: 'downcase', java: 'toLowerCase()', csharp: 'ToLower()', kotlin: 'lowercase()', swift: 'lowercased()' },
    strip: { python: 'strip()', ...JSS('trim()'), ruby: 'strip', java: 'strip()', csharp: 'Trim()', kotlin: 'trim()' },
    startswith: { python: 'startswith(@)', ...JSS('startsWith(@)'), ruby: 'start_with?(@)', java: 'startsWith(@)', csharp: 'StartsWith(@)', kotlin: 'startsWith(@)', swift: 'hasPrefix(@)' },
    endswith: { python: 'endswith(@)', ...JSS('endsWith(@)'), ruby: 'end_with?(@)', java: 'endsWith(@)', csharp: 'EndsWith(@)', kotlin: 'endsWith(@)', swift: 'hasSuffix(@)' },
    replace: { python: 'replace(@)', ...JSS('replaceAll(@)'), ruby: 'gsub(@)', java: 'replace(@)', csharp: 'Replace(@)', kotlin: 'replace(@)' },
    split: { python: 'split(@)', ...JSS('split(@)'), ruby: 'split(@)' },
};
// function-style (receiver first)
const FUN: Record<string, TT> = {
    upper: { php: 'strtoupper', go: 'strings.ToUpper' },
    lower: { php: 'strtolower', go: 'strings.ToLower' },
    strip: { php: 'trim', go: 'strings.TrimSpace' },
    startswith: { php: 'str_starts_with', go: 'strings.HasPrefix' },
    endswith: { php: 'str_ends_with', go: 'strings.HasSuffix' },
    replace: { go: 'strings.ReplaceAll' },
};
const STR_RECV = new Set(['upper', 'lower', 'strip', 'startswith', 'endswith', 'replace', 'split']);

function generate(prog: S[], t: Tg, from: Src): LocalResult {
    const typed = !DYN.has(t);
    const strict = typed || t === 'ruby' || t === 'php';
    const js = t === 'javascript' || t === 'typescript';
    const cfg = CFG[t];
    const semi = cfg.semi;
    const CM = t === 'python' || t === 'ruby' ? '#' : '//';
    const fnDepth = t === 'java' || t === 'csharp' ? 1 : 0;
    const notes: Note[] = [];
    const note = (en: string, ar: string) => {
        if (!notes.some((n) => n.en === en)) notes.push({ en, ar });
    };
    const imports = new Set<string>();

    type FnS = Extract<S, { k: 'func' }>;
    type IfS = Extract<S, { k: 'if' }>;
    type CallE = Extract<E, { k: 'call' }>;
    type Sig = {
        node: FnS;
        ps: (Ty | undefined)[];
        ret: Ty | undefined;
        done: boolean;
        busy: boolean;
        lines: string[];
        head: string;
        pre: string[];
    };
    type Hoist = { done: boolean };

    const fns = new Map<string, Sig>();
    const order: Sig[] = [];
    let lines: string[] = [];
    let depth = 0;
    let scopes: Map<string, Ty>[] = [new Map()];
    let fnBase = 0;
    let cur: Sig | null = null;
    let hoisted = new Map<string, Hoist>();
    let inTpl = 0;
    let topIdx = 0;
    let hDepth = 0;
    const lazy = typed || t === 'php';

    const put = (s: string) => lines.push(s ? cfg.ind.repeat(depth) + s : '');
    const nm = (n: string) => (t === 'php' ? '$' + n : n);
    const res = (n: string, fn = false) => {
        if ((fn || t !== 'php') && RESV[t].has(n)) bail('reserved name ' + n);
    };
    const tyn = (x: Ty): string => {
        const m = TY[t];
        if (!m || !SIMPLE.has(x)) return bail('type ' + x);
        if (t === 'cpp' && x === 'str') imports.add('string');
        return t === 'rust' && x === 'str' ? '&str' : m[x as 'int' | 'float' | 'str' | 'bool'];
    };
    const find = (n: string): Ty | undefined => {
        for (let i = scopes.length - 1; i >= (strict ? fnBase : 0); i--) {
            const v = scopes[i].get(n);
            if (v !== undefined) return v;
        }
        return undefined;
    };
    const setTy = (n: string, ty: Ty) => {
        for (let i = scopes.length - 1; i >= (strict ? fnBase : 0); i--) {
            const old = scopes[i].get(n);
            if (old !== undefined) {
                scopes[i].set(n, typed ? old : merge(old, ty));
                return;
            }
        }
        const sc = t === 'python' || t === 'ruby' || t === 'php' ? scopes[fnBase] : scopes[scopes.length - 1];
        sc.set(n, ty);
    };

    /* ---------- escaping ---------- */
    const esc = (s: string, q = '"'): string => {
        let o = s
            .replace(/\\/g, '\\\\')
            .replace(/\n/g, '\\n')
            .replace(/\r/g, '\\r')
            .replace(/\t/g, '\\t')
            .split(q)
            .join('\\' + q);
        const nul = t === 'kotlin' ? '\\u0000' : t === 'go' ? '\\x00' : '\\0';
        o = o.replace(/\0/g, nul);
        if (t === 'php' || t === 'kotlin') o = o.replace(/\$/g, '\\$');
        if (t === 'ruby') o = o.replace(/#(?=[{$@])/g, '\\#');
        return o;
    };

    /* ---------- types ---------- */
    const callTy = (e: CallE): Ty => {
        if (!e.b) return prep(e);
        const ts = e.args.map(ty);
        switch (e.fn) {
            case 'print':
                return 'null';
            case 'len':
            case 'int':
                return 'int';
            case 'str':
                return 'str';
            case 'float':
                return 'float';
            case 'abs':
                return NUM(ts[0]) ? ts[0] : 'any';
            default:
                return ts.every((x) => x === 'int') ? 'int' : ts.every(NUM) ? 'float' : 'any';
        }
    };
    const ty = (e: E): Ty => {
        switch (e.k) {
            case 'num':
                return e.f ? 'float' : 'int';
            case 'str':
            case 'tpl':
                return 'str';
            case 'bool':
                return 'bool';
            case 'null':
                return 'null';
            case 'list':
                return 'list';
            case 'dict':
                return 'dict';
            case 'name':
                return find(e.v) ?? 'any';
            case 'un': {
                if (e.op === 'not') return 'bool';
                const x = ty(e.e);
                return NUM(x) ? x : 'any';
            }
            case 'bin': {
                const l = ty(e.l);
                const r = ty(e.r);
                switch (e.op) {
                    case '==': case '!=': case '<': case '>': case '<=': case '>=':
                    case 'in': case 'notin':
                        return 'bool';
                    case 'and': case 'or':
                        return l === 'bool' && r === 'bool' ? 'bool' : l === r ? l : 'any';
                    case '/':
                        return NUM(l) && NUM(r) ? 'float' : 'any';
                    case '**':
                        return 'any';
                    default:
                        if (e.op === '+' && l === 'str' && r === 'str') return 'str';
                        return NUM(l) && NUM(r) ? (l === 'int' && r === 'int' ? 'int' : 'float') : 'any';
                }
            }
            case 'cond': {
                const a = ty(e.a);
                const b = ty(e.b);
                return a === b ? a : NUM(a) && NUM(b) ? 'float' : 'any';
            }
            case 'call':
                return callTy(e);
            case 'meth':
                switch (e.m) {
                    case 'upper': case 'lower': case 'strip': case 'replace': case 'join':
                        return 'str';
                    case 'startswith': case 'endswith':
                        return 'bool';
                    case 'split':
                        return 'list';
                    default:
                        return 'null';
                }
            case 'idx':
                return ty(e.o) === 'str' ? 'str' : 'any';
        }
    };

    /* ---------- user function signatures (typed targets infer them) ---------- */
    const prep = (c: CallE): Ty => {
        const s = fns.get(c.fn);
        if (!s) {
            if (strict) bail('unknown function ' + c.fn);
            return 'any';
        }
        if (c.args.length !== s.node.ps.length) bail('arity');
        if (!lazy) return s.ret ?? 'any';
        c.args.forEach((a, i) => {
            const at = ty(a);
            if (typed && !SIMPLE.has(at)) bail('argument type');
            const pt = s.ps[i];
            if (pt === undefined) s.ps[i] = at;
            else if (typed ? !assignable(at, pt) : pt !== 'any' && at !== 'any' && !assignable(at, pt))
                bail('argument mismatch');
        });
        if (!s.done && !s.busy) emitFn(s, fnDepth);
        const rr = s.ret;
        return rr === undefined ? bail('unknown return type') : rr;
    };

    /* ---------- conversions ---------- */
    const conv = (e: E, to: Ty): R => {
        const from = ty(e);
        const r = ex(e);
        if (!typed || from !== 'int' || to !== 'float') return r;
        if (e.k === 'num') return atom(r.s + '.0');
        switch (t) {
            case 'go': return atom(`float64(${r.s})`);
            case 'swift': return atom(`Double(${r.s})`);
            case 'rust': return atom(`(${r.s} as f64)`);
            case 'kotlin': return { s: `${wrap(r, 12)}.toDouble()`, p: 12 };
            default: return r;
        }
    };
    const explicitMix = t === 'go' || t === 'swift' || t === 'rust' || t === 'kotlin';

    const truthy = (e: E): R => {
        const x = ty(e);
        if (typed) {
            if (x !== 'bool') bail('non-boolean condition');
        } else if (t === 'ruby') {
            if (x !== 'bool' && x !== 'any') bail('truthiness differs in Ruby');
        } else if (t !== 'php' && (x === 'list' || x === 'dict')) bail('truthiness of collections');
        return ex(e);
    };
    const numOk = (x: Ty) => NUM(x) || (!typed && x === 'any');

    /* ---------- expressions ---------- */
    const tplEx = (e: Extract<E, { k: 'tpl' }>): R => {
        const parts = e.parts;
        const exprs = parts.filter((x): x is E => typeof x !== 'string');
        if (typed) exprs.forEach((x) => { if (!SIMPLE.has(ty(x))) bail('template type'); });
        const lit2 = (s: string) => `"${esc(s)}"`;
        switch (t) {
            case 'python': {
                let o = '';
                for (const x of parts) {
                    if (typeof x === 'string') o += esc(x).replace(/[{}]/g, (m) => m + m);
                    else {
                        inTpl++;
                        const s = ex(x).s;
                        inTpl--;
                        if (/[\\{]/.test(s)) bail('f-string expression');
                        o += `{${s}}`;
                    }
                }
                return atom(`f"${o}"`);
            }
            case 'javascript':
            case 'typescript': {
                let o = '';
                for (const x of parts) {
                    if (typeof x === 'string')
                        o += x.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${').replace(/\n/g, '\\n').replace(/\r/g, '\\r').replace(/\t/g, '\\t').replace(/\0/g, '\\0');
                    else o += '${' + ex(x).s + '}';
                }
                return atom('`' + o + '`');
            }
            case 'ruby': {
                let o = '';
                for (const x of parts) o += typeof x === 'string' ? esc(x) : '#{' + ex(x).s + '}';
                return atom(`"${o}"`);
            }
            case 'kotlin': {
                let o = '';
                for (const x of parts) o += typeof x === 'string' ? esc(x) : '${' + ex(x).s + '}';
                return atom(`"${o}"`);
            }
            case 'swift': {
                let o = '';
                for (const x of parts) o += typeof x === 'string' ? esc(x) : '\\(' + ex(x).s + ')';
                return atom(`"${o}"`);
            }
            case 'csharp': {
                let o = '';
                for (const x of parts) {
                    if (typeof x === 'string') o += esc(x).replace(/[{}]/g, (m) => m + m);
                    else {
                        const s = ex(x).s;
                        if (s.includes('"')) bail('quotes in interpolation');
                        o += s.includes(':') || s.includes('?') ? `{(${s})}` : `{${s}}`;
                    }
                }
                return atom(`$"${o}"`);
            }
            case 'go': {
                if (!exprs.length) return atom(lit2(parts.join('')));
                imports.add('fmt');
                let o = '';
                const a: R[] = [];
                for (const x of parts) {
                    if (typeof x === 'string') o += esc(x).replace(/%/g, '%%');
                    else {
                        o += '%v';
                        a.push(ex(x));
                    }
                }
                return fun('fmt.Sprintf', [atom(`"${o}"`), ...a]);
            }
            case 'rust': {
                let o = '';
                const a: R[] = [];
                for (const x of parts) {
                    if (typeof x === 'string') o += esc(x).replace(/[{}]/g, (m) => m + m);
                    else {
                        o += '{}';
                        a.push(ex(x));
                    }
                }
                return fun('format!', [atom(`"${o}"`), ...a]);
            }
            case 'php':
            case 'java':
            case 'cpp': {
                const items: string[] = [];
                parts.forEach((x, i) => {
                    if (typeof x === 'string') {
                        items.push(t === 'cpp' && i === 0 ? `std::string(${lit2(x)})` : lit2(x));
                        return;
                    }
                    const xt = ty(x);
                    const r = ex(x);
                    if (t === 'cpp') {
                        imports.add('string');
                        if (xt === 'str') items.push(wrap(r, 8));
                        else if (NUM(xt)) items.push(`std::to_string(${r.s})`);
                        else bail('bool in template');
                    } else items.push(wrap(r, 8));
                });
                if (!items.length) return atom('""');
                const op = t === 'php' ? ' . ' : ' + ';
                if (t === 'java' && !(typeof parts[0] === 'string')) items.unshift('""');
                if (t === 'cpp' && typeof parts[0] !== 'string' && ty(parts[0]) !== 'str' && !NUM(ty(parts[0]))) bail('template');
                return items.length === 1 ? atom(items[0]) : { s: items.join(op), p: t === 'php' ? 6 : 7 };
            }
        }
        return bail('template');
    };

    const arith = (e: Extract<E, { k: 'bin' }>, lt: Ty, rt: Ty): R => {
        const { op, l, r } = e;
        if (!numOk(lt) || !numOk(rt)) bail('operand types');
        const mixed = typed && lt !== rt;
        const bothInt = lt === 'int' && rt === 'int';
        const operands = (): [R, R] =>
            typed && (mixed || op === '/') && explicitMix && !(op === '/' && bothInt && (t === 'kotlin'))
                ? [conv(l, 'float'), conv(r, 'float')]
                : [ex(l), ex(r)];
        switch (op) {
            case '+': case '-': case '*': {
                const [a, b] = operands();
                return { s: `${wrap(a, op === '*' ? 8 : 7)} ${op} ${wrap(b, op === '*' ? 9 : 8)}`, p: op === '*' ? 8 : 7 };
            }
            case '%': {
                if ((lt === 'float' || rt === 'float') && ['cpp', 'go', 'swift', 'php'].includes(t)) bail('float modulo');
                const fl = (x: string) => x === 'python' || x === 'ruby';
                if (fl(from) !== fl(t))
                    note(
                        'The % operator treats negative numbers differently between these languages.',
                        'عامل % يتعامل مع الأرقام السالبة بشكل مختلف بين اللغتين.',
                    );
                const [a, b] = operands();
                return { s: `${wrap(a, 8)} % ${wrap(b, 9)}`, p: 8 };
            }
            case '/': {
                if (typed && bothInt) {
                    if (t === 'kotlin') return { s: `${wrap(conv(l, 'float'), 12)} / ${wrap(ex(r), 9)}`, p: 8 };
                    if (explicitMix) {
                        const [a, b] = operands();
                        return { s: `${wrap(a, 8)} / ${wrap(b, 9)}`, p: 8 };
                    }
                    const cast = t === 'cpp' || t === 'java' || t === 'csharp' ? '(double) ' : '';
                    return { s: `${cast}${wrap(ex(l), 9)} / ${wrap(ex(r), 9)}`, p: 8 };
                }
                if (t === 'ruby') return { s: `${wrap(ex(l), 12)}.fdiv(${ex(r).s})`, p: 12 };
                const [a, b] = operands();
                return { s: `${wrap(a, 8)} / ${wrap(b, 9)}`, p: 8 };
            }
            case '//': {
                if (typed) bail('floor division');
                if (t === 'python') return { s: `${wrap(ex(l), 8)} // ${wrap(ex(r), 9)}`, p: 8 };
                if (js) return fun('Math.floor', [{ s: `${wrap(ex(l), 8)} / ${wrap(ex(r), 9)}`, p: 8 }]);
                if (t === 'ruby') {
                    if (!bothInt) bail('floor division');
                    return { s: `${wrap(ex(l), 8)} / ${wrap(ex(r), 9)}`, p: 8 };
                }
                if (lt === 'any' || rt === 'any') bail('floor division');
                const q: R = { s: `${wrap(ex(l), 8)} / ${wrap(ex(r), 9)}`, p: 8 };
                return bothInt ? { s: `(int) floor(${q.s})`, p: 9 } : fun('floor', [q]);
            }
            case '**': {
                if (typed) bail('power');
                if (t === 'ruby') {
                    const x = lit(r);
                    if (x === null || x < 0) bail('power in Ruby');
                }
                return { s: `${wrap(ex(l), 11)} ** ${wrap(ex(r), 10)}`, p: 10 };
            }
        }
        return bail('operator ' + op);
    };

    const contains = (e: Extract<E, { k: 'bin' }>): R => {
        const ct = ty(e.r);
        const it = ty(e.l);
        const neg = e.op === 'notin';
        if (ct === 'list' && typed) bail('list');
        if (typed && (ct !== 'str' || it !== 'str')) bail('contains');
        const c = ex(e.r);
        const i = ex(e.l);
        if (t === 'python')
            return { s: `${wrap(i, 6)} ${neg ? 'not in' : 'in'} ${wrap(c, 6)}`, p: 5 };
        let pos: R;
        switch (t) {
            case 'javascript': case 'typescript':
                if (ct === 'dict') bail('in on object');
                pos = { s: `${wrap(c, 12)}.includes(${i.s})`, p: 12 };
                break;
            case 'ruby': pos = { s: `${wrap(c, 12)}.include?(${i.s})`, p: 12 }; break;
            case 'php':
                if (ct === 'str') pos = fun('str_contains', [c, i]);
                else if (ct === 'list') pos = fun('in_array', [i, c]);
                else if (ct === 'dict') pos = fun('array_key_exists', [i, c]);
                else return bail('unknown container');
                break;
            case 'java': pos = { s: `${wrap(c, 12)}.contains(${i.s})`, p: 12 }; break;
            case 'csharp': pos = { s: `${wrap(c, 12)}.Contains(${i.s})`, p: 12 }; break;
            case 'kotlin': pos = { s: `${wrap(c, 12)}.contains(${i.s})`, p: 12 }; break;
            case 'swift': pos = { s: `${wrap(c, 12)}.contains(${i.s})`, p: 12 }; break;
            case 'go': imports.add('strings'); pos = fun('strings.Contains', [c, i]); break;
            case 'cpp': imports.add('string'); pos = { s: `${wrap(c, 12)}.find(${i.s}) != std::string::npos`, p: 5 }; break;
            default: return bail('contains');
        }
        if (!neg) return pos;
        if (t === 'cpp') return { s: `${wrap(c, 12)}.find(${i.s}) == std::string::npos`, p: 5 };
        return { s: `!${wrap(pos, 9)}`, p: 9 };
    };

    const binEx = (e: Extract<E, { k: 'bin' }>): R => {
        const { op, l, r } = e;
        if (op === 'and' || op === 'or') {
            const a = truthy(l);
            const b = truthy(r);
            const p = op === 'and' ? 3 : 2;
            const sym = t === 'python' ? (op === 'and' ? ' and ' : ' or ') : op === 'and' ? ' && ' : ' || ';
            return { s: `${wrap(a, p)}${sym}${wrap(b, p + 1)}`, p };
        }
        if (op === 'in' || op === 'notin') return contains(e);
        const lt = ty(l);
        const rt = ty(r);
        if (CMP.has(op)) {
            if (['list', 'dict'].includes(lt) || ['list', 'dict'].includes(rt)) bail('collection comparison');
            if (typed) {
                if (lt === 'null' || rt === 'null') bail('null comparison');
                if (lt !== rt && !(NUM(lt) && NUM(rt))) bail('comparison types');
                if ((lt === 'bool' || lt === 'str') && op !== '==' && op !== '!=' && (t === 'java' || lt === 'bool')) bail('ordering');
                if (lt === 'str' && t === 'java') {
                    const a = ex(l);
                    const b = ex(r);
                    const s = `${wrap(a, 12)}.equals(${b.s})`;
                    return op === '==' ? { s, p: 12 } : { s: `!${s}`, p: 9 };
                }
            }
            const nullSide = l.k === 'null' || r.k === 'null';
            let sym: string = op;
            if (js) sym = op === '==' ? '===' : op === '!=' ? '!==' : op;
            if (t === 'php' && nullSide) sym = op === '==' ? '===' : '!==';
            const fl = typed && lt !== rt && explicitMix;
            const a = fl ? conv(l, 'float') : ex(l);
            const b = fl ? conv(r, 'float') : ex(r);
            return { s: `${wrap(a, 6)} ${sym} ${wrap(b, 6)}`, p: 5 };
        }
        if (op === '+') {
            const strish = (x: Ty, y: Ty) => x === 'str' && (y === 'str' || y === 'any');
            if (strish(lt, rt) || strish(rt, lt)) {
                if ((t === 'php' || typed) && !(lt === 'str' && rt === 'str')) bail('string concatenation');
                if (t === 'rust') bail('string concatenation');
                const a = ex(l);
                const b = ex(r);
                if (t === 'php') return { s: `${wrap(a, 6)} . ${wrap(b, 7)}`, p: 6 };
                if (t === 'cpp') {
                    const sa = l.k === 'str' ? `std::string(${a.s})` : wrap(a, 7);
                    return { s: `${sa} + ${wrap(b, 8)}`, p: 7 };
                }
                return { s: `${wrap(a, 7)} + ${wrap(b, 8)}`, p: 7 };
            }
            if (t === 'php' && (lt === 'any' || rt === 'any')) bail('ambiguous + in PHP');
        }
        return arith(e, lt, rt);
    };

    const callEx = (e: CallE): R => {
        if (!e.b) {
            const s = fns.get(e.fn);
            prep(e);
            if (s) res(e.fn, true);
            if (t === 'rust' && e.args.some((a) => a.k === 'tpl')) bail('String vs &str in Rust');
            if (typed) return fun(e.fn, e.args.map((a, i) => conv(a, s!.ps[i]!)));
            return fun(e.fn, e.args.map((a) => ex(a)));
        }
        const a0 = e.args[0];
        const t0 = a0 ? ty(a0) : 'null';
        const strLike = t0 === 'str' || t0 === 'list' || t0 === 'dict' || t0 === 'any';
        switch (e.fn) {
            case 'len': {
                if (!strLike) bail('len');
                if (typed && t0 !== 'str') bail('len');
                const r = ex(a0);
                switch (t) {
                    case 'python': return fun('len', [r]);
                    case 'javascript': case 'typescript':
                        if (t0 === 'dict') bail('len of object');
                        return { s: `${wrap(r, 12)}.length`, p: 12 };
                    case 'ruby': return { s: `${wrap(r, 12)}.length`, p: 12 };
                    case 'php':
                        if (t0 === 'str') return fun('strlen', [r]);
                        if (t0 === 'any') bail('len');
                        return fun('count', [r]);
                    case 'java': return { s: `${wrap(r, 12)}.length()`, p: 12 };
                    case 'csharp': return { s: `${wrap(r, 12)}.Length`, p: 12 };
                    case 'cpp': return { s: `(int) ${wrap(r, 12)}.size()`, p: 9 };
                    case 'go': return fun('len', [r]);
                    case 'kotlin': return { s: `${wrap(r, 12)}.length`, p: 12 };
                    case 'swift': return { s: `${wrap(r, 12)}.count`, p: 12 };
                }
                return bail('len');
            }
            case 'str': {
                const r = ex(a0);
                if (t0 === 'str') return r;
                if (typed && !SIMPLE.has(t0)) bail('str');
                switch (t) {
                    case 'python': return fun('str', [r]);
                    case 'javascript': case 'typescript': return fun('String', [r]);
                    case 'ruby': return { s: `${wrap(r, 12)}.to_s`, p: 12 };
                    case 'php': return fun('strval', [r]);
                    case 'java': return fun('String.valueOf', [r]);
                    case 'csharp': return { s: `${wrap(r, 12)}.ToString()`, p: 12 };
                    case 'cpp': if (t0 === 'bool') bail('bool to string'); imports.add('string'); return fun('std::to_string', [r]);
                    case 'go': imports.add('fmt'); return fun('fmt.Sprint', [r]);
                    case 'kotlin': return { s: `${wrap(r, 12)}.toString()`, p: 12 };
                    case 'swift': return fun('String', [r]);
                }
                return bail('str');
            }
            case 'int': {
                const r = ex(a0);
                if (t0 === 'int') return r;
                if (typed && t0 !== 'str' && t0 !== 'float') bail('int');
                if (!typed && !['str', 'float', 'any', 'bool'].includes(t0)) bail('int');
                const isStr = t0 === 'str';
                switch (t) {
                    case 'python': return fun('int', [r]);
                    case 'javascript': case 'typescript':
                        return t0 === 'float' ? fun('Math.trunc', [r]) : fun('parseInt', [r, atom('10')]);
                    case 'ruby': return { s: `${wrap(r, 12)}.to_i`, p: 12 };
                    case 'php': return { s: `(int) ${wrap(r, 9)}`, p: 9 };
                    case 'java': return isStr ? fun('Integer.parseInt', [r]) : { s: `(int) ${wrap(r, 9)}`, p: 9 };
                    case 'csharp': return isStr ? fun('int.Parse', [r]) : { s: `(int)${wrap(r, 9)}`, p: 9 };
                    case 'cpp': return isStr ? fun('std::stoi', [r]) : { s: `(int)${wrap(r, 9)}`, p: 9 };
                    case 'go': if (isStr) bail('Atoi returns two values'); return fun('int', [r]);
                    case 'kotlin': return { s: `${wrap(r, 12)}.toInt()`, p: 12 };
                    case 'swift': return isStr ? { s: `Int(${r.s})!`, p: 12 } : fun('Int', [r]);
                    case 'rust': if (isStr) bail('parse'); return { s: `(${r.s} as i64)`, p: 13 };
                }
                return bail('int');
            }
            case 'float': {
                const r = ex(a0);
                if (t0 === 'float') return r;
                if (typed && t0 !== 'str' && t0 !== 'int') bail('float');
                if (!typed && !['str', 'int', 'any', 'bool'].includes(t0)) bail('float');
                const isStr = t0 === 'str';
                switch (t) {
                    case 'python': return fun('float', [r]);
                    case 'javascript': case 'typescript': return fun('Number', [r]);
                    case 'ruby': return { s: `${wrap(r, 12)}.to_f`, p: 12 };
                    case 'php': return { s: `(float) ${wrap(r, 9)}`, p: 9 };
                    case 'java': return isStr ? fun('Double.parseDouble', [r]) : { s: `(double) ${wrap(r, 9)}`, p: 9 };
                    case 'csharp': return isStr ? fun('double.Parse', [r]) : { s: `(double)${wrap(r, 9)}`, p: 9 };
                    case 'cpp': return isStr ? fun('std::stod', [r]) : { s: `(double)${wrap(r, 9)}`, p: 9 };
                    case 'go': if (isStr) bail('ParseFloat returns two values'); return fun('float64', [r]);
                    case 'kotlin': return { s: `${wrap(r, 12)}.toDouble()`, p: 12 };
                    case 'swift': return isStr ? { s: `Double(${r.s})!`, p: 12 } : fun('Double', [r]);
                    case 'rust': if (isStr) bail('parse'); return atom(`(${r.s} as f64)`);
                }
                return bail('float');
            }
            case 'max':
            case 'min': {
                const ts = e.args.map(ty);
                if (!ts.every(numOk)) bail('max/min types');
                const mx = e.fn === 'max';
                if (typed) {
                    if (e.args.length !== 2) bail('max/min arity');
                    const c: Ty = ts[0] === 'int' && ts[1] === 'int' ? 'int' : 'float';
                    const [x, y] = e.args.map((a) => conv(a, c));
                    switch (t) {
                        case 'java': return fun(`Math.${e.fn}`, [x, y]);
                        case 'csharp': return fun(`Math.${mx ? 'Max' : 'Min'}`, [x, y]);
                        case 'cpp': imports.add('algorithm'); return fun(`std::${e.fn}`, [x, y]);
                        case 'go': case 'swift': return fun(e.fn, [x, y]);
                        case 'kotlin': return fun(`${e.fn}Of`, [x, y]);
                        case 'rust': return fun(c === 'int' ? `std::cmp::${e.fn}` : `f64::${e.fn}`, [x, y]);
                    }
                    return bail('max/min');
                }
                const A = e.args.map((a) => ex(a));
                if (js) return fun(`Math.${e.fn}`, A);
                if (t === 'ruby') return { s: `[${A.map((x) => x.s).join(', ')}].${e.fn}`, p: 12 };
                return fun(e.fn, A);
            }
            case 'abs': {
                if (!numOk(t0)) bail('abs');
                const r = ex(a0);
                switch (t) {
                    case 'python': case 'php': case 'swift': return fun('abs', [r]);
                    case 'javascript': case 'typescript': case 'java': return fun('Math.abs', [r]);
                    case 'ruby': return { s: `${wrap(r, 12)}.abs`, p: 12 };
                    case 'csharp': return fun('Math.Abs', [r]);
                    case 'cpp': imports.add('cmath'); imports.add('cstdlib'); return fun('std::abs', [r]);
                    case 'go': if (t0 !== 'float') bail('abs of int'); imports.add('math'); return fun('math.Abs', [r]);
                    case 'kotlin': imports.add('kotlin.math.abs'); return fun('abs', [r]);
                    case 'rust': return { s: a0.k === 'num' || a0.k === 'un' ? `(${r.s}_${t0 === 'int' ? 'i64' : 'f64'}).abs()` : `${wrap(r, 12)}.abs()`, p: 12 };
                }
                return bail('abs');
            }
        }
        return bail('builtin ' + e.fn);
    };

    const mcall = (m: string, o: R, a: R[]): R => {
        const args = a.map((x) => x.s).join(', ');
        const mem = MEM[m]?.[t];
        if (mem) return { s: `${wrap(o, 12)}.${mem.replace('@', args)}`, p: 12 };
        const fn = FUN[m]?.[t];
        if (fn) {
            if (fn.startsWith('strings.')) imports.add('strings');
            return fun(fn, [o, ...a]);
        }
        return bail('method ' + m + ' in ' + t);
    };

    const methEx = (e: Extract<E, { k: 'meth' }>): R => {
        const mt = ty(e.o);
        if (STR_RECV.has(e.m)) {
            if (mt !== 'str' && !(mt === 'any' && !typed)) bail('receiver type');
            e.args.forEach((x) => {
                const xt = ty(x);
                if (xt !== 'str' && !(xt === 'any' && !typed)) bail('argument type');
            });
        }
        if (e.m === 'append') return bail('append used as a value');
        const o = ex(e.o);
        const A = e.args.map((x) => ex(x));
        if (e.m === 'join') {
            if (typed) bail('join');
            if (!['list', 'any'].includes(mt)) bail('join receiver');
            const sep = A[0];
            if (t === 'python') return { s: `${wrap(sep, 12)}.join(${o.s})`, p: 12 };
            if (t === 'php') return fun('implode', [sep, o]);
            return { s: `${wrap(o, 12)}.join(${sep.s})`, p: 12 };
        }
        if (t === 'php' && e.m === 'split') return fun('explode', [A[0], o]);
        if (t === 'php' && e.m === 'replace') return fun('str_replace', [A[0], A[1], o]);
        if (t === 'swift' && e.m === 'replace') {
            imports.add('Foundation');
            return { s: `${wrap(o, 12)}.replacingOccurrences(of: ${A[0].s}, with: ${A[1].s})`, p: 12 };
        }
        return mcall(e.m, o, A);
    };

    const ex = (e: E): R => {
        switch (e.k) {
            case 'num':
                return atom(e.v);
            case 'str': {
                const q = t === 'python' && inTpl > 0 ? "'" : '"';
                return atom(q + esc(e.v, q) + q);
            }
            case 'tpl':
                return tplEx(e);
            case 'bool':
                return atom(t === 'python' ? (e.v ? 'True' : 'False') : String(e.v));
            case 'null':
                if (typed) bail('null');
                return atom(t === 'python' ? 'None' : t === 'ruby' ? 'nil' : 'null');
            case 'name': {
                if (strict && find(e.v) === undefined && !(!typed && fns.has(e.v)))
                    bail('unknown name ' + e.v);
                return atom(nm(e.v));
            }
            case 'list': {
                if (typed) bail('list');
                return atom(`[${e.items.map((x) => ex(x).s).join(', ')}]`);
            }
            case 'dict': {
                if (typed) bail('dict');
                const body = e.items
                    .map(([k, v]) => {
                        const val = ex(v).s;
                        if (t === 'ruby' || t === 'php') return `${ex(k).s} => ${val}`;
                        if (js && k.k !== 'str' && k.k !== 'num') return `[${ex(k).s}]: ${val}`;
                        return `${ex(k).s}: ${val}`;
                    })
                    .join(', ');
                return atom(t === 'php' ? `[${body}]` : `{${body}}`);
            }
            case 'un': {
                if (e.op === 'not') {
                    const r = truthy(e.e);
                    return t === 'python' ? { s: `not ${wrap(r, 4)}`, p: 4 } : { s: `!${wrap(r, 9)}`, p: 9 };
                }
                const xt = ty(e.e);
                if (!numOk(xt)) bail('unary operand');
                const r = ex(e.e);
                let s = wrap(r, 9);
                if (js && e.e.k === 'bin' && e.e.op === '**') s = `(${r.s})`;
                if (s.startsWith(e.op)) s = `(${s})`;
                return { s: e.op + s, p: 9 };
            }
            case 'bin':
                return binEx(e);
            case 'cond': {
                if (t === 'go') bail('ternary');
                const c = truthy(e.c);
                const at = ty(e.a);
                const bt = ty(e.b);
                let A: R;
                let B: R;
                if (typed) {
                    if (!SIMPLE.has(at) || !SIMPLE.has(bt)) bail('ternary types');
                    if (at === bt) {
                        A = ex(e.a);
                        B = ex(e.b);
                    } else if (NUM(at) && NUM(bt)) {
                        A = conv(e.a, 'float');
                        B = conv(e.b, 'float');
                    } else return bail('ternary types');
                } else {
                    A = ex(e.a);
                    B = ex(e.b);
                }
                if (t === 'python') return { s: `${wrap(A, 2)} if ${wrap(c, 2)} else ${wrap(B, 1)}`, p: 1 };
                if (t === 'kotlin') return { s: `if (${c.s}) ${A.s} else ${B.s}`, p: 1 };
                if (t === 'rust') return { s: `if ${c.s} { ${A.s} } else { ${B.s} }`, p: 1 };
                return { s: `${wrap(c, 2)} ? ${wrap(A, 2)} : ${wrap(B, 2)}`, p: 1 };
            }
            case 'call':
                return callEx(e);
            case 'meth':
                return methEx(e);
            case 'idx': {
                if (typed) bail('indexing');
                const x = lit(e.i);
                if (x !== null && x < 0) bail('negative index');
                const ot = ty(e.o);
                if (t === 'php' && ot === 'any') bail('indexing');
                return { s: `${wrap(ex(e.o), 12)}[${ex(e.i).s}]`, p: 12 };
            }
        }
    };

    /* ---------- statements ---------- */
    const cmt = (s: S) => (s.tc === undefined ? '' : (t === 'python' || t === 'ruby' ? '  #' : ' //') + s.tc);
    const CB = cfg.brace ? '}' : t === 'ruby' ? 'end' : '';
    const paren = t === 'go' || t === 'swift' || t === 'rust' || t === 'python' || t === 'ruby' ? (s: string) => s : (s: string) => `(${s})`;

    const body = (b: S[]) => {
        let gap = false;
        let any = false;
        for (const s of b) {
            if (s.k === 'blank') {
                gap = any;
                continue;
            }
            if (gap) put('');
            gap = false;
            any = true;
            if (depth === hDepth) topIdx = lines.length;
            stmt(s);
        }
    };
    const sub = (b: S[], vars: [string, Ty][] = []) => {
        depth++;
        scopes.push(new Map(vars));
        const n0 = lines.length;
        body(b);
        if (t === 'python' && lines.slice(n0).every((l) => !l.trim())) put('pass');
        scopes.pop();
        depth--;
    };

    const printStmt = (e: CallE): string => {
        if (e.args.some((x) => ['bool', 'null', 'float', 'list', 'dict'].includes(ty(x))) && from !== t)
            note(
                'Booleans, null, whole-number floats and lists may print differently in the target language (e.g. True/true, 5.0/5).',
                'القيم المنطقية وnull والأعداد العشرية الصحيحة والقوائم قد تُطبع بشكل مختلف في اللغة الهدف (مثل True/true و 5.0/5).',
            );
        const R = e.args.map((x) => ex(x));
        const j = R.map((r) => r.s).join(', ');
        const one = R[0]?.s ?? '';
        switch (t) {
            case 'python': return `print(${j})`;
            case 'javascript': case 'typescript': return `console.log(${j});`;
            case 'ruby': return R.length > 1 ? `puts([${j}].join(" "))` : `puts(${one})`;
            case 'php': {
                const parts: string[] = [];
                R.forEach((r, i) => {
                    if (i) parts.push('" "');
                    parts.push(r.s);
                });
                return `echo ${[...parts, 'PHP_EOL'].join(', ')};`;
            }
            case 'java': case 'csharp': case 'kotlin': {
                const body = R.length > 1 ? ['""', ...R.map((r) => wrap(r, 8))].join(' + " " + ').replace('"" + " " + ', '"" + ') : one;
                return t === 'java' ? `System.out.println(${body});` : t === 'csharp' ? `Console.WriteLine(${body});` : `println(${body})`;
            }
            case 'cpp':
                imports.add('iostream');
                return R.length ? `std::cout << ${R.map((r) => wrap(r, 7)).join(' << " " << ')} << std::endl;` : 'std::cout << std::endl;';
            case 'go': imports.add('fmt'); return `fmt.Println(${j})`;
            case 'swift': return `print(${j})`;
            case 'rust': {
                if (!R.length) return 'println!();';
                if (R.length === 1 && one.startsWith('format!(') && one.endsWith(')')) return `println!(${one.slice(8, -1)});`;
                return `println!("${R.map(() => '{}').join(' ')}", ${j});`;
            }
        }
        return bail('print');
    };

    const declNoInit = (x: Ty, n: string): string => {
        switch (t) {
            case 'go': return `var ${n} ${tyn(x)}`;
            case 'kotlin': case 'swift': return `var ${n}: ${tyn(x)}`;
            case 'rust': return `let mut ${n}: ${tyn(x)};`;
            default: return `${tyn(x)} ${n};`;
        }
    };

    const stmt = (s: S): void => {
        const c = cmt(s);
        switch (s.k) {
            case 'blank':
                return;
            case 'cmt':
                put(CM + s.text);
                return;
            case 'pass':
                if (t === 'python') put('pass' + c);
                else if (c) put(CM + s.tc);
                return;
            case 'brk':
                put('break' + semi + c);
                return;
            case 'cont':
                put((t === 'ruby' ? 'next' : 'continue') + semi + c);
                return;
            case 'expr': {
                const e = s.e;
                if (e.k === 'call' && e.b && e.fn === 'print') put(printStmt(e) + c);
                else if (e.k === 'meth' && e.m === 'append') {
                    if (typed) bail('list append');
                    const o = ex(e.o);
                    const v = ex(e.args[0]);
                    if (t === 'php') put(`array_push(${o.s}, ${v.s});` + c);
                    else put(`${wrap(o, 12)}.${t === 'python' ? 'append' : 'push'}(${v.s})${semi}` + c);
                } else put(ex(e).s + semi + c);
                return;
            }
            case 'ret': {
                const fn = cur;
                if (!fn) return bail('return outside a function');
                let rt: Ty = 'null';
                if (s.e) rt = ty(s.e);
                if (typed && !(rt === 'null' || SIMPLE.has(rt))) bail('return type');
                if (t === 'rust' && rt === 'str') bail('returning strings in Rust');
                if (fn.ret === undefined) fn.ret = rt;
                else if (typed ? !assignable(rt, fn.ret) : false) bail('return type mismatch');
                else if (!typed) fn.ret = merge(fn.ret, rt);
                const fr: Ty = fn.ret;
                if (typed && (fr === 'null') !== (rt === 'null')) bail('return value mismatch');
                if (!s.e) put('return' + semi + c);
                else put(`return ${typed ? conv(s.e, fr).s : ex(s.e).s}${semi}` + c);
                return;
            }
            case 'assign': {
                res(s.n);
                const isNull = s.e.k === 'null';
                if (t === 'rust' && s.e.k === 'tpl') bail('String vs &str in Rust');
                const T0 = ty(s.e);
                const prev = find(s.n);
                const h = hoisted.get(s.n);
                const VT: Ty = s.t && s.t !== 'any' ? s.t : T0;
                if (typed) {
                    if (isNull && !s.t) bail('declaration without a type');
                    if (!SIMPLE.has(VT)) bail('variable type');
                    if (!isNull && !assignable(T0, VT)) bail('initial value type');
                }
                if (h && !h.done) {
                    h.done = true;
                    const decl = js ? `let ${s.n};` : declNoInit(VT, s.n);
                    lines.splice(topIdx, 0, cfg.ind.repeat(hDepth) + decl);
                    scopes[fnBase].set(s.n, isNull && !typed ? 'any' : VT);
                    if (isNull) return;
                    put(`${nm(s.n)} = ${typed ? conv(s.e, VT).s : ex(s.e).s}${semi}` + c);
                    return;
                }
                if (prev !== undefined) {
                    if (isNull) return;
                    if (typed && (!SIMPLE.has(prev) || !assignable(T0, prev))) bail('assignment type');
                    const rhs = typed ? conv(s.e, prev).s : ex(s.e).s;
                    if (!typed) setTy(s.n, T0);
                    put(`${nm(s.n)} = ${rhs}${semi}` + c);
                    return;
                }
                const rhs = isNull ? '' : typed ? conv(s.e, VT).s : ex(s.e).s;
                const n = nm(s.n);
                let line: string;
                switch (t) {
                    case 'python': line = `${n} = ${isNull ? 'None' : rhs}`; break;
                    case 'ruby': line = `${n} = ${isNull ? 'nil' : rhs}`; break;
                    case 'php': line = `${n} = ${isNull ? 'null' : rhs};`; break;
                    case 'javascript': case 'typescript': line = isNull ? `let ${n};` : `let ${n} = ${rhs};`; break;
                    case 'java': case 'csharp': case 'cpp': line = isNull ? declNoInit(VT, n) : `${tyn(VT)} ${n} = ${rhs};`; break;
                    case 'go': line = isNull ? declNoInit(VT, n) : `${n} := ${rhs}`; break;
                    case 'kotlin': case 'swift': line = isNull ? declNoInit(VT, n) : `var ${n} = ${rhs}`; break;
                    default: line = isNull ? declNoInit(VT, n) : `let mut ${n}: ${tyn(VT)} = ${rhs};`;
                }
                const sc = t === 'python' || t === 'ruby' || t === 'php' ? scopes[fnBase] : scopes[scopes.length - 1];
                sc.set(s.n, isNull && !typed ? 'any' : VT);
                put(line + c);
                return;
            }
            case 'aug': {
                const prev = find(s.n);
                if (strict && prev === undefined) bail('undeclared variable ' + s.n);
                const node: E = { k: 'bin', op: s.op, l: { k: 'name', v: s.n }, r: s.e };
                const T0 = ty(node);
                const pv = prev ?? 'any';
                if (typed && (!SIMPLE.has(pv) || !assignable(T0, pv))) bail('compound assignment type');
                const full = ex(node);
                const compound =
                    s.op === '+' || s.op === '-' || s.op === '*' || s.op === '%' ||
                    (s.op === '/' && !typed && t !== 'ruby') ||
                    (s.op === '//' && t === 'python') ||
                    (s.op === '**' && (t === 'python' || js || t === 'php'));
                let line: string;
                if (compound) {
                    const rhs = typed ? conv(s.e, pv) : ex(s.e);
                    const op = t === 'php' && s.op === '+' && pv === 'str' ? '.' : s.op;
                    line = `${nm(s.n)} ${op}= ${rhs.s}${semi}`;
                } else line = `${nm(s.n)} = ${full.s}${semi}`;
                if (!typed) setTy(s.n, T0);
                put(line + c);
                return;
            }
            case 'if': {
                let n: IfS = s;
                let first = true;
                for (; ;) {
                    const cond = truthy(n.c);
                    let head: string;
                    if (t === 'python') head = `${first ? 'if' : 'elif'} ${cond.s}:`;
                    else if (t === 'ruby') head = `${first ? 'if' : 'elsif'} ${cond.s}`;
                    else head = `${first ? '' : '} else '}if ${paren(cond.s)} {`;
                    put(head + (first ? c : ''));
                    sub(n.then);
                    const e = n.els;
                    if (!e) break;
                    if (e.length === 1 && e[0].k === 'if' && e[0].elif) {
                        n = e[0] as IfS;
                        first = false;
                        continue;
                    }
                    put(t === 'python' ? 'else:' : t === 'ruby' ? 'else' : '} else {');
                    sub(e);
                    break;
                }
                if (CB) put(CB);
                return;
            }
            case 'while': {
                const cond = truthy(s.c);
                if (t === 'python') put(`while ${cond.s}:` + c);
                else if (t === 'ruby') put(`while ${cond.s}` + c);
                else if (t === 'go') put(`for ${cond.s} {` + c);
                else put(`while ${paren(cond.s)} {` + c);
                sub(s.body);
                if (CB) put(CB);
                return;
            }
            case 'range': {
                res(s.v);
                const at = ty(s.a);
                const bt = ty(s.b);
                const intOk = (x: Ty) => x === 'int' || (!typed && x === 'any');
                if (!intOk(at) || !intOk(bt)) bail('range bounds');
                const a = ex(s.a);
                const b = ex(s.b);
                const v = s.v;
                const st = s.step;
                const asc = st > 0;
                const n = nm(v);
                const upd = st === 1 ? `${n}++` : st === -1 ? `${n}--` : `${n} ${asc ? '+=' : '-='} ${Math.abs(st)}`;
                const cmpOp = asc ? '<' : '>';
                const lb = lit(s.b);
                let head: string;
                switch (t) {
                    case 'python': {
                        const args = st === 1 ? (lit(s.a) === 0 ? b.s : `${a.s}, ${b.s}`) : `${a.s}, ${b.s}, ${st}`;
                        head = `for ${v} in range(${args}):`;
                        break;
                    }
                    case 'javascript': case 'typescript':
                        head = `for (let ${v} = ${a.s}; ${v} ${cmpOp} ${wrap(b, 6)}; ${upd}) {`;
                        break;
                    case 'php':
                        head = `for (${n} = ${a.s}; ${n} ${cmpOp} ${wrap(b, 6)}; ${upd}) {`;
                        break;
                    case 'java': case 'csharp': case 'cpp':
                        head = `for (int ${v} = ${a.s}; ${v} ${cmpOp} ${wrap(b, 6)}; ${upd}) {`;
                        break;
                    case 'go':
                        head = `for ${v} := ${a.s}; ${v} ${cmpOp} ${wrap(b, 6)}; ${upd} {`;
                        break;
                    case 'kotlin':
                        head = asc
                            ? `for (${v} in ${wrap(a, 9)} until ${wrap(b, 7)}${st !== 1 ? ` step ${st}` : ''}) {`
                            : `for (${v} in ${wrap(a, 9)} downTo ${lb !== null ? lb + 1 : wrap(b, 7) + ' + 1'}${st !== -1 ? ` step ${-st}` : ''}) {`;
                        break;
                    case 'swift':
                        head = st === 1 ? `for ${v} in ${wrap(a, 9)}..<${wrap(b, 9)} {` : `for ${v} in stride(from: ${a.s}, to: ${b.s}, by: ${st}) {`;
                        break;
                    case 'rust': {
                        if (asc) head = st === 1 ? `for ${v} in ${wrap(a, 9)}..${wrap(b, 9)} {` : `for ${v} in (${a.s}..${b.s}).step_by(${st}) {`;
                        else {
                            const lo = lb !== null ? String(lb + 1) : `${wrap(b, 7)} + 1`;
                            head = `for ${v} in (${lo}..=${a.s}).rev()${st !== -1 ? `.step_by(${-st})` : ''} {`;
                        }
                        break;
                    }
                    default: {
                        // ruby
                        if (st === 1) head = `for ${v} in ${wrap(a, 9)}...${wrap(b, 9)}`;
                        else {
                            const end = asc ? (lb !== null ? String(lb - 1) : `${wrap(b, 7)} - 1`) : lb !== null ? String(lb + 1) : `${wrap(b, 7)} + 1`;
                            head = `for ${v} in ${wrap(a, 12)}.step(${end}, ${st})`;
                        }
                    }
                }
                put(head + c);
                sub(s.body, [[v, 'int']]);
                if (CB) put(CB);
                return;
            }
            case 'each': {
                if (typed) bail('iteration over collections');
                res(s.v);
                const it = ty(s.it);
                if (it === 'dict') bail('iterating a dictionary');
                if (t === 'php' && (it === 'str' || it === 'any')) bail('foreach over this type');
                const r = ex(s.it);
                const v = s.v;
                let head: string;
                switch (t) {
                    case 'python': head = `for ${v} in ${r.s}:`; break;
                    case 'ruby': head = `for ${v} in ${it === 'str' ? wrap(r, 12) + '.chars' : r.s}`; break;
                    case 'php': head = `foreach (${r.s} as ${nm(v)}) {`; break;
                    default: head = `for (const ${v} of ${r.s}) {`;
                }
                put(head + c);
                sub(s.body, [[v, it === 'str' ? 'str' : 'any']]);
                if (CB) put(CB);
                return;
            }
            case 'func': {
                if (!fns.has(s.n) || fns.get(s.n)!.node !== s) {
                    if (typed) bail('nested function');
                    mk(s);
                }
                if (lazy) return;
                emitFn(fns.get(s.n)!, depth);
                return;
            }
        }
    };

    /* ---------- functions ---------- */
    const mk = (n: FnS): Sig => {
        if (fns.has(n.n)) bail('duplicate function ' + n.n);
        const sig: Sig = {
            node: n,
            ps: n.ps.map((p) => (p.t && p.t !== 'any' ? p.t : undefined)),
            ret: n.ret && n.ret !== 'any' ? n.ret : undefined,
            done: false,
            busy: false,
            lines: [],
            head: '',
            pre: [],
        };
        fns.set(n.n, sig);
        order.push(sig);
        return sig;
    };

    const hoistFor = (b: S[], pars: string[]) => {
        if (!js && !typed) return;
        const first = new Map<string, number[]>();
        const seen = new Map<string, number[][]>();
        let ids = 0;
        const mention = (n: string, p: number[]) => {
            const a = seen.get(n) ?? [];
            a.push(p);
            seen.set(n, a);
        };
        const walk = (blk: S[], p: number[]) => {
            for (const s of blk) {
                const m = (e: E) => forNames(e, (n) => mention(n, p));
                switch (s.k) {
                    case 'assign':
                        m(s.e);
                        if (!first.has(s.n)) first.set(s.n, p);
                        mention(s.n, p);
                        break;
                    case 'aug': m(s.e); mention(s.n, p); break;
                    case 'expr': m(s.e); break;
                    case 'ret': if (s.e) m(s.e); break;
                    case 'if':
                        m(s.c);
                        walk(s.then, [...p, ++ids]);
                        if (s.els) walk(s.els, [...p, ++ids]);
                        break;
                    case 'while': m(s.c); walk(s.body, [...p, ++ids]); break;
                    case 'range': m(s.a); m(s.b); walk(s.body, [...p, ++ids]); break;
                    case 'each': m(s.it); walk(s.body, [...p, ++ids]); break;
                    default: break;
                }
            }
        };
        walk(b, []);
        for (const [n, fp] of first) {
            if (pars.includes(n) || fp.length === 0) continue;
            if ((seen.get(n) ?? []).every((q) => fp.every((x, i) => q[i] === x))) continue;
            res(n);
            scopes[fnBase].set(n, 'any');
            hoisted.set(n, { done: false });
        }
    };

    const emitFn = (s: Sig, base: number) => {
        const n = s.node;
        s.busy = true;
        res(n.n, true);
        const saved = { lines, depth, scopes, fnBase, cur, hoisted, inTpl, topIdx, hDepth };
        lines = [];
        depth = base + 1;
        hDepth = base + 1;
        topIdx = 0;
        inTpl = 0;
        const sc = new Map<string, Ty>();
        n.ps.forEach((p, i) => {
            res(p.n);
            const pt = s.ps[i];
            if (typed && (pt === undefined || !SIMPLE.has(pt))) bail('parameter type of ' + n.n);
            sc.set(p.n, pt ?? 'any');
        });
        scopes = strict ? [sc] : [...scopes, sc];
        fnBase = scopes.length - 1;
        cur = s;
        hoisted = new Map();
        hoistFor(n.body, n.ps.map((p) => p.n));
        body(n.body);
        if (s.ret === undefined) s.ret = 'null';
        let bodyLines = lines;
        lines = saved.lines;
        depth = saved.depth;
        scopes = saved.scopes;
        fnBase = saved.fnBase;
        cur = saved.cur;
        hoisted = saved.hoisted;
        inTpl = saved.inTpl;
        topIdx = saved.topIdx;
        hDepth = saved.hDepth;
        if (t === 'python' && bodyLines.every((l) => !l.trim())) bodyLines.push(cfg.ind.repeat(base + 1) + 'pass');

        const pn = n.ps.map((p) => p.n);
        const r = s.ret;
        const pty = (i: number): Ty => s.ps[i] ?? 'any';
        const rt = !typed || r === 'null' || r === 'any' ? 'void' : tyn(r);
        let head: string;
        switch (t) {
            case 'python':
                head = `def ${n.n}(${n.ps.map((p) => p.n + (p.t && p.t !== 'any' ? ': ' + PYT[p.t] : '')).join(', ')})${n.ret && n.ret !== 'any' ? ' -> ' + PYT[n.ret] : ''}:`;
                break;
            case 'javascript':
                head = `function ${n.n}(${pn.join(', ')}) {`;
                break;
            case 'typescript':
                head = `function ${n.n}(${n.ps.map((p) => `${p.n}: ${TST[p.t ?? 'any']}`).join(', ')})${n.ret ? ': ' + TST[n.ret] : ''} {`;
                break;
            case 'ruby':
                head = `def ${n.n}(${pn.join(', ')})`;
                break;
            case 'php':
                head = `function ${n.n}(${pn.map((x) => '$' + x).join(', ')}) {`;
                break;
            case 'java': case 'csharp':
                head = `static ${rt} ${n.n}(${pn.map((x, i) => `${tyn(pty(i))} ${x}`).join(', ')}) {`;
                break;
            case 'cpp':
                head = `${rt} ${n.n}(${pn.map((x, i) => `${tyn(pty(i))} ${x}`).join(', ')}) {`;
                break;
            case 'go':
                head = `func ${n.n}(${pn.map((x, i) => `${x} ${tyn(pty(i))}`).join(', ')})${r === 'null' ? '' : ' ' + tyn(r)} {`;
                break;
            case 'kotlin':
                head = `fun ${n.n}(${pn.map((x, i) => `${x}: ${tyn(pty(i))}`).join(', ')})${r === 'null' ? '' : ': ' + tyn(r)} {`;
                break;
            case 'swift':
                head = `func ${n.n}(${pn.map((x, i) => `_ ${x}: ${tyn(pty(i))}`).join(', ')})${r === 'null' ? '' : ' -> ' + tyn(r)} {`;
                break;
            default:
                head = `fn ${n.n}(${pn.map((x, i) => `${x}: ${tyn(pty(i))}`).join(', ')})${r === 'null' ? '' : ' -> ' + tyn(r)} {`;
        }
        s.head = head;
        const ind = cfg.ind.repeat(base);
        const out = [ind + head, ...bodyLines];
        if (CB) out.push(ind + CB);
        s.lines = out;
        s.done = true;
        s.busy = false;
        if (!lazy) lines.push(...out);
    };

    /* ---------- run ---------- */
    const mainStmts: S[] = [];
    let pend: S[] = [];
    for (const s of prog) {
        if (s.k === 'func') {
            const sig = mk(s);
            sig.pre = pend.filter((x) => x.k === 'cmt').map((x) => (x as { text: string }).text);
            pend = [];
            if (!lazy) mainStmts.push(s);
        } else if (s.k === 'blank' || s.k === 'cmt') {
            pend.push(s);
            if (!lazy) mainStmts.push(s);
        } else {
            mainStmts.push(...pend, s);
            pend = [];
        }
    }
    if (lazy) mainStmts.push(...pend);
    else {
        mainStmts.length = 0;
        mainStmts.push(...prog);
    }

    const mainDepth = t === 'java' || t === 'csharp' ? 2 : t === 'swift' ? 0 : typed ? 1 : 0;
    depth = mainDepth;
    hDepth = mainDepth;
    scopes = [new Map()];
    fnBase = 0;
    hoistFor(mainStmts, []);
    body(mainStmts);
    if (lazy) for (const s of order) if (!s.done) emitFn(s, fnDepth);

    const mainLines = lines;
    if (!lazy) return { code: mainLines.join('\n'), notes: notes.length ? notes : undefined };

    const fl: string[] = [];
    for (const s of order) {
        fl.push(...s.pre.map((x) => cfg.ind.repeat(fnDepth) + CM + x), ...s.lines, '');
    }
    while (fl.length && !fl[fl.length - 1]) fl.pop();
    const hasMain = mainLines.some((l) => l.trim());
    const out: string[] = [];
    const block = (head: string, tail: string, extra: string[] = []) => {
        if (!hasMain) return;
        if (fl.length) out.push('');
        out.push(head, ...mainLines, ...extra, tail);
    };
    switch (t) {
        case 'java':
            out.push('public class Main {', ...fl);
            if (hasMain) {
                if (fl.length) out.push('');
                out.push('    public static void main(String[] args) {', ...mainLines, '    }');
            }
            out.push('}');
            break;
        case 'csharp':
            out.push('using System;', '', 'class Program {', ...fl);
            if (hasMain) {
                if (fl.length) out.push('');
                out.push('    static void Main() {', ...mainLines, '    }');
            }
            out.push('}');
            break;
        case 'cpp': {
            const inc = ['iostream', 'string', 'cmath', 'algorithm', 'cstdlib'].filter((x) => imports.has(x));
            if (inc.length) out.push(...inc.map((x) => `#include <${x}>`), '');
            const protos = order.map((s) => s.head.replace(/ \{$/, ';'));
            if (protos.length) out.push(...protos, '');
            out.push(...fl);
            block('int main() {', '}', ['    return 0;']);
            break;
        }
        case 'go': {
            out.push('package main', '');
            const im = ['fmt', 'math', 'strings'].filter((x) => imports.has(x));
            if (im.length === 1) out.push(`import "${im[0]}"`, '');
            else if (im.length > 1) out.push('import (', ...im.map((x) => `\t"${x}"`), ')', '');
            out.push(...fl);
            block('func main() {', '}');
            break;
        }
        case 'kotlin': {
            const im = [...imports].filter((x) => x.startsWith('kotlin.'));
            if (im.length) out.push(...im.map((x) => `import ${x}`), '');
            out.push(...fl);
            block('fun main() {', '}');
            break;
        }
        case 'swift':
            if (imports.has('Foundation')) out.push('import Foundation', '');
            out.push(...fl);
            if (hasMain) {
                if (fl.length) out.push('');
                out.push(...mainLines);
            }
            break;
        case 'php':
            out.push('<?php', '');
            if (fl.length) out.push(...fl, '');
            out.push(...mainLines);
            break;
        default:
            out.push(...fl);
            block('fn main() {', '}');
    }
    return { code: out.join('\n'), notes: notes.length ? notes : undefined };
}

/* ================================================================== */
export function simpleTranslate(
    src: string,
    from: LangId,
    to: LangId,
): LocalResult | null {
    const f = norm(from);
    const t = norm(to);
    if (f === t || !SOURCES.includes(f as Src) || !TARGETS.includes(t as Tg)) return null;
    let code = src.replace(/\r\n?/g, '\n').trimEnd();
    if (f === 'python') code = code.replace(/\t/g, '    ');
    if (!code.trim() || code.length > MAX_CHARS) return null;
    if (code.split('\n').length > MAX_LINES) return null;
    if (/"""|'''/.test(code)) return null;
    try {
        const prog = f === 'python' ? parsePy(code) : parseJs(code);
        if (!prog.some(isCode)) return null;
        return generate(prog, t as Tg, f as Src);
    } catch (e) {
        const dbg = (globalThis as { __ST_DEBUG?: boolean }).__ST_DEBUG;
        if (typeof console !== 'undefined' && (dbg || !(e instanceof Bail)))
            console.debug('simpleTranslate:', e instanceof Bail ? 'bail: ' + e.message : e);
        return null; // Bail (or any unexpected problem) -> use the AI
    }
}