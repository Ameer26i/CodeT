# Code Translator

## Run locally

1. Copy `.env.example` to `.env`.
2. Set `GEMINI_API_KEY` in `.env` to a valid Google AI Studio key. Never put the key in frontend code or commit `.env`.
3. Run `npm run dev`. Vite serves the app and handles `/api` requests in-process with the same handler used in production. Use `npm run dev:api` only to run the API server on its own.

The app uses Gemini 4 Hydrogen (`gemini-4-hydrogen`) first and retries with Gemini 3.6 Flash (`gemini-3.6-flash`) when the primary model is unavailable or rate-limited. Requests that fail authentication are returned immediately rather than retried.

## API server

`npm run start:api` starts the API server by itself. It reads `GEMINI_API_KEY` from the process environment or `.env`; the key is only sent to Google from the server in the `x-goog-api-key` header. The API validates request size and input, limits requests per client, and exposes `/api/health` without returning secret values.

When syntax rules cannot confidently identify code, `/api/detect-language` uses the bundled language model on the app's API server. This fallback does not call Gemini or a third-party detection service. Submitted code and prompts are sent to Google's Gemini API only when the user requests an AI action. When the user runs code in a language that is not executed in the browser, the code and stdin are sent to the configured execution service: Judge0 at `JUDGE0_URL` (the public `https://ce.judge0.com` instance by default) or Piston at `PISTON_URL`. Do not include passwords, API keys, or other secrets in code you submit to the assistant or run through the server.

For Vercel, add an environment variable named `GEMINI_API_KEY` (no spaces) and set its value to a valid Google AI Studio API key. Select the environments where the app should use AI. Also add `TRUST_PROXY` with the value `true`, so rate limits apply per visitor instead of to all visitors together (Vercel overwrites `X-Forwarded-For`). The built-in rate limiter is in memory and separate per function instance, so for stronger protection also add a Vercel Firewall rate-limiting rule for `/api/`. Redeploy after changing environment variables. The `api/` functions provide `/api/ai`, `/api/detect-language`, `/api/health`, and `/api/run`.

For other production hosts, deploy the API server in a Node environment with `GEMINI_API_KEY` set as a secret and route `/api/*` from the frontend's origin to that server. When running behind a trusted reverse proxy, set `TRUST_PROXY=true` only if that proxy overwrites `X-Forwarded-For`. Set `API_HOST=0.0.0.0` if the server must accept connections outside localhost.

All AI actions go through `src/services/codeService.ts`; failed API calls show a localized error instead of returning demo output. HTML preview and JavaScript execution continue to run locally in the browser.

Monaco loads from a CDN by default, so the browser needs internet access.
