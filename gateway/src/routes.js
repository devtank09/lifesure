// Routing table (docs/SERVICES.md §1). Order does not matter: prefixes do not overlap.
export function buildRouteTable(config) {
  return [
    { name: 'user-service', target: config.USER_SERVICE_URL, prefixes: ['/api/auth', '/api/users'] },
    { name: 'product-quote-service', target: config.PRODUCT_SERVICE_URL, prefixes: ['/api/products', '/api/quotes'] },
    { name: 'policy-service', target: config.POLICY_SERVICE_URL, prefixes: ['/api/applications', '/api/policies'] },
    { name: 'payment-service', target: config.PAYMENT_SERVICE_URL, prefixes: ['/api/payments'] },
    { name: 'claims-service', target: config.CLAIMS_SERVICE_URL, prefixes: ['/api/claims'] },
    { name: 'notification-service', target: config.NOTIFICATION_SERVICE_URL, prefixes: ['/api/notifications'] },
    { name: 'assistant-service', target: config.ASSISTANT_SERVICE_URL, prefixes: ['/api/assistant'] },
  ];
}

// Routes that work without a token. A valid token on these routes is still forwarded.
const PUBLIC_ROUTES = [
  { method: 'POST', pattern: /^\/api\/auth\/(register|login|refresh|logout)$/ },
  { method: 'GET', pattern: /^\/api\/products(\/.*)?$/ },
  { method: 'POST', pattern: /^\/api\/quotes\/calculate$/ },
];

export const isPublicRoute = (method, path) =>
  PUBLIC_ROUTES.some((r) => r.method === method && r.pattern.test(path));

export const matchesPrefix = (path, prefix) => path === prefix || path.startsWith(`${prefix}/`);
