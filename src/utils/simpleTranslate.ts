import type { LangId } from '../data/languages';

/**
 * Local, rule-based converter for SMALL and SIMPLE snippets (no AI, no network).
 * Supports Python <-> JavaScript. If anything looks unsupported it returns null
 * so the caller falls back to the AI translator. It never guesses.
 */

export type LocalResult = { code: string };

const MAX_LINES = 30;
const MAX_CHARS = 1500;

class Bail extends Error { }
const bail = (): never => {
    throw new Bail();
};

/* ------------------------------------------------------------------ */
/* masking: strings become placeholders so rewrites never touch them   */
/* ------------------------------------------------------------------ */
const OPEN = '\u0001';
const CLOSE = '\u0002';
const PH = /\u0001(\d+)\u0002/g;

function mask(line: string, cmt: '#' | '//') {
    const strs: string[] = [];
    let code = '';
    let comment = '';
    for (let i = 0; i < line.length;) {
        const c = line[i];
        if (line.startsWith(cmt, i)) {
            comment = line.slice(i + cmt.length).trimEnd();
            break;
        }
        if (c === '"' || c === "'" || c === '`') {
            let j = i + 1;
            while (j < line.length && line[j] !== c) j += line[j] === '\\' ? 2 : 1;
            if (j >= line.length) return bail(); // unterminated / multi-line string
            strs.push(line.slice(i, j + 1));
            code += OPEN + (strs.length - 1) + CLOSE;
            i = j + 1;
        } else {
            code += c;
            i++;
        }
    }
    return { code: code.trim(), strs, comment };
}

const splitTop = (s: string): string[] => {
    const parts: string[] = [];
    let depth = 0;
    let cur = '';
    for (const ch of s) {
        if ('([{'.includes(ch)) depth++;
        if (')]}'.includes(ch)) depth--;
        if (ch === ',' && depth === 0) {
            parts.push(cur.trim());
            cur = '';
        } else cur += ch;
    }
    if (cur.trim()) parts.push(cur.trim());
    return parts;
};

/* ------------------------------------------------------------------ */
/* Python -> JavaScript                                                */
/* ------------------------------------------------------------------ */
const PY_BAD =
    /\b(class|import|from|try|except|finally|with|lambda|yield|async|await|global|nonlocal|del|assert|raise|is|in|for|if|else|elif|while|def|input|open|sorted|reversed|enumerate|zip|map|filter|range|list|dict|set|tuple|sum|round|isinstance|type|super|self)\b|\/\/|->|:=|\b(end|sep)\s*=|\.(join|split|replace|format|sort|reverse|pop|insert|remove|extend|index|count|get|keys|values|items|startswith|endswith|find)\(|\[[^[\]]*:[^[\]]*\]/;

function pyExpr(code: string): string {
    if (PY_BAD.test(code)) bail();
    const s = code
        .replace(/\bTrue\b/g, 'true')
        .replace(/\bFalse\b/g, 'false')
        .replace(/\bNone\b/g, 'null')
        .replace(/\band\b/g, '&&')
        .replace(/\bor\b/g, '||')
        .replace(/\bnot\s+/g, '!')
        .replace(/(?<![=!<>])==(?!=)/g, '===')
        .replace(/!=(?!=)/g, '!==')
        .replace(/\bprint\(/g, 'console.log(')
        .replace(/\blen\(\s*([\w.]+)\s*\)/g, '$1.length')
        .replace(/\bstr\(/g, 'String(')
        .replace(/\bfloat\(/g, 'Number(')
        .replace(/\bint\(/g, 'parseInt(')
        .replace(/\b(max|min|abs)\(/g, 'Math.$1(')
        .replace(/\.append\(/g, '.push(')
        .replace(/\.upper\(\)/g, '.toUpperCase()')
        .replace(/\.lower\(\)/g, '.toLowerCase()')
        .replace(/\.strip\(\)/g, '.trim()');
    if (/\blen\(/.test(s)) bail();
    return s;
}

function pyInline(expr: string): string {
    const m = mask(expr, '#');
    return restorePy(pyExpr(m.code), m.strs);
}

function fToTemplate(lit: string): string {
    const inner = lit.slice(1, -1);
    if (
        inner.includes('`') ||
        /\{\{|\}\}/.test(inner) ||
        /\{[^{}]*[:!][^{}]*\}/.test(inner)
    )
        bail();
    const out = inner.replace(
        /\{([^{}]*)\}/g,
        (_m, e: string) => '${' + pyInline(e) + '}',
    );
    if (/[{}]/.test(out.replace(/\$\{[^{}]*\}/g, ''))) bail();
    return '`' + out + '`';
}

function restorePy(code: string, strs: string[]): string {
    if (/(^|[^\w])[rRbBuU]\u0001/.test(code)) bail();
    return code
        .replace(
            /(^|[^\w])[fF]\u0001(\d+)\u0002/g,
            (_m, pre: string, i: string) => pre + fToTemplate(strs[+i]),
        )
        .replace(PH, (_m, i: string) => strs[+i]);
}

type PyBlock = {
    indent: number;
    kind: 'if' | 'other';
    fn: boolean;
    scope: Set<string>;
};

function pyToJs(src: string): string {
    const lines = src.replace(/\t/g, '    ').split('\n');
    const out: string[] = [];
    const stack: PyBlock[] = [
        { indent: -1, kind: 'other', fn: true, scope: new Set() },
    ];
    const pad = () => '  '.repeat(stack.length - 1);
    let pending: number | null = null;

    const declared = (name: string) => {
        for (let i = stack.length - 1; i >= 0; i--) {
            if (stack[i].scope.has(name)) return true;
            if (stack[i].fn) break;
        }
        return false;
    };

    for (const raw of lines) {
        if (!raw.trim()) {
            out.push('');
            continue;
        }
        const indent = raw.length - raw.trimStart().length;
        const { code, strs, comment } = mask(raw.trim(), '#');
        const cmt = comment ? ` //${comment}` : '';
        if (!code) {
            out.push(pad() + '//' + comment);
            continue;
        }
        const cv = (s: string) => restorePy(pyExpr(s), strs);

        if (pending !== null) {
            if (indent <= pending) bail(); // header without a body
            pending = null;
        }

        const isElse = /^(elif\b|else\s*:)/.test(code);
        while (stack.length > 1) {
            const top = stack[stack.length - 1];
            if (indent > top.indent) break;
            if (isElse && indent === top.indent) break;
            stack.pop();
            out.push(pad() + '}');
        }
        let prefix = '';
        if (isElse) {
            const top = stack[stack.length - 1];
            if (stack.length < 2 || top.indent !== indent || top.kind !== 'if') bail();
            stack.pop();
            prefix = '} ';
        }

        /* ----- headers ----- */
        if (code.endsWith(':')) {
            let text: string;
            let kind: 'if' | 'other' = 'other';
            let fn = false;
            const scope = new Set<string>();
            let m: RegExpExecArray | null;

            if ((m = /^def\s+([A-Za-z_]\w*)\s*\(([^()]*)\)\s*:$/.exec(code))) {
                if (/[:*]/.test(m[2])) bail();
                splitTop(m[2]).forEach((p) => scope.add(p.split('=')[0].trim()));
                text = `function ${m[1]}(${cv(m[2])}) {`;
                fn = true;
            } else if ((m = /^if\s+(.+):$/.exec(code))) {
                text = `if (${cv(m[1])}) {`;
                kind = 'if';
            } else if ((m = /^elif\s+(.+):$/.exec(code))) {
                text = `${prefix}else if (${cv(m[1])}) {`;
                kind = 'if';
            } else if (/^else\s*:$/.test(code)) {
                text = `${prefix}else {`;
            } else if ((m = /^while\s+(.+):$/.exec(code))) {
                text = `while (${cv(m[1])}) {`;
            } else if (
                (m = /^for\s+([A-Za-z_]\w*)\s+in\s+range\((.*)\)\s*:$/.exec(code))
            ) {
                const v = m[1];
                const a = splitTop(m[2]);
                if (a.length < 1 || a.length > 3) bail();
                const start = a.length > 1 ? cv(a[0]) : '0';
                const end = cv(a.length > 1 ? a[1] : a[0]);
                const step = a[2] ?? '1';
                if (!/^-?\d+$/.test(step)) bail();
                const n = Number(step);
                if (n === 0) bail();
                const upd = n === 1 ? `${v}++` : n === -1 ? `${v}--` : `${v} += ${n}`;
                text = `for (let ${v} = ${start}; ${v} ${n > 0 ? '<' : '>'} ${end}; ${upd}) {`;
                scope.add(v);
            } else if ((m = /^for\s+([A-Za-z_]\w*)\s+in\s+(.+):$/.exec(code))) {
                if (/\b(enumerate|zip|reversed|sorted|map|filter)\(|\.(items|keys|values)\(/.test(m[2]))
                    bail();
                text = `for (let ${m[1]} of ${cv(m[2])}) {`;
                scope.add(m[1]);
            } else {
                return bail();
            }
            out.push(pad() + text + cmt);
            stack.push({ indent, kind, fn, scope });
            pending = indent;
            continue;
        }

        /* ----- statements ----- */
        let m: RegExpExecArray | null;
        let line: string;
        if (code === 'pass') {
            if (comment) out.push(pad() + '//' + comment);
            continue;
        } else if (code === 'break' || code === 'continue') {
            line = code + ';';
        } else if ((m = /^return\b\s*(.*)$/.exec(code))) {
            line = m[1] ? `return ${cv(m[1])};` : 'return;';
        } else if ((m = /^([A-Za-z_]\w*)\s*=(?!=)\s*(.+)$/.exec(code))) {
            if (/(?<![=!<>+\-*/%])=(?!=)/.test(m[2])) bail(); // a = b = 1
            const rhs = cv(m[2]);
            if (declared(m[1])) {
                line = `${m[1]} = ${rhs};`;
            } else {
                line = `let ${m[1]} = ${rhs};`;
                stack[stack.length - 1].scope.add(m[1]);
            }
        } else {
            if (/^[A-Za-z_][\w.]*\s*,[^=]*=(?!=)/.test(code)) bail(); // a, b = ...
            line = cv(code) + ';';
        }
        out.push(pad() + line + cmt);
    }

    if (pending !== null) bail();
    while (stack.length > 1) {
        stack.pop();
        out.push(pad() + '}');
    }
    return out.join('\n').replace(/\n{2,}(?=[ ]*\})/g, '\n');
}

/* ------------------------------------------------------------------ */
/* JavaScript -> Python                                                */
/* ------------------------------------------------------------------ */
const JS_BAD =
    /\b(class|import|export|try|catch|finally|switch|case|new|async|await|yield|typeof|instanceof|delete|void|this|function|var|let|const|of|in|Object|Array|JSON|Promise|setTimeout|setInterval|document|window|require|module|process|Symbol|Map|Set|RegExp|Date)\b|=>|\?|\.\.\.|\+\+|--|[{};]|\bMath\.(?!(max|min|abs)\()|\bconsole\.(?!log\()|\.(map|filter|reduce|forEach|slice|splice|join|split|indexOf|includes|sort|reverse|concat|find|some|every|substring|replace|charAt|pop|shift|unshift)\(/;

function jsExpr(code: string): string {
    if (JS_BAD.test(code)) bail();
    const s = code
        .replace(/\btrue\b/g, 'True')
        .replace(/\bfalse\b/g, 'False')
        .replace(/\b(null|undefined)\b/g, 'None')
        .replace(/\s*&&\s*/g, ' and ')
        .replace(/\s*\|\|\s*/g, ' or ')
        .replace(/!==/g, '!=')
        .replace(/===/g, '==')
        .replace(/!(?!=)/g, 'not ')
        .replace(/\bconsole\.log\(/g, 'print(')
        .replace(/\.push\(/g, '.append(')
        .replace(/\.toUpperCase\(\)/g, '.upper()')
        .replace(/\.toLowerCase\(\)/g, '.lower()')
        .replace(/\.trim\(\)/g, '.strip()')
        .replace(/\b([A-Za-z_]\w*)\.length\b/g, 'len($1)')
        .replace(/\bString\(/g, 'str(')
        .replace(/\bNumber\(/g, 'float(')
        .replace(/\bparseInt\(/g, 'int(')
        .replace(/\bMath\.(max|min|abs)\(/g, '$1(');
    if (/\.length\b/.test(s)) bail();
    return s;
}

function jsInline(expr: string): string {
    const m = mask(expr, '//');
    return restoreJs(jsExpr(m.code), m.strs);
}

function templateToF(lit: string): string {
    const parts = lit.slice(1, -1).split(/(\$\{[^{}]*\})/);
    const body = parts
        .map((p, i) => {
            if (i % 2 === 1) {
                const res = jsInline(p.slice(2, -1));
                if (/["'\\]/.test(res)) bail(); // quotes inside f-string expressions
                return '{' + res + '}';
            }
            return p.replace(/\{/g, '{{').replace(/\}/g, '}}').replace(/"/g, '\\"');
        })
        .join('');
    return 'f"' + body + '"';
}

function restoreJs(code: string, strs: string[]): string {
    return code.replace(PH, (_m, i: string) => {
        const lit = strs[+i];
        return lit[0] === '`' ? templateToF(lit) : lit;
    });
}

function jsToPy(src: string): string {
    const out: string[] = [];
    let depth = 0;
    let empty = false;
    const pad = () => '    '.repeat(depth);

    for (const raw of src.split('\n')) {
        if (!raw.trim()) {
            out.push('');
            continue;
        }
        const masked = mask(raw.trim(), '//');
        const { strs, comment } = masked;
        let code = masked.code;
        const cmt = comment ? `  #${comment}` : '';
        const cv = (s: string) => restoreJs(jsExpr(s), strs);

        // leading closing braces
        while (code.startsWith('}')) {
            if (depth === 0) bail();
            if (empty) out.push(pad() + 'pass');
            depth--;
            empty = false;
            code = code.slice(1).replace(/^[\s;]+/, '');
        }
        if (!code) {
            if (comment) out.push(pad() + '#' + comment);
            continue;
        }

        /* ----- headers ----- */
        if (code.endsWith('{')) {
            const body = code.slice(0, -1).trim();
            if (/[{}]/.test(body)) bail();
            let text: string;
            let m: RegExpExecArray | null;

            if ((m = /^function\s+([A-Za-z_]\w*)\s*\(([^()]*)\)$/.exec(body))) {
                text = `def ${m[1]}(${m[2].trim() ? cvParams(m[2], strs) : ''}):`;
            } else if ((m = /^if\s*\((.*)\)$/.exec(body))) {
                text = `if ${cv(m[1])}:`;
            } else if ((m = /^else\s+if\s*\((.*)\)$/.exec(body))) {
                text = `elif ${cv(m[1])}:`;
            } else if (body === 'else') {
                text = 'else:';
            } else if ((m = /^while\s*\((.*)\)$/.exec(body))) {
                text = `while ${cv(m[1])}:`;
            } else if (
                (m =
                    /^for\s*\(\s*(?:let|var|const)?\s*([A-Za-z_]\w*)\s*=\s*([^;]+);\s*([A-Za-z_]\w*)\s*(<=|>=|<|>)\s*([^;]+);\s*([A-Za-z_]\w*)\s*(\+\+|--|\+=\s*\d+|-=\s*\d+)\s*\)$/.exec(
                        body,
                    ))
            ) {
                if (m[1] !== m[3] || m[1] !== m[6]) bail();
                const op = m[4];
                const inc = m[7].replace(/\s+/g, '');
                const step =
                    inc === '++'
                        ? 1
                        : inc === '--'
                            ? -1
                            : Number(inc.slice(2)) * (inc[0] === '-' ? -1 : 1);
                const asc = op === '<' || op === '<=';
                if (step === 0 || asc !== step > 0) bail();
                const start = cv(m[2].trim());
                const e = cv(m[5].trim());
                const adj = (n: number) =>
                    /^-?\d+$/.test(e)
                        ? String(Number(e) + n)
                        : `${e} ${n > 0 ? '+' : '-'} ${Math.abs(n)}`;
                const end = op === '<=' ? adj(1) : op === '>=' ? adj(-1) : e;
                const args: string[] = [];
                if (step !== 1 || start !== '0') args.push(start);
                args.push(end);
                if (step !== 1) args.push(String(step));
                text = `for ${m[1]} in range(${args.join(', ')}):`;
            } else if (
                (m = /^for\s*\(\s*(?:let|const|var)\s+([A-Za-z_]\w*)\s+of\s+(.+)\)$/.exec(
                    body,
                ))
            ) {
                text = `for ${m[1]} in ${cv(m[2])}:`;
            } else {
                return bail();
            }
            out.push(pad() + text + cmt);
            depth++;
            empty = true;
            continue;
        }

        /* ----- statements ----- */
        if (/[{}]/.test(code)) bail();
        code = code.replace(/;$/, '').trim();
        if (code.includes(';')) bail();
        let line: string;
        let m: RegExpExecArray | null;
        if (code === 'break' || code === 'continue') {
            line = code;
        } else if ((m = /^return\b\s*(.*)$/.exec(code))) {
            line = m[1] ? `return ${cv(m[1])}` : 'return';
        } else if ((m = /^(?:let|const|var)\s+([A-Za-z_]\w*)\s*(?:=\s*(.+))?$/.exec(code))) {
            if (m[2] && /,\s*[A-Za-z_]\w*\s*=(?!=)/.test(m[2])) bail();
            line = `${m[1]} = ${m[2] ? cv(m[2]) : 'None'}`;
        } else if ((m = /^([A-Za-z_]\w*)\s*(\+\+|--)$/.exec(code))) {
            line = `${m[1]} ${m[2] === '++' ? '+=' : '-='} 1`;
        } else {
            line = cv(code);
        }
        out.push(pad() + line + cmt);
        empty = false;
    }

    if (depth !== 0) bail();
    return out.join('\n');
}

function cvParams(params: string, strs: string[]): string {
    if (/\.\.\./.test(params)) bail();
    return restoreJs(jsExpr(params), strs);
}

/* ------------------------------------------------------------------ */
export function simpleTranslate(
    src: string,
    from: LangId,
    to: LangId,
): LocalResult | null {
    const code = src.replace(/\r\n?/g, '\n').trimEnd();
    if (!code.trim() || code.length > MAX_CHARS) return null;
    if (code.split('\n').length > MAX_LINES) return null;
    if (/"""|'''/.test(code)) return null;
    const f: string = from;
    const t: string = to;
    try {
        if (f === 'python' && t === 'javascript') return { code: pyToJs(code) };
        if (f === 'javascript' && t === 'python') return { code: jsToPy(code) };
    } catch {
        return null; // Bail (or any unexpected parse problem) -> use the AI
    }
    return null;
}