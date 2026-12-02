import { createApiHandler } from '../server/apiHandler.mjs';

const handleApiRequest = createApiHandler();

export default function handler(request, response) {
  request.url = '/api/health';
  return handleApiRequest(request, response);
}
