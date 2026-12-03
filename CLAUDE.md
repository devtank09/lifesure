# CLAUDE.md

Guidance for Claude Code (and humans) working in this repository.

## Project

LifeSure is a learning-oriented insurance platform built as microservices. It covers Health, Personal Accident,
Term Life and Motor insurance, plus a Policy Q&A assistant (RAG on Azure AI Foundry + Azure AI Search).
The `docs/` folder is the **source of truth**. Read the relevant doc before implementing anything, and update the doc in the same change if the design changes.

## Where to look

- Architecture & flows → `docs/ARCHITECTURE.md`
- Service boundaries, ports, env vars → `docs/SERVICES.md`
- Schemas & status lifecycles → `docs/DATA_MODEL.md`
- Endpoints → `docs/API_SPEC.md`
- Events → `docs/EVENTS.md`
- Premium/underwriting/claims rules → `docs/BUSINESS_RULES.md`
- React app → `docs/FRONTEND.md`
- Conventions → `docs/CODING_STANDARDS.md`
- Current phase & tasks → `docs/ROADMAP.md`

## Non-negotiable rules

1. **Database per service.** A service never reads or writes another service's database. Use the REST
   `/internal/*` endpoints or events instead.
2. **The gateway is the only public entry point.** Services trust `x-user-*` headers only because the gateway
   strips and re-sets them. `/internal/*` routes require the `x-internal-key` header and are never routed by the gateway.
3. **Never trust amounts from the client.** Premiums come from the Product & Quote Service; payable amounts
   come from the Policy Service's `/internal/payables` endpoint.
4. **Event consumers must be idempotent.** Record processed `eventId`s.
5. **Keep it simple.** This is a learning project with 8 deployable units (gateway + 7 services; the Assistant Service
   was added by ADR-022). Don't add services, frameworks or infrastructure without recording an ADR in `docs/DECISIONS.md`.
6. Stack: Node.js 24 (ESM JavaScript) + Express 5, React 19 + Vite 7 + MUI 7 + React Router 7, Prisma 6 (PostgreSQL),
   Mongoose 8 (MongoDB), RabbitMQ (amqplib), Zod 4, openai 6 + @azure/search-documents 12 (assistant only),
   Vitest + Supertest. Deployed with Docker Compose on a single Azure VM.

## Commands

```bash
npm install                 # all workspaces + Prisma client generation
npm run env:init            # the single root .env (random secrets) from .env.example; apps on the host read it too
npm run infra:up            # postgres, mongo, rabbitmq, azurite, mailpit (Docker)
npm run db:migrate          # apply Prisma migrations
npm run db:seed             # demo users + product catalog (products also auto-load when empty)
npm run dev                 # gateway + services + Vite (http://localhost:5173)
npm test                    # Vitest in every workspace
npm run lint                # ESLint (backend)
npm run build -w frontend   # production build of the React app
docker compose --profile infra --profile apps up -d --build   # full stack on http://localhost
npm run ingest              # RAG: load services/assistant-service/knowledge/* into Azure AI Search (needs AZURE_* settings)
node scripts/e2e.mjs        # end-to-end test of all phases (BASE_URL=http://localhost:5173 for dev mode)

# New Prisma migration (inside a service folder):
npm run db:migrate:dev -- --name <change>
```
Conventions to remember: services mount full `/api/...` paths (the gateway does not strip prefixes); parsed query/params
live on `req.validated` (Express 5 `req.query` is read-only); each Prisma service generates its client into `src/generated/prisma`.
