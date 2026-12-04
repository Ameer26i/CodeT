const format = (value) => {
  if (typeof value === 'string') return value;
  try { return JSON.stringify(value, null, 2) ?? String(value); }
  catch { return String(value); }
};

const lines = [];
const push = (...args) => lines.push(args.map(format).join(' '));
console.log = push;
console.info = push;
console.warn = push;
console.error = push;

self.onmessage = async (event) => {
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
