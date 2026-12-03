export interface ParsedError {
  line?: number;
  column?: number;
  message: string;
}

const PATTERNS: RegExp[] = [
  // file.ext:line:col: message  or  file.ext(line,col): message
  /(?:^|\s)[^:\s()]+[:(](\d+)[,:](\d+)\)?:\s*(.+)$/,
  // file.ext:line: message
  /(?:^|\s)[^:\s()]+:(\d+):\s*(.+)$/,
  // script.sh: line 2: message  or  line 4, column 10: message  or  near line 2 column 8
  /\bline\s+(\d+)(?:[,\s]+col(?:umn)?\s+(\d+))?(?:[:\s]+(.*))?$/i,
  // <anonymous>:3:5
  /<anonymous>:(\d+):(\d+)\)?$/,
];

export function parseErrorLocations(errorText: string): ParsedError[] {
  const lines = errorText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const results: ParsedError[] = [];

  for (const raw of lines) {
    let matched = false;
    for (let i = 0; i < PATTERNS.length; i++) {
      const m = raw.match(PATTERNS[i]);
      if (!m) continue;
      if (i === 0 || i === 2) {
        const line = Number(m[1]);
        const column = m[2] ? Number(m[2]) : undefined;
        const message = (m[3] || raw).trim();
        results.push({ line, column, message });
      } else if (i === 1) {
        results.push({ line: Number(m[1]), message: (m[2] || raw).trim() });
      } else {
        results.push({
          line: Number(m[1]),
          column: m[2] ? Number(m[2]) : undefined,
          message: raw,
        });
      }
      matched = true;
      break;
    }
    if (!matched) {
      results.push({ message: raw });
    }
  }
  return results;
}

export function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms} ms`;
  return `${(ms / 1000).toFixed(2)} s`;
}
