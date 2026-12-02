import type { IncomingMessage, ServerResponse } from 'node:http';

export function createApiHandler(options?: {
  apiKey?: string;
  trustProxy?: boolean;
}): (
  request: IncomingMessage,
  response: ServerResponse,
) => Promise<void>;
