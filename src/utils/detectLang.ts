import { isLangId, type LangId } from '../data/languages';

export type DetectedLang = LangId | 'json' | 'css' | 'sql' | 'powershell' | 'julia' | 'xml';

const UNSUPPORTED_DETECTED_LANGS = new Set<string>(['json', 'css', 'sql', 'powershell', 'julia', 'xml']);
const isDetectedLang = (id: string): id is DetectedLang =>
  isLangId(id) || UNSUPPORTED_DETECTED_LANGS.has(id);

type Rule = [pattern: RegExp, weight: number]; // higher weights indicate stronger signals

// Rules also recognize CSS, JSON, XML, PowerShell, and Julia so the UI can report unsupported languages.
const RULES: Record<string, Rule[]> = {
  python: [[/^\s*def \w+\(.*\)\s*(->.*)?:/m, 2], [/\bprint\(/, 1], [/\bf["']/, 2], [/__name__/, 2], [/^\s*(from \S+ )?import \S+\s*$/m, 1], [/^\s*(if|elif|else|for|while|class|try|except)\b.*:\s*$/m, 1], [/\bself\b/, 1], [/\b(None|True|False)\b/, 1]],
  javascript: [[/console\.\w+\(/, 2], [/\brequire\(|module\.exports|\bimport .* from ['"]/, 2], [/\b(document|window)\./, 2], [/\b(const|let|var)\s+\w+\s*=/, 1], [/=>/, 1], [/\bfunction\b/, 1]],
  typescript: [[/:\s*(string|number|boolean|any|void|unknown)\b/, 2], [/\binterface \w+/, 2], [/\btype \w+\s*=/, 2], [/\bas (string|number|const|any)\b/, 2], [/\benum \w+/, 1]],
  java: [[/\bpublic\s+static\s+void\s+main\b/, 2], [/System\.out\.print/, 2], [/\bimport java\./, 2], [/^\s*package [\w.]+;/m, 2], [/\bpublic\s+class\b/, 1]],
  c: [
    [/#include\s*[<"](?:assert|ctype|errno|float|inttypes|limits|locale|math|setjmp|signal|stdarg|stdbool|stddef|stdint|stdio|stdlib|string|time|wchar)\.h[>"]/i, 3],
    [/\b(?:printf|scanf|puts|putchar|malloc|calloc|realloc|free|strlen|strcmp|fopen|fclose)\s*\(/, 1],
  ],
  cpp: [[/#include\s*[<"]/, 2], [/\bstd::/, 2], [/\bcout\s*<</, 2], [/\busing namespace\b/, 2], [/\bint main\s*\(/, 1]],
  csharp: [[/\busing System/, 2], [/Console\.Write/, 2], [/\bstatic void Main\b/, 2], [/\bnamespace \w+/, 1]],
  go: [[/^package \w+/m, 2], [/\bfunc \w+\(/, 2], [/\bfmt\.\w+\(/, 2], [/:=/, 1]],
  rust: [[/\bfn \w+/, 2], [/\blet mut\b/, 2], [/println!\(/, 2], [/\buse std::/, 2]],
  kotlin: [[/\bfun\s+\w+\s*\(/, 3], [/\b(?:val|var)\s+\w+\s*:/, 2], [/\bprintln\s*\(/, 2], [/\bdata\s+class\b|\bsealed\s+(?:class|interface)\b/, 2]],
  swift: [[/\\\([^)]*\)/, 4], [/\bfunc\s+\w+\s*\(/, 3], [/\b(?:let|var)\s+\w+\s*:/, 2], [/\b(?:struct|enum|protocol|extension)\s+\w+/, 2], [/\b\w+\.first\b/, 3], [/\?\?/, 1], [/\b(?:guard|defer|nil)\b/, 1]],
  php: [[/<\?php/, 2], [/\$\w+\s*=/, 1], [/\becho\b/, 1]],
  html: [[/<!DOCTYPE html/i, 2], [/<html\b/i, 2], [/<([a-z][\w-]*)\b[^>]*>[\s\S]*<\/\1\s*>/i, 2], [/<\/(div|p|span|body|head)>/i, 1]],
  assembly: [[/^\s*(?:section\s+\.(?:text|data)|global\s+_?start)\b/im, 3], [/\b(?:mov|lea|push|pop)\s+(?:r(?:ax|bx|cx|dx)|e(?:ax|bx|cx|dx))\b/i, 2]],
  objectivec: [[/#import\s+[<"]Foundation\/Foundation\.h[>"]/, 3], [/@(?:interface|implementation|autoreleasepool)\b/, 2], [/\bNSLog\s*\(/, 2]],
  perl: [[/^\s*use\s+(?:strict|warnings)\s*;/m, 3], [/\bmy\s+\$\w+/, 2], [/\bprint\s+\$\w+/, 1]],
  bash: [[/^#!.*\b(?:bash|sh)\b/m, 3], [/\bthen\b[\s\S]*\bfi\b/, 2], [/^\s*(?:export|source)\s+\w+/m, 1]],
  haskell: [[/^\s*module\s+\w+\s+where/m, 3], [/^\s*main\s*=\s*(?:putStrLn|print)\b/m, 3], [/^\s*\w+\s*::\s*.*->/m, 2]],
  matlab: [[/^\s*function\s+\w+\s*=\s*\w+\s*\(/m, 3], [/\b(?:disp|fprintf)\s*\(/, 2], [/^\s*end\s*$/m, 1]],
  r: [[/<-\s*function\s*\(/, 3], [/\b[A-Za-z.]\w*\s*<-/, 3], [/\bpaste\s*\(/, 2], [/\bdata\.frame\s*\(/, 2], [/\blibrary\s*\(/, 1]],
  lua: [[/^\s*local\s+function\s+\w+/m, 3], [/\blocal\s+\w+\s*=/, 2], [/\.\./, 2], [/\bfunction\s+\w+[\s\S]*?\bend\b/, 2], [/\belseif\b/, 1]],
  ruby: [[/^\s*def\s+\w+/m, 2], [/\bputs\s+/, 2], [/\b(?:elsif|unless|attr_reader)\b/, 2]],
  dart: [[/^\s*import\s+['"]dart:/m, 3], [/\bvoid\s+main\s*\(/, 2], [/\b(?:final|const)\s+\w+\s*=/, 1], [/\bString\s+\w+\s*=/, 1], [/\bprint\s*\(\s*["'][^"'\n]*\$[A-Za-z_]\w*/, 2]],
  scala: [[/\bobject\s+\w+\s*(?:extends\s+\w+)?\s*\{/, 3], [/\bdef\s+\w+\s*\([^)]*\)\s*:/, 2], [/\bval\s+\w+\s*:/, 1]],
  powershell: [[/\bWrite-(?:Output|Host)\b/i, 3], [/\bGet-[A-Z]\w+/, 2], [/-\s*(?:eq|ne|gt|lt|ge|le|like|match|contains|in)\b/i, 2], [/^\s*\$\w+\s*=/m, 1]],
  elixir: [[/^\s*defmodule\s+\w+\s+do/m, 3], [/\bIO\.puts\s*\(/, 2], [/\bdefp?\s+\w+.*\bdo\b/, 1]],
  julia: [[/^\s*function\s+\w+\s*\([^)]*\)\s*$/m, 3], [/\bprintln\s*\(/, 2], [/\bprintln\s*\(\s*["'][^"'\n]*\$[A-Za-z_]\w*/, 2], [/^\s*using\s+\w+/m, 1]],
  css: [[/[.#]?[\w-]+\s*\{[^}]*:\s*[^}]*;/, 2]],
  sql: [[/\bSELECT\b/i, 2], [/\b(INSERT INTO|CREATE TABLE|UPDATE \w+ SET)\b/i, 2]],
};

function isJson(src: string) {
  const s = src.trim();
  if (!/^[[{]/.test(s)) return false;
  try { JSON.parse(s); return true; } catch { return false; }
}

/** Most likely language, or null when unsure. */
export function detectLang(code: string): DetectedLang | null {
  if (code.trim().length < 6) return null;
  if (isJson(code)) return 'json';
  if (/^\s*<\?xml\b/i.test(code)) return 'xml';
  if (
    /<!doctype\s+html\b/i.test(code) ||
    /<html\b[\s\S]*<\/html\s*>/i.test(code)
  ) {
    return 'html';
  }

  const scores: Record<string, number> = {};
  for (const [id, rules] of Object.entries(RULES)) {
    scores[id] = rules.reduce((n, [re, w]) => n + (re.test(code) ? w : 0), 0);
  }
  // TypeScript is a superset of JS: only when it has its own hits, add the JS hits too.
  if (scores.typescript > 0) scores.typescript += scores.javascript;

  let best: string | null = null;
  let bestScore = 0;
  let secondBestScore = 0;
  for (const [id, s] of Object.entries(scores)) {
    if (s > bestScore) {
      secondBestScore = bestScore;
      best = id;
      bestScore = s;
    } else if (s > secondBestScore) {
      secondBestScore = s;
    }
  }
  if (bestScore < 2 || bestScore - secondBestScore < 1) return null;
  if (best && UNSUPPORTED_DETECTED_LANGS.has(best)) return best as DetectedLang;
  return best && isLangId(best) ? best : null;
}

export async function detectLangSmart(code: string): Promise<DetectedLang | null> {
  const localDetection = detectLang(code);
  if (localDetection) return localDetection;
  if (code.trim().length < 20) return null;

  try {
    const response = await fetch('/api/detect-language', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ code }),
    });
    if (!response.ok) {
      throw new Error(`Language detection request failed: HTTP ${response.status}`);
    }
    const result: unknown = await response.json();
    if (
      result &&
      typeof result === 'object' &&
      'language' in result &&
      typeof result.language === 'string' &&
      isDetectedLang(result.language)
    ) {
      return result.language;
    }
    return null;
  } catch (error) {
    console.warn('Local ML language detection request failed.', error);
    return null;
  }
}