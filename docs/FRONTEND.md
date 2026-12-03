# Frontend (React)

## Stack
| Concern | Choice |
|---|---|
| Build | Vite (JavaScript, JSX) |
| Routing | React Router |
| Server state | TanStack Query (caching, refetch, mutations) |
| HTTP | axios instance with auth interceptors |
| UI kit | MUI (Material UI) + MUI X Date Pickers |
| Forms | React Hook Form + Zod (`@hookform/resolvers`) |
| Tests | Vitest + React Testing Library |
| Production serving | Caddy container (`frontend/Dockerfile`), same origin as the API |

## Folder structure
```
frontend/
├── src/
│   ├── main.jsx
│   ├── App.jsx                 # providers + router
│   ├── api/                    # axios client + one module per service (authApi.js, quotesApi.js, ...)
│   ├── auth/                   # AuthContext, useAuth, ProtectedRoute, RoleRoute
│   ├── components/             # shared UI: Layout, PageHeader, StatusChip, Money, FileUpload, ConfirmDialog
│   ├── features/               # one folder per domain
│   │   ├── products/  quotes/  applications/  policies/
│   │   ├── payments/  claims/  profile/  notifications/
│   │   └── admin/  staff/
│   │       └── <feature>/{pages,components,hooks,schemas}.jsx
│   ├── routes/                 # route table
│   ├── utils/                  # formatters (currency INR, dates), constants
│   └── theme.js
├── public/
├── index.html
├── vite.config.js              # dev proxy /api → http://localhost:8080
├── Caddyfile                   # prod: serve dist/ + reverse-proxy /api → gateway
└── Dockerfile
```

## Auth handling
- The access token is kept **in memory** (AuthContext). It is never written to localStorage.
- The refresh token is an `httpOnly` cookie set by the API. `axios` uses `withCredentials: true`.
- On app load, call `POST /api/auth/refresh` to restore the session.
- On a `401`, the response interceptor calls refresh once, retries the original request, and logs out if that fails.
- `<ProtectedRoute>` requires login. `<RoleRoute roles={['ADMIN']}>` guards staff areas.

## Routes

### Public
| Path | Page |
|---|---|
| `/` | Home: hero, 4 insurance type cards, how it works |
| `/products` | Product list, filter by type |
| `/products/:code` | Product detail: features, exclusions, riders, "Get quote" |
| `/quote/:productCode` | Quote form (type-specific), live premium breakdown via `/api/quotes/calculate`; "Save & continue" asks the user to log in |
| `/login`, `/register` | Auth |

### Customer (`/app`)
| Path | Page |
|---|---|
| `/app` | Dashboard: active policies, dues/renewals, open claims, recent notifications |
| `/app/profile` | Tabs: Personal details · Family members · KYC upload |
| `/app/quotes` | Saved quotes → "Apply" |
| `/app/applications` | My applications with status chips |
| `/app/applications/:id` | **Stepper:** Proposer → Insured details → Nominees → Declarations → Review & submit → (result: approved/under review/rejected) → Pay |
| `/app/checkout/:paymentId` | **Mock checkout:** tabs Card / UPI / Net banking, shows test values, result screen |
| `/app/policies` | My policies |
| `/app/policies/:id` | Policy detail: coverage, riders, nominees, history, download PDF, pay premium / renew / cancel / edit nominees |
| `/app/payments` | Payment history, download receipts |
| `/app/claims` | My claims |
| `/app/claims/new` | File claim: pick policy → claim type (filtered by policy) → details → documents → review |
| `/app/claims/:id` | Claim detail: status timeline, documents, respond to info request, withdraw |
| `/app/notifications` | Notification list (bell icon in header shows unread count, polled every 60s) |
| `/app/assistant` | **Policy assistant** (any logged-in role, nav "Ask AI"): chat with suggested questions, product filter, answers with `[n]` source chips (hover shows the excerpt), list of indexed documents; admins get "Re-ingest documents". History lives in component state only |

### Claims Officer (`/staff`)
| Path | Page |
|---|---|
| `/staff/claims` | Queue: tabs Unassigned / Mine / All, filters |
| `/staff/claims/:id` | Review: policy summary, documents viewer, history, actions (assign to me, request info, approve with amount, reject, settle) |
| `/staff/claims/new` | File a death claim on behalf of a nominee |

### Admin (`/admin`)
| Path | Page |
|---|---|
| `/admin` | Overview counts (pending underwriting, open claims, payments today) |
| `/admin/underwriting` | Applications `UNDER_REVIEW` → detail with fired rules → approve (loading %) / reject |
| `/admin/users` | Users list, create staff, suspend, KYC verify/reject with document preview |
| `/admin/products` | Product list, edit rates/riders (JSON editor for `rates`), activate/deactivate |
| `/admin/policies` | Search policies |
| `/admin/payments` | Payments, manual refund |
| `/admin/notifications` | Delivery log |
| `/admin/claims` | Same as the staff queue plus assignment to any officer |

## Type-specific forms
Each insurance type has one quote form component and one insured-details component. They are chosen by `insuranceType`:
```
features/quotes/forms/{HealthQuoteForm,PersonalAccidentQuoteForm,TermLifeQuoteForm,MotorQuoteForm}.jsx
features/applications/insured/{HealthInsured,PersonalAccidentInsured,TermLifeInsured,MotorInsured}.jsx
```
The Zod schemas mirror the backend input schemas in BUSINESS_RULES.md (the server is still the authority).

## UX rules
- Show money as `₹24,226.16` (`Intl.NumberFormat('en-IN', {style:'currency', currency:'INR'})`).
- Every status has one colour via `<StatusChip>` (green = active/approved/settled, amber = pending/review, red = rejected/lapsed/failed, grey = draft/expired/cancelled).
- Show API `error.message` in a snackbar. Map `details[]` onto form fields.
- Disable submit buttons while a mutation is pending (prevents double payments).
- Responsive down to 360px width.
