import { createApiHandler } from '../server/apiHandler.mjs';

const handleApiRequest = createApiHandler();

export default function handler(request, response) {
  request.url = '/api/detect-language';
  return handleApiRequest(request, response);
}
