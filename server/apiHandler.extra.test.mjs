import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import test from 'node:test';
import { createApiHandler } from './apiHandler.mjs';

async function startServer(t, options = { apiKey: '' }) {
    const server = createServer(createApiHandler(options));
    await new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(0, '127.0.0.1', resolve);
    });
    t.after(() => new Promise((resolve) => server.close(resolve)));
    return `http://127.0.0.1:${server.address().port}`;
}

const postJson = (url, body, headers = {}) =>
    fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...headers },
        body: typeof body === 'string' ? body : JSON.stringify(body),
    });

test('health reports configured=false without exposing the key', async (t) => {
    const baseUrl = await startServer(t, { apiKey: '' });
    const response = await fetch(`${baseUrl}/api/health`);
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.equal(body.configured, false);
    assert.equal(body.trustProxy, false);
    assert.ok(Array.isArray(body.models));
});

test('health reports configured=true but never returns the secret', async (t) => {
    const baseUrl = await startServer(t, { apiKey: 'super-secret-key' });
    const response = await fetch(`${baseUrl}/api/health`);
    const text = await response.text();

    assert.equal(JSON.parse(text).configured, true);
    assert.ok(!text.includes('super-secret-key'));
});

test('responses are JSON, uncached and nosniff', async (t) => {
    const baseUrl = await startServer(t);
    const response = await fetch(`${baseUrl}/api/health`);

    assert.match(response.headers.get('content-type'), /application\/json/);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
});

test('unknown routes return 404', async (t) => {
    const baseUrl = await startServer(t);
    const response = await fetch(`${baseUrl}/api/nope`);

    assert.equal(response.status, 404);
    assert.deepEqual(await response.json(), { error: 'NOT_FOUND' });
});

test('/api/ai rejects GET with 404', async (t) => {
    const baseUrl = await startServer(t);
    const response = await fetch(`${baseUrl}/api/ai`);

    assert.equal(response.status, 404);
});

test('/api/ai rejects malformed JSON with 400', async (t) => {
    const baseUrl = await startServer(t);
    const response = await postJson(`${baseUrl}/api/ai`, '{not json');

    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { error: 'INVALID_REQUEST' });
});

test('/api/ai rejects an invalid action with 400', async (t) => {
    const baseUrl = await startServer(t);
    const response = await postJson(`${baseUrl}/api/ai`, { action: 'hack', code: 'x' });

    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { error: 'INVALID_REQUEST' });
});

test('/api/ai rejects bodies larger than 256 KB with 413', async (t) => {
    const baseUrl = await startServer(t);
    const huge = JSON.stringify({ code: 'a'.repeat(300 * 1024) });
    const response = await postJson(`${baseUrl}/api/ai`, huge);

    assert.equal(response.status, 413);
});

test('/api/ai rate-limits a client after 30 requests per minute', async (t) => {
    const baseUrl = await startServer(t);
    let last;
    for (let i = 0; i < 31; i++) {
        last = await postJson(`${baseUrl}/api/ai`, { action: 'hack' });
    }

    assert.equal(last.status, 429);
    assert.deepEqual(await last.json(), { error: 'AI_RATE_LIMITED' });
});

test('/api/detect-language rejects code over 100,000 characters', async (t) => {
    const baseUrl = await startServer(t);
    const response = await postJson(`${baseUrl}/api/detect-language`, {
        code: 'x'.repeat(100_001),
    });

    assert.equal(response.status, 400);
});

test('/api/detect-language rejects a non-string code field', async (t) => {
    const baseUrl = await startServer(t);
    const response = await postJson(`${baseUrl}/api/detect-language`, { code: 12345 });

    assert.equal(response.status, 400);
});

test('/api/run rejects empty or whitespace-only code', async (t) => {
    const baseUrl = await startServer(t);
    const response = await postJson(`${baseUrl}/api/run`, { code: '   ', lang: 'python' });

    assert.equal(response.status, 400);
});

test('/api/run rejects code over 50,000 characters', async (t) => {
    const baseUrl = await startServer(t);
    const response = await postJson(`${baseUrl}/api/run`, {
        code: 'x'.repeat(50_001),
        lang: 'ruby',
    });

    assert.equal(response.status, 400);
});

test('/api/run rejects a missing lang', async (t) => {
    const baseUrl = await startServer(t);
    const response = await postJson(`${baseUrl}/api/run`, { code: 'print(1)' });

    assert.equal(response.status, 400);
});

test('/api/run returns 400 for an unsupported language', async (t) => {
    const baseUrl = await startServer(t);
    const response = await postJson(`${baseUrl}/api/run`, {
        code: 'whatever',
        lang: 'brainfuck',
    });

    assert.equal(response.status, 400);
    const body = await response.json();
    assert.match(body.error, /Unsupported language/);
});

test('/api/run rate-limits a client after 30 requests per minute', async (t) => {
    const baseUrl = await startServer(t);
    let last;
    for (let i = 0; i < 31; i++) {
        last = await postJson(`${baseUrl}/api/run`, { code: 'x', lang: 'brainfuck' });
    }

    assert.equal(last.status, 429);
});

test('rate limiting uses the last X-Forwarded-For entry when TRUST_PROXY is on', async (t) => {
    const baseUrl = await startServer(t, { apiKey: '', trustProxy: true });

    for (let i = 0; i < 30; i++) {
        await postJson(`${baseUrl}/api/ai`, { action: 'hack' }, { 'x-forwarded-for': '1.1.1.1, 9.9.9.9' });
    }
    const blocked = await postJson(`${baseUrl}/api/ai`, { action: 'hack' }, { 'x-forwarded-for': '2.2.2.2, 9.9.9.9' });
    const other = await postJson(`${baseUrl}/api/ai`, { action: 'hack' }, { 'x-forwarded-for': '2.2.2.2, 8.8.8.8' });

    assert.equal(blocked.status, 429);
    assert.equal(other.status, 400);
});

test('X-Forwarded-For is ignored when TRUST_PROXY is off', async (t) => {
    const baseUrl = await startServer(t, { apiKey: '', trustProxy: false });

    for (let i = 0; i < 30; i++) {
        await postJson(`${baseUrl}/api/ai`, { action: 'hack' }, { 'x-forwarded-for': `10.0.0.${i}` });
    }
    const response = await postJson(`${baseUrl}/api/ai`, { action: 'hack' }, { 'x-forwarded-for': '10.0.0.99' });

    assert.equal(response.status, 429);
});