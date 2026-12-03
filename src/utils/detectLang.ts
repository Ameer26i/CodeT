import { isLangId, type LangId } from '../data/languages';

export type DetectedLang = LangId | 'json' | 'css' | 'sql';

type Rule = [pattern: RegExp, weight: number]; // higher weights indicate stronger signals

// Rules also recognize SQL, CSS, and JSON so the UI can report unsupported languages.
const RULES: Record<string, Rule[]> = {
  python: [[/^\s*def \w+\(.*\)\s*(->.*)?:/m, 2], [/\bprint\(/, 2], [/__name__/, 2], [/^\s*(from \S+ )?import \S+\s*$/m, 1], [/^\s*(if|elif|else|for|while|class|try|except)\b.*:\s*$/m, 1], [/\bself\b/, 1], [/\b(None|True|False)\b/, 1]],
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
  swift: [[/\bfunc\s+\w+\s*\(/, 3], [/\b(?:let|var)\s+\w+\s*:/, 2], [/\b(?:struct|enum|protocol|extension)\s+\w+/, 2], [/\b\w+\.first\b/, 3], [/\?\?/, 1], [/\b(?:guard|defer|nil)\b/, 1]],
  php: [[/<\?php/, 2], [/\$\w+\s*=/, 1], [/\becho\b/, 1]],
  html: [[/<!DOCTYPE html/i, 2], [/<html\b/i, 2], [/<([a-z][\w-]*)\b[^>]*>[\s\S]*<\/\1\s*>/i, 2], [/<\/(div|p|span|body|head)>/i, 1]],
  css: [[/[.#]?[\w-]+\s*\{[^}]*:\s*[^}]*;/, 2]],
  sql: [[/\bSELECT\b[\s\S]*\bFROM\b/i, 2], [/\b(INSERT INTO|CREATE TABLE|UPDATE \w+ SET)\b/i, 2]],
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
  let bestScore = 1; // need a score of at least 2
  for (const [id, s] of Object.entries(scores)) {
    if (s > bestScore) { best = id; bestScore = s; }
  }
  if (best === 'css' || best === 'sql') return best;
  return best && isLangId(best) ? best : null;
}