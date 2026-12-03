# Code Translator

## Run locally

1. Copy `.env.example` to `.env`.
2. Set `GEMINI_API_KEY` in `.env` to a valid Google AI Studio key. Never put the key in frontend code or commit `.env`.
3. Run `npm run dev`. This starts Vite and the local API server; Vite proxies `/api` requests to the server.

The app uses Gemini 4 Hydrogen (`gemini-4-hydrogen`) first and retries with Gemini 3.6 Flash (`gemini-3.6-flash`) when the primary model is unavailable or rate-limited. Requests that fail authentication are returned immediately rather than retried.

## API server

`npm run start:api` starts the API server by itself. It reads `GEMINI_API_KEY` from the process environment or `.env`; the key is only sent to Google from the server in the `x-goog-api-key` header. The API validates request size and input, limits requests per client, and exposes `/api/health` without returning secret values.

When syntax rules cannot confidently identify code, `/api/detect-language` uses the bundled language model on the app's API server. This fallback does not call Gemini or a third-party detection service. Submitted code and prompts are sent to Google's Gemini API only when the user requests an AI action. Do not include passwords, API keys, or other secrets in code submitted to the assistant.

For Vercel, add an environment variable named `GEMINI_API_KEY` (no spaces) and set its value to a valid Google AI Studio API key. Select the environments where the app should use AI, then redeploy. The `api/` functions provide `/api/ai`, `/api/detect-language`, `/api/health`, and `/api/run`.

For other production hosts, deploy the API server in a Node environment with `GEMINI_API_KEY` set as a secret and route `/api/*` from the frontend's origin to that server. When running behind a trusted reverse proxy, set `TRUST_PROXY=true` only if that proxy overwrites `X-Forwarded-For`. Set `API_HOST=0.0.0.0` if the server must accept connections outside localhost.

All AI actions go through `src/services/codeService.ts`; failed API calls show a localized error instead of returning demo output. HTML preview and JavaScript execution continue to run locally in the browser.

Monaco loads from a CDN by default, so the browser needs internet access.
