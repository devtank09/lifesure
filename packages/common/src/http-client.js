import { NotFoundError, UpstreamError, AppError } from './errors.js';

/**
 * Client for service-to-service calls to /internal/* endpoints.
 *   const policyApi = createInternalClient({ baseUrl: config.POLICY_SERVICE_URL, internalKey: config.INTERNAL_API_KEY });
 *   const policy = await policyApi.get(`/internal/policies/${id}`, { correlationId: req.correlationId });
 * Returns the `data` field of the response. 5s timeout, 2 retries on network errors.
 */
export function createInternalClient({ baseUrl, internalKey, timeoutMs = 5000, retries = 2 }) {
  async function request(method, path, { body, query, correlationId } = {}) {
    const url = new URL(path, baseUrl);
    for (const [k, v] of Object.entries(query || {})) if (v !== undefined) url.searchParams.set(k, v);

    const headers = { 'x-internal-key': internalKey, accept: 'application/json' };
    if (correlationId) headers['x-correlation-id'] = correlationId;
    if (body !== undefined) headers['content-type'] = 'application/json';

    let lastError;
    for (let attempt = 0; attempt <= retries; attempt++) {
      let res;
      try {
        res = await fetch(url, {
          method,
          headers,
          body: body === undefined ? undefined : JSON.stringify(body),
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch (err) {
        lastError = err; // network error / timeout -> retry
        await new Promise((r) => setTimeout(r, 200 * (attempt + 1)));
        continue;
      }

      const payload = await res.json().catch(() => ({}));
      if (res.ok) return payload.data;
      if (res.status === 404) throw new NotFoundError(payload.error?.message);
      if (res.status === 422 || res.status === 400) {
        throw new AppError(res.status, payload.error?.code, payload.error?.message, payload.error?.details);
      }
      throw new UpstreamError(`${method} ${url.pathname} failed with ${res.status}`);
    }
    throw new UpstreamError(`${method} ${url.pathname} unreachable: ${lastError?.message}`, 503);
  }

  return {
    get: (path, opts) => request('GET', path, opts),
    post: (path, body, opts) => request('POST', path, { ...opts, body }),
    patch: (path, body, opts) => request('PATCH', path, { ...opts, body }),
  };
}
