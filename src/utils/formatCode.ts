import type { Plugin } from 'prettier';
import type { LangId } from '../data/languages';

type Parser = 'babel' | 'typescript' | 'html';

const PARSERS: Partial<Record<LangId, Parser>> = {
  javascript: 'babel',
  typescript: 'typescript',
  html: 'html',
};

// لغات C/C++ تنتنسق بـ clang-format (Prettier ما يدعمها)
const CLANG_FILENAMES: Partial<Record<LangId, string>> = {
  c: 'main.c',
  cpp: 'main.cpp',
  objectivec: 'main.m',
};

export const canFormat = (lang: LangId): boolean =>
  PARSERS[lang] !== undefined ||
  CLANG_FILENAMES[lang] !== undefined ||
  lang === 'python';

let ruffReady: Promise<typeof import('@wasm-fmt/ruff_fmt/vite')> | null = null;
function loadRuff() {
  ruffReady ??= import('@wasm-fmt/ruff_fmt/vite').then(async (m) => {
    await m.default();
    return m;
  });
  return ruffReady;
}

let clangReady: Promise<typeof import('@wasm-fmt/clang-format/vite')> | null =
  null;
function loadClang() {
  clangReady ??= import('@wasm-fmt/clang-format/vite').then(async (m) => {
    await m.default();
    return m;
  });
  return clangReady;
}

async function pluginsFor(parser: Parser): Promise<Plugin[]> {
  if (parser === 'babel') {
    const [babel, estree] = await Promise.all([
      import('prettier/plugins/babel'),
      import('prettier/plugins/estree'),
    ]);
    return [babel, estree];
  }
  if (parser === 'html') {
    const html = await import('prettier/plugins/html');
    return [html];
  }
  const [typescript, estree] = await Promise.all([
    import('prettier/plugins/typescript'),
    import('prettier/plugins/estree'),
  ]);
  return [typescript, estree];
}

const enc = new TextEncoder();
const dec = new TextDecoder();

// ruff يرفض الكود إذا فيه "unexpected indent": نرجع السطر لمستوى السطر السابق
export function fixUnexpectedIndent(code: string, message: string): string | null {
  const m = /Unexpected indentation at byte range (\d+)\.\.(\d+)/.exec(message);
  if (!m) return null;
  const bytes = enc.encode(code);
  const start = Number(m[1]);
  // الـ offset بالبايتات (العربي ياخذ أكثر من بايت)، فنحوله لمكان بداية السطر
  const lineStart = start === 0 ? 0 : bytes.lastIndexOf(10, start - 1) + 1;
  const before = dec.decode(bytes.slice(0, lineStart));
  const lineNo = before.split('\n').length - 1;

  const lines = code.split('\n');
  let p = lineNo - 1;
  while (p >= 0 && !lines[p].trim()) p--;
  // السطر السابق ينتهي بـ ":" يعني الإزاحة مطلوبة، ما نلمسها
  if (p >= 0 && lines[p].trimEnd().endsWith(':')) return null;

  const indent = p >= 0 ? (/^[ \t]*/.exec(lines[p])?.[0] ?? '') : '';
  const fixed = indent + lines[lineNo].trimStart();
  if (fixed === lines[lineNo]) return null;
  lines[lineNo] = fixed;
  return lines.join('\n');
}

export async function formatCode(code: string, lang: LangId): Promise<string> {
  if (lang === 'python') {
    const ruff = await loadRuff();
    let src = code;
    for (let i = 0; i < 5; i++) {
      try {
        return ruff.format(src, 'main.py');
      } catch (e) {
        const msg = (e as { message?: string })?.message ?? String(e);
        const fixed = fixUnexpectedIndent(src, msg);
        if (!fixed) throw e;
        src = fixed;
      }
    }
    throw new Error('Could not fix indentation');
  }
  const filename = CLANG_FILENAMES[lang];
  if (filename) {
    const clang = await loadClang();
    return clang.format(code, filename, 'Google');
  }
  const parser = PARSERS[lang];
  if (!parser) throw new Error(`Prettier does not support ${lang}`);

  const [prettier, plugins] = await Promise.all([
    import('prettier/standalone'),
    pluginsFor(parser),
  ]);
  return prettier.format(code, {
    parser,
    plugins,
    tabWidth: 2,
    singleQuote: true,
  });
}
