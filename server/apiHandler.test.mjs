import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import test from 'node:test';
import { createApiHandler } from './apiHandler.mjs';

async function startServer(t) {
  const server = createServer(createApiHandler({ apiKey: '' }));
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const address = server.address();
  return `http://127.0.0.1:${address.port}`;
}

test('uses local ML to detect code when syntax heuristics are inconclusive', async (t) => {
  const baseUrl = await startServer(t);
  const code = [
    'files=$(find . -type f)',
    'for file in $files; do',
    '  size=$(wc -c < "$file")',
    "  printf '%s %s\\n' \"$size\" \"$file\"",
    'done',
  ].join('\n');

  const response = await fetch(`${baseUrl}/api/detect-language`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ code }),
  });

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { language: 'bash' });
});

test('rejects invalid language-detection input', async (t) => {
  const baseUrl = await startServer(t);
  const response = await fetch(`${baseUrl}/api/detect-language`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ code: 'too short' }),
  });

  assert.equal(response.status, 400);
});
