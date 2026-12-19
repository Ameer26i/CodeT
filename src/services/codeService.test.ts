import { afterEach, describe, expect, it, vi } from 'vitest';
import { codeService, CodeServiceError, type ServiceRequest } from './codeService';

const request: ServiceRequest = {
    action: 'generate',
    prompt: 'Create a hello world program',
    to: 'python',
};

const jsonResponse = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status });

const mockFetch = (impl: typeof fetch) => vi.stubGlobal('fetch', vi.fn(impl));

async function errorCodeOf(promise: Promise<unknown>) {
    try {
        await promise;
    } catch (error) {
        expect(error).toBeInstanceOf(CodeServiceError);
        return (error as CodeServiceError).code;
    }
    throw new Error('Expected the call to reject');
}

afterEach(() => {
    vi.unstubAllGlobals();
});

describe('codeService.run', () => {
    it('posts the request as JSON to /api/ai', async () => {
        mockFetch(async () => jsonResponse({ code: 'x', notes: [], warnings: [] }));

        await codeService.run(request);

        const [url, init] = vi.mocked(fetch).mock.calls[0];
        expect(url).toBe('/api/ai');
        expect(init?.method).toBe('POST');
        expect(init?.headers).toEqual({ 'content-type': 'application/json' });
        expect(JSON.parse(init?.body as string)).toEqual(request);
    });

    it('returns code, notes and warnings on success', async () => {
        mockFetch(async () =>
            jsonResponse({ code: 'print("hello")', notes: ['n1'], warnings: ['w1'] }),
        );

        await expect(codeService.run(request)).resolves.toEqual({
            code: 'print("hello")',
            notes: ['n1'],
            warnings: ['w1'],
        });
    });

    it('drops unexpected extra fields from the response', async () => {
        mockFetch(async () =>
            jsonResponse({ code: 'x', notes: [], warnings: [], secret: 'leak' }),
        );

        const result = await codeService.run(request);
        expect(result).not.toHaveProperty('secret');
    });

    it('maps a network failure to AI_REQUEST_FAILED', async () => {
        mockFetch(async () => {
            throw new TypeError('Failed to fetch');
        });

        expect(await errorCodeOf(codeService.run(request))).toBe('AI_REQUEST_FAILED');
    });

    it('maps a non-JSON response body to AI_REQUEST_FAILED', async () => {
        mockFetch(async () => new Response('<html>Bad gateway</html>', { status: 502 }));

        expect(await errorCodeOf(codeService.run(request))).toBe('AI_REQUEST_FAILED');
    });

    it.each([
        'AI_NOT_CONFIGURED',
        'AI_AUTH_FAILED',
        'AI_RATE_LIMITED',
        'AI_UNAVAILABLE',
        'AI_INVALID_RESPONSE',
        'AI_REQUEST_FAILED',
    ])('forwards the known server error %s', async (code) => {
        mockFetch(async () => jsonResponse({ error: code }, 500));

        expect(await errorCodeOf(codeService.run(request))).toBe(code);
    });

    it('falls back to AI_REQUEST_FAILED for an unknown error code', async () => {
        mockFetch(async () => jsonResponse({ error: 'SOMETHING_ELSE' }, 500));

        expect(await errorCodeOf(codeService.run(request))).toBe('AI_REQUEST_FAILED');
    });

    it('falls back to AI_REQUEST_FAILED when the error field is not a string', async () => {
        mockFetch(async () => jsonResponse({ error: 42 }, 500));

        expect(await errorCodeOf(codeService.run(request))).toBe('AI_REQUEST_FAILED');
    });

    it('falls back to AI_REQUEST_FAILED when the error payload is null', async () => {
        mockFetch(async () => jsonResponse(null, 500));

        expect(await errorCodeOf(codeService.run(request))).toBe('AI_REQUEST_FAILED');
    });

    it.each([
        ['missing code', { notes: [], warnings: [] }],
        ['non-string code', { code: 1, notes: [], warnings: [] }],
        ['missing notes', { code: 'x', warnings: [] }],
        ['notes not an array', { code: 'x', notes: 'a', warnings: [] }],
        ['non-string note item', { code: 'x', notes: [1], warnings: [] }],
        ['missing warnings', { code: 'x', notes: [] }],
        ['non-string warning item', { code: 'x', notes: [], warnings: [null] }],
        ['null payload', null],
        ['string payload', 'hello'],
    ])('rejects an invalid success payload: %s', async (_label, payload) => {
        mockFetch(async () => jsonResponse(payload));

        expect(await errorCodeOf(codeService.run(request))).toBe('AI_INVALID_RESPONSE');
    });
});