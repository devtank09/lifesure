/** Human-readable message from an API error (docs/API_SPEC.md error format). */
export function errorMessage(err, fallback = 'Something went wrong') {
  return err?.response?.data?.error?.message || err?.message || fallback;
}

/** Maps API validation details (path "body.email") onto react-hook-form fields. Returns true if any matched. */
export function applyFieldErrors(err, setError, fields) {
  const details = err?.response?.data?.error?.details;
  if (!Array.isArray(details)) return false;
  let matched = false;
  for (const d of details) {
    const field = String(d.path || '').replace(/^body\./, '');
    if (fields.includes(field)) {
      setError(field, { type: 'server', message: d.message });
      matched = true;
    }
  }
  return matched;
}
