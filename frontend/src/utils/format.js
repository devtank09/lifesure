const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
const date = new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });

export const formatINR = (n) => (n === null || n === undefined ? '-' : inr.format(n));
export const formatDate = (d) => (d ? date.format(new Date(d)) : '-');
export const formatBytes = (b) => (b > 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.ceil(b / 1024)} KB`);

export const ROLE_LABELS = { CUSTOMER: 'Customer', CLAIMS_OFFICER: 'Claims Officer', ADMIN: 'Admin' };

/** Where each role lands after login. */
export const homeForRole = (role) => ({ ADMIN: '/admin', CLAIMS_OFFICER: '/staff' })[role] || '/app';
