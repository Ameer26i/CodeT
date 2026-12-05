const MAX_OUTPUT_CHARS = 200_000;

const format = (value) => {
  if (typeof value === 'string') return value;
  if (value instanceof Error) return value.stack || String(value);
  try { return JSON.stringify(value, null, 2) ?? String(value); }
  catch { return String(value); }
};

let lines = [];
let size = 0;
let truncated = false;

const push = (...args) => {
  if (truncated) return;
  const line = args.map(format).join(' ');
  size += line.length + 1;
  if (size > MAX_OUTPUT_CHARS) {
    truncated = true;
    lines.push('[output truncated]');
    return;
  }
  lines.push(line);
};
console.log = push;
console.info = push;
console.debug = push;
console.warn = push;
console.error = push;

self.onmessage = async (event) => {
  lines = [];
  size = 0;
  truncated = false;
  const AsyncFunction = Object.getPrototypeOf(async function () { }).constructor;
  try {
    await new AsyncFunction(event.data)();
    self.postMessage({ output: lines.join('\n') });
  } catch (error) {
    self.postMessage({
      output: lines.join('\n'),
      error: String((error && error.stack) || error),
    });
  }
};