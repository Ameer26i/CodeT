import {
  GEMINI_MODELS,
  GeminiServiceError,
  runGemini,
  validateServiceRequest,
} from './gemini.mjs';
import { detectLanguage } from './languageDetection.mjs';
import { runCode } from './runCode.mjs';

const maxBodyBytes = 256 * 1024;
const rateLimit = 30;
const detectionRateLimit = 120;
const rateWindowMs = 60_000;

export function createApiHandler({
  apiKey = process.env.GEMINI_API_KEY,
  trustProxy = process.env.TRUST_PROXY === 'true',
} = {}) {
  const requestsByIp = new Map();
  const detectionRequestsByIp = new Map();
  const runRequestsByIp = new Map();

  const sweep = setInterval(() => {
    const now = Date.now();
    for (const map of [requestsByIp, detectionRequestsByIp, runRequestsByIp]) {
      for (const [ip, stamps] of map) {
        if (!stamps.some((t) => now - t < rateWindowMs)) map.delete(ip);
      }
    }
  }, rateWindowMs);
  sweep.unref?.();

  function sendJson(response, status, body) {
    response.writeHead(status, {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    });
    response.end(JSON.stringify(body));
  }

  function clientIp(request) {
    if (trustProxy) {
      const forwarded = request.headers['x-forwarded-for'];
      if (typeof forwarded === 'string') {
        return forwarded.split(',').pop()?.trim() || 'unknown';
      }
    }
    return request.socket.remoteAddress ?? 'unknown';
  }

  function isRateLimited(ip, requestMap = requestsByIp, limit = rateLimit) {
    const now = Date.now();
    const recent = (requestMap.get(ip) ?? []).filter(
      (timestamp) => now - timestamp < rateWindowMs,
    );
    if (recent.length >= limit) {
      requestMap.set(ip, recent);
      return true;
    }
    recent.push(now);
    requestMap.set(ip, recent);
    return false;
  }

  function readJson(request) {
    return new Promise((resolve, reject) => {
      const chunks = [];
      let size = 0;
      let oversized = false;

      request.on('data', (chunk) => {
        size += chunk.length;
        if (size > maxBodyBytes) {
          oversized = true;
          chunks.length = 0;
        } else if (!oversized) {
          chunks.push(chunk);
        }
      });
      request.on('end', () => {
        if (oversized) {
          reject(new GeminiServiceError('INVALID_REQUEST', 413));
          return;
        }
        try {
          resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
        } catch {
          reject(new GeminiServiceError('INVALID_REQUEST', 400));
        }
      });
      request.on('error', () => {
        reject(new GeminiServiceError('INVALID_REQUEST', 400));
      });
    });
  }

  return async function handleApiRequest(request, response) {
    let url;
    try {
      url = new URL(request.url ?? '/', 'http://localhost');
    } catch {
      sendJson(response, 400, { error: 'INVALID_REQUEST' });
      return;
    }

    if (url.pathname === '/api/health' && request.method === 'GET') {
      sendJson(response, 200, {
        configured: Boolean(apiKey),
        trustProxy,
        models: GEMINI_MODELS,
      });
      return;
    }

    if (url.pathname === '/api/detect-language' && request.method === 'POST') {
      if (isRateLimited(clientIp(request), detectionRequestsByIp, detectionRateLimit)) {
        sendJson(response, 429, { error: 'Too many detection requests.' });
        return;
      }
      try {
        const { code } = (await readJson(request)) ?? {};
        if (typeof code !== 'string' || code.trim().length < 20 || code.length > 100_000) {
          sendJson(response, 400, { error: 'Invalid request.' });
          return;
        }
        sendJson(response, 200, { language: await detectLanguage(code) });
      } catch (error) {
        if (error instanceof GeminiServiceError) {
          sendJson(response, error.status, { error: 'Invalid request.' });
          return;
        }
        console.error('Local language detection failed unexpectedly.');
        sendJson(response, 500, { error: 'Language detection failed.' });
      }
      return;
    }

    if (url.pathname === '/api/run' && request.method === 'POST') {
      if (isRateLimited(clientIp(request), runRequestsByIp)) {
        sendJson(response, 429, {
          error: 'Too many requests, try again in a minute.',
        });
        return;
      }
      try {
        const { code, lang, stdin } = (await readJson(request)) ?? {};
        if (
          typeof code !== 'string' ||
          !code.trim() ||
          code.length > 50_000 ||
          typeof lang !== 'string'
        ) {
          sendJson(response, 400, { error: 'Invalid request.' });
          return;
        }
        const result = await runCode({
          code,
          lang,
          stdin: typeof stdin === 'string' ? stdin.slice(0, 10_000) : '',
        });
        sendJson(response, result.status, result.body);
      } catch (error) {
        if (error instanceof GeminiServiceError) {
          sendJson(response, error.status, { error: 'Invalid request.' });
          return;
        }
        sendJson(response, 502, { error: 'Execution service unavailable.' });
      }
      return;
    }

    if (url.pathname !== '/api/ai' || request.method !== 'POST') {
      sendJson(response, 404, { error: 'NOT_FOUND' });
      return;
    }

    if (isRateLimited(clientIp(request))) {
      sendJson(response, 429, { error: 'AI_RATE_LIMITED' });
      return;
    }

    try {
      const body = await readJson(request);
      if (!validateServiceRequest(body)) {
        sendJson(response, 400, { error: 'INVALID_REQUEST' });
        return;
      }
      sendJson(response, 200, await runGemini(body, { apiKey }));
    } catch (error) {
      if (error instanceof GeminiServiceError) {
        sendJson(response, error.status, { error: error.code });
        return;
      }
      console.error('Gemini service failed unexpectedly.');
      sendJson(response, 500, { error: 'AI_REQUEST_FAILED' });
    }
  };
}