import { createServer } from 'node:http';
import './env.mjs';
import { createApiHandler } from './apiHandler.mjs';

const port = Number(process.env.API_PORT ?? 3001);
const host = process.env.API_HOST ?? '127.0.0.1';
const server = createServer(createApiHandler());

server.requestTimeout = 60_000;
server.headersTimeout = 65_000;
server.listen(port, host, () => {
  console.log(`Gemini API listening on http://${host}:${port}`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
  });
}
