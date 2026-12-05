import { defineConfig, loadEnv, type Connect } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { createApiHandler } from './server/apiHandler.mjs';

const isolationHeaders = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'credentialless',
};

// Same CSP vercel.json sends for /javascript-worker.js, so dev behaves like production.
const WORKER_CSP = "default-src 'none'; script-src 'unsafe-eval'; connect-src 'none'";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', ['GEMINI_', 'TRUST_PROXY', 'JUDGE0_', 'PISTON_']);
  // server/runCode.mjs reads these from process.env, and Vite does not copy .env there.
  for (const [key, value] of Object.entries(env)) {
    process.env[key] ??= value;
  }

  const apiHandler = createApiHandler({
    apiKey: env.GEMINI_API_KEY ?? '',
    trustProxy: env.TRUST_PROXY === 'true',
  });

  const handle: Connect.NextHandleFunction = (request, response, next) => {
    const path = request.url?.split('?')[0];
    if (path?.startsWith('/api/')) {
      void apiHandler(request, response);
      return;
    }
    if (path === '/javascript-worker.js') {
      response.setHeader('Content-Security-Policy', WORKER_CSP);
    }
    next();
  };

  return {
    server: { headers: isolationHeaders },
    preview: { headers: isolationHeaders },
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'api-and-worker-headers',
        configureServer(server) {
          server.middlewares.use(handle);
        },
        configurePreviewServer(server) {
          server.middlewares.use(handle);
        },
      },
    ],
  };
});