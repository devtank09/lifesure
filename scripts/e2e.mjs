// End-to-end test of every phase through the public API (gateway).
//   node scripts/e2e.mjs                      # against http://localhost (full Docker stack)
//   BASE_URL=http://localhost:5173 node scripts/e2e.mjs   # against dev mode (Vite proxy)
// Uses the seeded demo users (npm run db:seed). Creates new quotes/policies/claims on every run.

const BASE = (process.env.BASE_URL || 'http://localhost').replace(/\/$/, '');
const MAILPIT = process.env.MAILPIT_URL || 'http://localhost:8025';
const PASSWORDS = {
  customer: process.env.SEED_CUSTOMER_PASSWORD || 'Customer@12345',
  officer: process.env.SEED_OFFICER_PASSWORD || 'Officer@12345',
  admin: process.env.SEED_ADMIN_PASSWORD || 'Admin@12345',
};

let passed = 0;
let failed = 0;
const check = (name, ok, extra = '') => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? '  ✔' : '  ✘'} ${name}${extra ? ` (${extra})` : ''}`);
  return ok;
};
const section = (title) => console.log(`\n▶ ${title}`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(method, path, { token, body, headers = {}, form } = {}) {
  const h = { ...headers };
  if (token) h.authorization = `Bearer ${token}`;
  let payload;
  if (form) payload = form;
  else if (body !== undefined) {
    h['content-type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const res = await fetch(`${BASE}/api${path}`, { method, headers: h, body: payload });
  const type = res.headers.get('content-type') || '';
  const json = type.includes('application/json') ? await res.json() : null;
  return { status: res.status, json, data: json?.data, error: json?.error, type, res };
}

/** Polls fn() until it returns a truthy value (events are asynchronous). */
async function poll(fn, { tries = 30, every = 500 } = {}) {
  for (let i = 0; i < tries; i++) {
    const v = await fn();
    if (v) return v;
    await sleep(every);
  }
  return null;
}

const ageOf = (dob) => {
  const d = new Date(dob);
  const n = new Date();
  let a = n.getFullYear() - d.getFullYear();
  if (n.getMonth() < d.getMonth() || (n.getMonth() === d.getMonth() && n.getDate() < d.getDate())) a--;
  return a;
};
const today = () => new Date().toISOString().slice(0, 10);
const pdfFile = (name) => {
  const form = new FormData();
  form.append('file', new Blob(['%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n'], { type: 'application/pdf' }), name);
  return form;
};
const reasonOf = (r) => `${r.status} ${r.error?.message || ''} ${JSON.stringify(r.error?.details || '')}`.slice(0, 300);

async function login(email, password) {
  const r = await api('POST', '/auth/login', { body: { email, password } });
  if (r.status !== 200) throw new Error(`login ${email} failed: ${reasonOf(r)}`);
  return { token: r.data.accessToken, user: r.data.user };
}

/** quote -> application -> details -> submit. Returns { quote, app }. */
async function applyFor(token, quoteBody, details) {
  const q = await api('POST', '/quotes', { token, body: quoteBody });
  if (q.status !== 201) throw new Error(`quote failed: ${reasonOf(q)}`);
  const a = await api('POST', '/applications', { token, body: { quoteId: q.data.id } });
  if (a.status !== 201) throw new Error(`application failed: ${reasonOf(a)}`);
  const p = await api('PATCH', `/applications/${a.data.id}`, { token, body: details });
  if (p.status !== 200) throw new Error(`application patch failed: ${reasonOf(p)}`);
  const s = await api('POST', `/applications/${a.data.id}/submit`, { token });
  return { quote: q.data, app: s.status === 200 ? s.data : null, submit: s };
}

/** Creates a payment and confirms it. Returns the confirmed payment. */
async function pay(token, target, method) {
  const key = crypto.randomUUID();
  const c = await api('POST', '/payments', { token, body: target, headers: { 'idempotency-key': key } });
  if (c.status !== 201 && c.status !== 200) throw new Error(`create payment failed: ${reasonOf(c)}`);
  const conf = await api('POST', `/payments/${c.data.payment.id}/confirm`, { token, body: method });
  return { created: c, key, confirmed: conf };
}

const CARD_OK = { method: 'CARD', card: { number: '4242424242424242', expiry: '12/30', cvv: '123', name: 'Asha Rao' } };
const CARD_FAIL = { method: 'CARD', card: { number: '4000000000000000', expiry: '12/30', cvv: '123', name: 'Asha Rao' } };

async function main() {
  console.log(`LifeSure end-to-end test against ${BASE}`);

  section('Phase 0: platform health');
  const health = await fetch(`${BASE}/api/health`).then((r) => r.json());
  check('all services healthy', health.status === 'ok', JSON.stringify(health.services));

  section('Phase 1: authentication');
  const customer = await login('customer@lifesure.local', PASSWORDS.customer);
  const officer = await login('officer@lifesure.local', PASSWORDS.officer);
  const admin = await login('admin@lifesure.local', PASSWORDS.admin);
  const C = customer.token;
  check('customer, officer and admin can log in', !!(C && officer.token && admin.token));
  const me = await api('GET', '/users/me', { token: C });
  check('customer KYC is verified (seed)', me.data?.kycStatus === 'VERIFIED');
  const dob = me.data.profile.dateOfBirth;
  const age = ageOf(dob);
  const proposer = {
    fullName: `${me.data.firstName} ${me.data.lastName}`,
    dateOfBirth: dob,
    gender: me.data.profile.gender || 'FEMALE',
    email: me.data.email,
    phone: me.data.phone || '9876543210',
    addressLine1: me.data.profile.addressLine1 || '12 MG Road',
    city: me.data.profile.city || 'Pune',
    state: me.data.profile.state || 'Maharashtra',
    pincode: me.data.profile.pincode || '411001',
  };
  const self = { fullName: proposer.fullName, dateOfBirth: dob, gender: proposer.gender, occupation: 'Software Engineer' };
  const nominee = [{ fullName: 'Vikram Rao', relationship: 'SPOUSE', dateOfBirth: '1990-02-20', sharePercent: 100 }];
  const noDecl = {
    PREVIOUSLY_DECLINED: false, HOSPITALIZED_LAST_2_YEARS: false, MEDICAL_HISTORY: false, TERMINAL_ILLNESS: false,
    HAZARDOUS_HOBBY: false, HAZARDOUS_SPORTS_PROFESSIONAL: false, EXISTING_DISABILITY: false, COMMERCIAL_USE: false,
    VEHICLE_MODIFIED: false, CLAIMS_LAST_3_YEARS: 0,
  };

  section('Phase 2: products & quotes');
  const products = await api('GET', '/products');
  check('4 products listed', products.data?.length === 4);
  const calc = await api('POST', '/quotes/calculate', {
    body: {
      productCode: 'PA_SAFE_GUARD',
      input: { age: 30, occupationClass: 2, annualIncome: 600000, sumInsured: 2500000 },
      riders: ['HOSPITAL_CASH', 'TEMPORARY_DISABILITY'],
    },
  });
  check('guest quote = BUSINESS_RULES worked example (₹4,734.75)', calc.data?.premium.totalAnnualPremium === 4734.75);

  section('Phase 3: apply → underwrite (auto) → pay → policy issued');
  const pa = await applyFor(
    C,
    {
      productCode: 'PA_SAFE_GUARD',
      input: { age, occupationClass: 1, annualIncome: 1200000, sumInsured: 2500000 },
      riders: ['HOSPITAL_CASH'],
    },
    { proposerDetails: proposer, insuredDetails: self, nominees: nominee, declarations: noDecl },
  );
  check('PA application auto-approved → PAYMENT_PENDING', pa.app?.status === 'PAYMENT_PENDING', pa.app ? pa.app.status : reasonOf(pa.submit));
  const converted = await poll(async () => (await api('GET', `/quotes/${pa.quote.id}`, { token: C })).data?.status === 'CONVERTED');
  check('quote marked CONVERTED via application.submitted event', !!converted);

  // Idempotency + failed payment
  const key = crypto.randomUUID();
  const p1 = await api('POST', '/payments', { token: C, body: { purpose: 'NEW_POLICY', applicationId: pa.app?.id }, headers: { 'idempotency-key': key } });
  const p1again = await api('POST', '/payments', { token: C, body: { purpose: 'NEW_POLICY', applicationId: pa.app?.id }, headers: { 'idempotency-key': key } });
  check('payment created with server-side amount', p1.data?.payment.amount === pa.app?.finalPremium, `${p1.data?.payment.amount} vs ${pa.app?.finalPremium}`);
  check('same Idempotency-Key returns the same payment', p1.data?.payment.id && p1.data.payment.id === p1again.data?.payment.id);
  const noKey = await api('POST', '/payments', { token: C, body: { purpose: 'NEW_POLICY', applicationId: pa.app?.id } });
  check('payment without Idempotency-Key rejected', noKey.status === 400 || noKey.status === 422, String(noKey.status));
  const failedPay = await api('POST', `/payments/${p1.data?.payment.id}/confirm`, { token: C, body: CARD_FAIL });
  check('card ending 0000 is declined', failedPay.data?.status === 'FAILED', failedPay.data?.failureReason || reasonOf(failedPay));

  const okPay = await pay(C, { purpose: 'NEW_POLICY', applicationId: pa.app?.id }, CARD_OK);
  check('retry with 4242 card succeeds', okPay.confirmed.data?.status === 'SUCCEEDED', reasonOf(okPay.confirmed));
  const paymentId = okPay.confirmed.data?.id;
  const receipt = await api('GET', `/payments/${paymentId}/receipt`, { token: C });
  check('receipt PDF downloads', receipt.status === 200 && receipt.type.includes('pdf'), `${receipt.status} ${receipt.type}`);

  const paPolicy = await poll(async () => {
    const r = await api('GET', '/policies/me', { token: C });
    return r.data?.find((p) => p.applicationId === pa.app?.id);
  });
  check('policy issued after payment.succeeded', paPolicy?.status === 'ACTIVE', paPolicy?.policyNumber);
  if (paPolicy) {
    // The PDF is generated right after the policy row is committed
    const doc = await poll(async () => {
      const r = await api('GET', `/policies/${paPolicy.id}/document`, { token: C });
      return r.status === 200 ? r : null;
    });
    check('policy PDF downloads', doc?.type.includes('pdf'), doc ? doc.type : 'not available');
    const appAfter = await api('GET', `/applications/${pa.app.id}`, { token: C });
    check('application COMPLETED', appAfter.data?.status === 'COMPLETED');
  }
  const paidAgain = await api('POST', '/payments', {
    token: C,
    body: { purpose: 'NEW_POLICY', applicationId: pa.app?.id },
    headers: { 'idempotency-key': crypto.randomUUID() },
  });
  check('cannot pay a completed application twice', paidAgain.status === 422, String(paidAgain.status));

  section('Phase 3: referral → admin approves with loading → pay (UPI) → free-look cancel → refund');
  const term = await applyFor(
    C,
    {
      productCode: 'TERM_LIFE_PROTECT',
      input: { age, gender: proposer.gender, smoker: false, annualIncome: 2000000, sumAssured: 30000000, policyTermYears: 30 },
      riders: [],
      paymentFrequency: 'ANNUAL',
    },
    { proposerDetails: proposer, insuredDetails: self, nominees: nominee, declarations: noDecl },
  );
  check('₹3 crore term life is referred → UNDER_REVIEW', term.app?.status === 'UNDER_REVIEW', term.app ? `${term.app.status} ${term.app.underwritingReasons}` : reasonOf(term.submit));
  const forbiddenDecision = await api('POST', `/applications/${term.app?.id}/decision`, { token: C, body: { decision: 'APPROVE', notes: 'x' } });
  check('customer cannot decide applications', forbiddenDecision.status === 403);
  const queue = await api('GET', '/applications?status=UNDER_REVIEW', { token: admin.token });
  check('admin underwriting queue lists it', !!queue.data?.some((a) => a.id === term.app?.id));
  const decided = await api('POST', `/applications/${term.app?.id}/decision`, {
    token: admin.token,
    body: { decision: 'APPROVE', loadingPercent: 25, notes: 'High sum assured, 25% loading' },
  });
  const expected = Math.round(term.app?.quotedPremium * 1.25 * 100) / 100;
  check('approved with 25% loading', decided.data?.status === 'PAYMENT_PENDING' && decided.data?.finalPremium === expected, `${decided.data?.finalPremium} vs ${expected}`);
  const upi = await pay(C, { purpose: 'NEW_POLICY', applicationId: term.app?.id }, { method: 'UPI', upiId: 'asha@okbank' });
  check('UPI payment succeeds', upi.confirmed.data?.status === 'SUCCEEDED', reasonOf(upi.confirmed));
  const termPolicy = await poll(async () => {
    const r = await api('GET', '/policies/me', { token: C });
    return r.data?.find((p) => p.applicationId === term.app?.id);
  });
  check('term policy issued', termPolicy?.status === 'ACTIVE', termPolicy?.policyNumber);
  if (termPolicy) {
    const cancel = await api('POST', `/policies/${termPolicy.id}/cancel`, { token: C, body: { reason: 'Changed my mind' } });
    check('cancel within free-look', cancel.data?.status === 'CANCELLED', reasonOf(cancel));
    const refunded = await poll(async () => {
      const r = await api('GET', `/payments/${upi.confirmed.data.id}`, { token: C });
      return r.data?.status === 'REFUNDED' ? r.data : null;
    });
    check('full refund via policy.cancelled event', !!refunded);
  }

  section('Phase 3: automatic decline');
  const motor = await applyFor(
    C,
    {
      productCode: 'MOTOR_SECURE_DRIVE',
      input: {
        vehicleType: 'CAR', make: 'Maruti', model: 'Baleno', fuelType: 'PETROL', engineCC: 1197, exShowroomPrice: 700000,
        registrationDate: '2024-07-10', registrationCityTier: 1, coverType: 'COMPREHENSIVE', claimFreeYears: 2,
        claimInLastPolicyYear: false,
      },
      riders: ['ZERO_DEP'],
    },
    {
      proposerDetails: proposer,
      insuredDetails: { registrationNumber: 'MH12AB1234', chassisNumber: 'MA3EWDE1S00123456', engineNumber: 'K12MN1234567' },
      declarations: { ...noDecl, COMMERCIAL_USE: true },
    },
  );
  check('commercial-use motor application → REJECTED', motor.app?.status === 'REJECTED', motor.app ? motor.app.underwritingReasons?.join(',') : reasonOf(motor.submit));

  section('Phase 5: claims');
  if (paPolicy) {
    const types = await api('GET', `/claims/types?policyId=${paPolicy.id}`, { token: C });
    check('claim types for the PA policy', Array.isArray(types.data) && types.data.length > 0, types.data?.map((t) => t.claimType).join(','));
    const noRider = await api('POST', '/claims', {
      token: C,
      body: { policyId: paPolicy.id, claimType: 'ACCIDENT_MEDICAL_EXPENSES', incidentDate: today(), description: 'Fell off bike', claimedAmount: 10000, typeDetails: {}, payeeDetails: { name: 'Asha Rao', accountNumber: '123456789012', ifsc: 'HDFC0001234' } },
    });
    check('claim needing a rider that was not bought is rejected', noRider.status === 422, String(noRider.status));

    const claim = await api('POST', '/claims', {
      token: C,
      body: {
        policyId: paPolicy.id, claimType: 'PERMANENT_DISABILITY', incidentDate: today(),
        description: 'Road accident resulting in permanent disability', claimedAmount: 1000000,
        typeDetails: { location: 'Pune' }, payeeDetails: { name: 'Asha Rao', accountNumber: '123456789012', ifsc: 'HDFC0001234' },
      },
    });
    check('customer files a claim', claim.status === 201 && claim.data?.status === 'SUBMITTED', reasonOf(claim));
    const claimId = claim.data?.id;
    check('bank account is masked', claim.data && !JSON.stringify(claim.data).includes('123456789012'));

    if (claimId) {
      const early = await api('POST', `/claims/${claimId}/assign`, { token: officer.token, body: { officerId: officer.user.id } });
      check('officer assigns the claim to self', early.status === 200, reasonOf(early));
      const approveTooEarly = await api('POST', `/claims/${claimId}/status`, { token: officer.token, body: { toStatus: 'APPROVED', approvedAmount: 900000, note: 'ok' } });
      check('cannot approve before required documents are uploaded', approveTooEarly.status === 422, String(approveTooEarly.status));
      const info = await api('POST', `/claims/${claimId}/status`, { token: officer.token, body: { toStatus: 'INFO_REQUESTED', note: 'Please upload the documents' } });
      check('officer requests more info', info.data?.status === 'INFO_REQUESTED', reasonOf(info));

      const detail = await api('GET', `/claims/${claimId}`, { token: C });
      for (const docType of detail.data?.missingDocuments || detail.data?.requiredDocuments || []) {
        await api('POST', `/claims/${claimId}/documents`, { token: C, form: (() => { const f = pdfFile(`${docType}.pdf`); f.append('docType', docType); return f; })() });
      }
      const after = await api('GET', `/claims/${claimId}`, { token: C });
      check('customer uploads all required documents', after.data?.missingDocuments?.length === 0, JSON.stringify(after.data?.missingDocuments));
      const respond = await api('POST', `/claims/${claimId}/respond`, { token: C, body: { note: 'Documents uploaded' } });
      check('customer responds → UNDER_REVIEW', respond.data?.status === 'UNDER_REVIEW', reasonOf(respond));
      const approve = await api('POST', `/claims/${claimId}/status`, { token: officer.token, body: { toStatus: 'APPROVED', approvedAmount: 900000, note: 'Verified' } });
      check('officer approves ₹9,00,000', approve.data?.status === 'APPROVED', reasonOf(approve));
      const settle = await api('POST', `/claims/${claimId}/status`, { token: officer.token, body: { toStatus: 'SETTLED', note: 'Paid out' } });
      check('claim settled with a reference', settle.data?.status === 'SETTLED' && !!settle.data?.settlementReference, reasonOf(settle));
      const claimed = await poll(async () => (await api('GET', `/policies/${paPolicy.id}`, { token: C })).data?.status === 'CLAIMED');
      check('policy terminated (CLAIMED) via claim.settled event', !!claimed);
    }
  }

  section('Phase 4: notifications');
  const unread = await poll(async () => {
    const r = await api('GET', '/notifications/me/unread-count', { token: C });
    return r.data?.count > 0 ? r.data.count : null;
  });
  check('customer has unread in-app notifications', !!unread, String(unread));
  const list = await api('GET', '/notifications/me?limit=50', { token: C });
  const types = new Set(list.data?.map((n) => n.eventType));
  for (const t of ['policy.issued', 'payment.succeeded', 'claim.settled', 'policy.cancelled']) {
    check(`notification for ${t}`, types.has(t));
  }
  const readAll = await api('PATCH', '/notifications/me/read-all', { token: C });
  check('mark all read', readAll.status === 200 || readAll.status === 204);
  try {
    const mail = await fetch(`${MAILPIT}/api/v1/messages?limit=1`).then((r) => r.json());
    check('emails delivered to Mailpit', mail.total > 0, `${mail.total} messages`);
  } catch {
    check('emails delivered to Mailpit', false, 'Mailpit not reachable');
  }

  section('Phase 6: admin & security');
  for (const [path, label] of [
    ['/users?limit=5', 'users'],
    ['/payments?limit=5', 'payments'],
    ['/notifications?limit=5', 'notification log'],
    ['/products?includeInactive=true', 'products incl. inactive'],
    ['/claims?limit=5', 'claims queue'],
    ['/policies?limit=5', 'policies'],
  ]) {
    const r = await api('GET', path, { token: admin.token });
    check(`admin can list ${label}`, r.status === 200, String(r.status));
  }
  const other = await api('POST', '/auth/register', {
    body: { email: `e2e${Date.now()}@example.com`, password: 'secret123', firstName: 'Other', lastName: 'User' },
  });
  if (paPolicy) {
    const peek = await api('GET', `/policies/${paPolicy.id}`, { token: other.data?.accessToken });
    check("another customer cannot see someone else's policy", peek.status === 404 || peek.status === 403, String(peek.status));
  }
  const noKyc = await (async () => {
    const t = other.data?.accessToken;
    const q = await api('POST', '/quotes', { token: t, body: { productCode: 'PA_SAFE_GUARD', input: { age: 30, occupationClass: 1, annualIncome: 1200000, sumInsured: 500000 } } });
    const a = await api('POST', '/applications', { token: t, body: { quoteId: q.data?.id } });
    return api('POST', `/applications/${a.data?.id}/submit`, { token: t });
  })();
  check('submit without verified KYC is blocked (422)', noKyc.status === 422, reasonOf(noKyc));

  console.log(`\n${failed ? '✘' : '✔'} ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main().catch((err) => {
  console.error('\nE2E aborted:', err.message);
  process.exit(1);
});
