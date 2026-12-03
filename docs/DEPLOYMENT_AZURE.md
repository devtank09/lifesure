# Azure Deployment (single Azure VM)

LifeSure runs on **one Azure Linux VM** that you create yourself. The VM runs the same Docker Compose stack as your
laptop (ADR-015). The step-by-step commands are in the root [README.md](../README.md#4-deploy-to-an-azure-vm).
This page explains the target architecture and how to operate it.

## 1. Target architecture

```mermaid
flowchart LR
    U([Browser]) -->|HTTP :80 / HTTPS :443| NSG{{Azure NSG<br/>22, 80, 443 only}}
    NSG --> WEB

    subgraph VM[Azure VM · Ubuntu 24.04 · Docker Compose]
        WEB[web: Caddy<br/>React build + reverse proxy<br/>auto HTTPS]
        GW[gateway :8080]
        subgraph SVC[services]
            US[user :4001]
            PQ[product-quote :4002]
            PS[policy :4003]
            PY[payment :4004]
            CS[claims :4005]
            NS[notification :4006]
            AS[assistant :4007]
        end
        subgraph INFRA[infrastructure]
            PG[(postgres)]
            MG[(mongo)]
            MQ{{rabbitmq}}
            AZ[(azurite blob)]
            MP[mailpit]
        end
        DISK[(Docker volumes<br/>on managed disk)]
    end

    WEB -->|/api/*| GW --> SVC
    SVC --> INFRA
    INFRA --> DISK
```

- Only the **`web`** container publishes ports to the internet (80/443).
- Every other container publishes only to `127.0.0.1` (or not at all), so you can reach them through an **SSH tunnel** and nothing else can.
- The browser sees a **single origin**: Caddy serves the React app and proxies `/api/*` to the gateway.
  That avoids CORS problems and lets the refresh cookie be `SameSite=Lax`.

## 2. VM sizing

| Setting | Recommendation |
|---|---|
| Image | Ubuntu Server 24.04 LTS (x64) |
| Size | `Standard_B2ms` (2 vCPU, 8 GiB). `B2s` (4 GiB) works for a demo but is tight once all 7 services run |
| OS disk | 64 GiB Premium SSD (or Standard SSD to save cost) |
| Auth | SSH public key (no password) |
| Public IP | Static, with a **DNS name label** (e.g. `lifesure-demo.centralindia.cloudapp.azure.com`), required for HTTPS |
| NSG inbound | 22 (restricted to **your IP**), 80, 443 |
| Auto-shutdown | Optional, to save cost |

## 3. What runs where (local vs VM)

| Concern | Local laptop | Azure VM |
|---|---|---|
| Frontend | Vite dev server :5173 (dev mode) or `web` container | `web` container (Caddy) on 80/443 |
| Services | Node on the host (dev mode) or containers | Containers |
| PostgreSQL / MongoDB / RabbitMQ | Containers | Containers (data in Docker volumes) |
| Blob storage | Azurite container | Azurite container (optional: a real Azure Storage account, see §6) |
| Email | Mailpit (UI :8025) | Mailpit by default (UI via SSH tunnel). Optional: real SMTP provider (§6) |
| Secrets | `.env` | `.env` on the VM (`chmod 600`), never committed |
| HTTPS | none | Caddy obtains a Let's Encrypt certificate automatically when `SITE_ADDRESS` is a DNS name |

## 4. Configuration (root `.env`)

Docker Compose reads the root `.env`. The ones you must change on the VM:

| Variable | VM value |
|---|---|
| `SITE_ADDRESS` | `lifesure-demo.<region>.cloudapp.azure.com` (HTTPS) or `:80` (HTTP only, use the IP) |
| `COOKIE_SECURE` | `true` with HTTPS, `false` with HTTP only |
| `POSTGRES_PASSWORD` | strong random value (letters/digits only, it's embedded in a URL) |
| `RABBITMQ_PASSWORD` | strong random value (letters/digits only) |
| `JWT_ACCESS_SECRET` | `openssl rand -hex 32` |
| `INTERNAL_API_KEY` | `openssl rand -hex 24` |

Generate values with `openssl rand -hex 24`.

## 5. Operations

| Task | Command (run in the repo folder on the VM) |
|---|---|
| Status | `docker compose ps` |
| Logs (all / one) | `docker compose logs -f --tail=100` / `docker compose logs -f user-service` |
| Deploy a new version | `git pull && docker compose --profile infra --profile apps up -d --build` |
| Restart one service | `docker compose restart policy-service` |
| Seed users (own passwords!) | `docker compose exec -e SEED_ADMIN_PASSWORD=... -e SEED_OFFICER_PASSWORD=... -e SEED_CUSTOMER_PASSWORD=... user-service npm run db:seed` |
| Open Mailpit / RabbitMQ UI | from your laptop: `ssh -L 8025:localhost:8025 -L 15672:localhost:15672 azureuser@<vm>`, then browse to `http://localhost:8025` |
| Postgres shell | `docker compose exec postgres psql -U lifesure -d lifesure_users` |
| Backup Postgres | `docker compose exec -T postgres pg_dumpall -U lifesure > backup-$(date +%F).sql` |
| Backup Mongo | `docker compose exec -T mongo mongodump --archive > mongo-$(date +%F).archive` |
| Free disk space | `docker image prune -f` |
| Stop everything | `docker compose --profile infra --profile apps down` (add `-v` **only** if you want to delete all data) |

Containers use `restart: unless-stopped`, and Docker starts on boot, so the app comes back after a VM restart.

**Backups:** besides the commands above, enable **Azure Backup** for the VM (snapshots the whole disk) or copy dumps to a
Storage Account with `azcopy`.

## 6. Optional upgrades

| Upgrade | How |
|---|---|
| Real email | Set `SMTP_HOST`, `SMTP_PORT=587`, `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM` to a provider such as SendGrid, Mailgun or Brevo. (Azure blocks outbound port 25, so use 587.) |
| Real Azure Blob Storage | Create a Storage Account and set `BLOB_CONNECTION_STRING` to its connection string. No code changes. |
| Managed databases | Point `*_DATABASE_URL` / `MONGO_URL` at Azure Database for PostgreSQL / Cosmos DB for MongoDB and remove those containers from the `infra` profile |
| CI/CD | A GitHub Actions workflow that SSHes into the VM and runs the deploy command |

## 6a. Policy assistant: Azure AI Foundry + Azure AI Search (ADR-022)

The assistant is the only part of LifeSure that uses managed Azure services. The same settings work on a laptop
and on the VM: put them in the root `.env` (the only env file), then restart (`npm run dev` / `docker compose up -d assistant-service`).

1. **Azure AI Foundry** (ai.azure.com): create a project (this also creates the Foundry resource), in a region that offers
   the models below.
   - *Models + endpoints → Deploy model*: deploy a chat model (e.g. `gpt-4.1-mini`; any GPT chat model works) and
     `text-embedding-3-small`. The **deployment names** you choose go into `AZURE_OPENAI_CHAT_DEPLOYMENT` and
     `AZURE_OPENAI_EMBEDDING_DEPLOYMENT`.
   - Resource endpoint (`https://<resource>.openai.azure.com` or `https://<resource>.services.ai.azure.com`) →
     `AZURE_OPENAI_ENDPOINT`; key → `AZURE_OPENAI_API_KEY`. The code calls `<endpoint>/openai/v1/` (Azure OpenAI v1 API).
2. **Azure AI Search** (portal → *Create a resource → Azure AI Search*): the **Free** tier is enough for the demo (3 indexes,
   50 MB). URL → `AZURE_SEARCH_ENDPOINT`; *Settings → Keys* primary **admin** key → `AZURE_SEARCH_API_KEY`. The index
   (`AZURE_SEARCH_INDEX`, default `lifesure-policy-docs`) is created by the ingestion; don't create it by hand. Optionally
   connect the Search service to the Foundry project (*Management center → Connected resources*) to browse it from Foundry.
3. **Ingest the documents** (once, and again after changing files in `services/assistant-service/knowledge/`):
   `npm run ingest` locally, or `docker compose exec assistant-service npm run ingest` on the VM, or the
   *Re-ingest documents* button on `/app/assistant` as an admin.
4. **Check:** `curl -s localhost:4007/ready` → `"azure":"ok"`; ask a suggested question on `/app/assistant`; in the portal the
   index shows ~45 documents (chunks) in *Search explorer*.

Costs: the Search Free tier costs nothing. Embedding the three bundled documents once uses about 15k tokens. Each question uses
one embedding plus one chat completion (~2–3k input tokens), so set a budget alert on the resource group. If you change
`AZURE_OPENAI_EMBEDDING_DIMENSIONS` or the embedding model, delete the index in the portal and ingest again.

## 7. Security checklist
- [ ] SSH key auth only, and port 22 restricted to your IP in the NSG
- [ ] `sudo apt update && sudo apt upgrade -y` regularly (or enable unattended-upgrades)
- [ ] All secrets in `.env` set to random values (they are empty in `.env.example`), `chmod 600 .env`
- [ ] `ALLOW_JOB_TRIGGER=false`
- [ ] HTTPS enabled (`SITE_ADDRESS` = DNS name, `COOKIE_SECURE=true`)
- [ ] `docker compose ps` shows no infra ports bound to `0.0.0.0`
- [ ] `AZURE_OPENAI_API_KEY` / `AZURE_SEARCH_API_KEY` only in `.env`; a budget alert is set on the AI resources

## 8. Post-deploy smoke test
- [ ] `curl -s https://<site>/api/health` reports all services `ok`
- [ ] Register → log in → refresh the page (still logged in) → upload KYC → status VERIFIED
- [ ] (Later phases) quote → apply → pay → policy PDF downloads; email visible in Mailpit
