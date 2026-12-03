import { api, unwrap } from './client.js';

export const assistantApi = {
  /** { question, insuranceType?, history?: [{ role, content }] } -> { answer, citations } */
  ask: (body) => unwrap(api.post('/assistant/ask', body)),
  documents: () => unwrap(api.get('/assistant/documents')),
  // admin
  ingest: () => unwrap(api.post('/assistant/ingest')),
};
