import { createServer } from 'node:http';
import './env.mjs';
import { createApiHandler } from './apiHandler.mjs';

const port = Number(process.env.API_PORT ?? 3001);
const host = process.env.API_HOST ?? '127.0.0.1';
const handleApiRequest = createApiHandler();

const server = createServer((request, response) => {
  handleApiRequest(request, response).catch(() => {
    if (!response.headersSent) {
      response.writeHead(500, { 'content-type': 'application/json; charset=utf-8' });
    }
    response.end(JSON.stringify({ error: 'INTERNAL_ERROR' }));
  });
});

server.requestTimeout = 30_000;
server.headersTimeout = 15_000;
server.listen(port, host, () => {
  console.log(`Gemini API listening on http://${host}:${port}`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
    server.closeIdleConnections?.();
    setTimeout(() => process.exit(1), 10_000).unref();
  });
}