import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { createApiHandler } from './server/apiHandler.mjs';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', ['GEMINI_', 'TRUST_PROXY']);
  const apiHandler = createApiHandler({
    apiKey: env.GEMINI_API_KEY ?? '',
    trustProxy: env.TRUST_PROXY === 'true',
  });

  return {
    server: {
      headers: {
        'Cross-Origin-Opener-Policy': 'same-origin',
        'Cross-Origin-Embedder-Policy': 'credentialless',
      },
    },
    preview: {
      headers: {
        'Cross-Origin-Opener-Policy': 'same-origin',
        'Cross-Origin-Embedder-Policy': 'credentialless',
      },
    },
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'gemini-api-dev',
        configureServer(server) {
          server.middlewares.use((request, response, next) => {
            if (request.url?.startsWith('/api/')) {
              void apiHandler(request, response);
              return;
            }
            next();
          });
        },
      },
    ],
  };
});