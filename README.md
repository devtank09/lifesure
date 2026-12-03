# LifeSure

LifeSure is an online insurance platform built as a **microservices learning project**.
Customers can browse products, get instant quotes, buy policies, pay premiums (mock gateway)
and file claims for four insurance types:

| Type | Code | Policy period |
|---|---|---|
| Health Insurance | `HEALTH` | 1 year, renewable |
| Personal Accident Insurance | `PERSONAL_ACCIDENT` | 1 year, renewable |
| Term Life Insurance | `TERM_LIFE` | 10–40 years, recurring premiums |
| Motor Insurance (Car / Two-wheeler) | `MOTOR` | 1 year, renewable |

It also has a **Policy Q&A assistant**: a chat that answers questions about the policy wordings using
retrieval-augmented generation (RAG) on **Azure AI Foundry** and **Azure AI Search** ([section 5](#5-policy-qa-assistant-rag-with-azure-ai-foundry)).

> ⚠️ Learning project: premium formulas and underwriting rules are illustrative, not actuarially or legally valid.
> No real payments are processed.

**Contents:**
[1. Status](#1-status) ·
[2. Architecture at a glance](#2-architecture-at-a-glance) ·
[3. Run locally](#3-run-locally) ·
[4. Deploy to an Azure VM](#4-deploy-to-an-azure-vm) ·
[5. Policy Q&A assistant (RAG)](#5-policy-qa-assistant-rag-with-azure-ai-foundry) ·
[6. Documentation](#6-documentation)

---

## 1. Status

| Phase | Scope | State |
|---|---|---|
| 0 | Monorepo, Docker Compose, shared packages | ✅ done |
| 1 | Auth, profile, family members, KYC (User Service + Gateway + React) | ✅ done |
| 2 | Product catalog, 4 premium calculators, live quotes, saved quotes | ✅ done |
| 3 | Applications, underwriting, mock payments, policy issuance + PDF | ✅ done |
| 4 | Notifications (email + in-app), renewals, instalments, scheduled jobs, cancellation + refunds | ✅ done |
| 5 | Claims: filing, documents, review workflow, settlement | ✅ done |
| 6 | Admin & staff screens (underwriting, users/KYC, products, payments, claims queue, notification log) | ✅ done |
| 7 | Hardening: 157 unit/HTTP tests + 53-check end-to-end script | ✅ (OpenAPI docs and CI workflow not done) |
| 8 | Azure VM deployment | 📋 ready to deploy: follow [section 4](#4-deploy-to-an-azure-vm) |
| 9 | Policy Q&A assistant: RAG on Azure AI Foundry + Azure AI Search | ✅ built and tested with fakes; needs your Azure resources ([section 5](#5-policy-qa-assistant-rag-with-azure-ai-foundry)) |

All seven domain services and the assistant service are implemented. `node scripts/e2e.mjs` exercises every phase end to end.

## 2. Architecture at a glance

```
Browser ──► web (Caddy: React app + /api proxy, auto-HTTPS) ──► gateway :8080 ──► user-service          :4001  (PostgreSQL)
                                                                              ├─► product-quote-service :4002  (MongoDB)
                                                                              ├─► policy-service        :4003  (PostgreSQL)
                                                                              ├─► payment-service       :4004  (PostgreSQL)
                                                                              ├─► claims-service        :4005  (PostgreSQL)
                                                                              ├─► notification-service  :4006  (MongoDB)
                                                                              └─► assistant-service     :4007  ──► Azure AI Foundry (GPT + embeddings)
                                                                                                                └► Azure AI Search (vector index)
                         services ◄──► RabbitMQ (events) · Azurite (files) · Mailpit (email)
```

- **Frontend:** React 19 + Vite + MUI · **Backend:** Node.js 24 + Express 5 (JavaScript, ES modules)
- **Data:** PostgreSQL (Prisma), MongoDB (Mongoose) · **Messaging:** RabbitMQ · **Files:** Azure Blob API (Azurite)
- **AI:** Azure AI Foundry (`openai` SDK, Azure OpenAI v1 API) + Azure AI Search (hybrid keyword/vector search)
- **Runtime:** one `docker-compose.yml` for both the laptop and the Azure VM
- **Configuration:** one `.env` file at the project root for everything (Docker and `npm run dev`); there are no per-service `.env` files

---

## 3. Run locally

### 3.1 Prerequisites

| Tool | Version | Check |
|---|---|---|
| Node.js | 24 LTS | `node -v` |
| npm | 11+ (bundled with Node 24) | `npm -v` |
| Docker Desktop | with Compose v2, **running** | `docker compose version` |
| Git | any | `git --version` |

### 3.2 First-time setup

**Step 1: Open a terminal in the project folder.**
```bash
cd lifesure
```

**Step 2: Install all dependencies.** This also generates the Prisma database client. It takes a few minutes the first time.
```bash
npm install
```

**Step 3: Create the `.env` file.** The project has **one** env file, `.env` in the project root. It is used by Docker
Compose *and* by every app you start on your computer. This command copies `.env.example` to `.env` and generates
**random secrets** (database and RabbitMQ passwords, JWT secret, internal API key). `.env` is git-ignored.
```bash
npm run env:init
```
Running it again never overwrites your values. It only adds settings that are new in `.env.example`.

**Step 4 (only if PostgreSQL is already installed on your computer):** port 5432 is taken, so the Docker Postgres must use
another port. Open `.env` and set `POSTGRES_HOST_PORT=5433`. Every app builds its database URL from it.

**Step 5: Start the infrastructure containers** (PostgreSQL, MongoDB, RabbitMQ, Azurite, Mailpit).
```bash
npm run infra:up
docker compose ps        # wait until postgres, mongo and rabbitmq show "(healthy)"
```

**Step 6: Create the database tables, the demo users and the product catalog.**
```bash
npm run db:migrate
npm run db:seed
```

### 3.3 Daily development (hot reload)

**Step 7: Start everything** (gateway, 7 services and the React dev server) in one terminal. The assistant service
starts even without Azure settings; its page just says it isn't configured until you follow [section 5](#5-policy-qa-assistant-rag-with-azure-ai-foundry).
```bash
npm run dev
```

**Step 8: Open http://localhost:5173** and log in with a demo account:

| Email | Password | Role |
|---|---|---|
| `customer@lifesure.local` | `Customer@12345` | Customer (KYC already verified) |
| `officer@lifesure.local` | `Officer@12345` | Claims officer |
| `admin@lifesure.local` | `Admin@12345` | Admin |

Or click **Sign up** to register a new customer. Then fill in your profile, add family members, and upload two
PDF/JPG/PNG files (ID proof + address proof) on the **KYC** tab. KYC becomes *Verified* automatically.

Try **Products → Get a quote**: the premium updates live as you type. Guests can price everything; log in as a customer to
save a quote (**My quotes**).

**Step 9: Stop.** Press `Ctrl+C` in the `npm run dev` terminal. The infrastructure keeps running. To stop it too:
```bash
npm run infra:down                              # stop containers, keep data
docker compose --profile infra down -v          # stop AND delete all local data
```

Useful local URLs:

| What | URL |
|---|---|
| App (dev mode) | http://localhost:5173 |
| Health of all services | http://localhost:5173/api/health |
| RabbitMQ UI (user `lifesure`, password = `RABBITMQ_PASSWORD` in `.env`) | http://localhost:15672 |
| Mailpit (caught emails) | http://localhost:8025 |

Quality checks:
```bash
npm test                    # unit + HTTP tests in every workspace
npm run lint                # ESLint
npm run build -w frontend   # production build of the React app
node scripts/e2e.mjs        # end-to-end test of every phase against the running stack (see 3.4)
```

### 3.4 Run the full stack in Docker (same as the Azure VM)

Use this to check the production setup before deploying. Stop `npm run dev` first (it uses the same ports).
```bash
docker compose --profile infra --profile apps up -d --build     # first build takes a few minutes
docker compose exec user-service npm run db:seed
```
Open **http://localhost** (port 80). Caddy serves the React app and forwards `/api` to the gateway.
Run the end-to-end test against it with `node scripts/e2e.mjs` (use `BASE_URL=http://localhost:5173` for dev mode).
Database migrations run automatically when the containers start, and the product catalog is loaded on first start.
```bash
docker compose ps                                   # status of every container
docker compose logs -f user-service                 # logs of one service
docker compose --profile infra --profile apps down  # stop everything (data is kept)
```

More details and troubleshooting: [docs/LOCAL_SETUP.md](docs/LOCAL_SETUP.md).

---

## 4. Deploy to an Azure VM

The VM runs **the same Docker Compose stack** as your laptop. Only the `web` container is reachable from the internet
(ports 80/443). Databases and services listen only inside the VM. Background: [docs/DEPLOYMENT_AZURE.md](docs/DEPLOYMENT_AZURE.md).

### 4.1 Put the code in a Git repository (on your laptop)

The VM downloads the code from GitHub (or any Git host). A **private** repository is recommended.
```bash
cd lifesure
git init
git add .
git commit -m "LifeSure initial version"
git branch -M main
git remote add origin https://github.com/<your-account>/lifesure.git
git push -u origin main
```
`.env` files are git-ignored, so no secrets are pushed.

### 4.2 Create the VM (Azure Portal)

1. Go to **portal.azure.com → Virtual machines → Create → Azure virtual machine**.
2. **Basics** tab:
   | Field | Value |
   |---|---|
   | Resource group | Create new: `rg-lifesure` |
   | Virtual machine name | `vm-lifesure` |
   | Region | One close to your users (e.g. *Central India*) |
   | Image | **Ubuntu Server 24.04 LTS – x64 Gen2** |
   | Size | **Standard_B2ms** (2 vCPU, 8 GiB). B2s (4 GiB) works for a small demo |
   | Authentication type | **SSH public key** |
   | Username | `azureuser` |
   | SSH public key source | *Generate new key pair* (download the `.pem` when asked) |
   | Public inbound ports | Allow selected ports: **SSH (22), HTTP (80), HTTPS (443)** |
3. **Disks** tab: OS disk size **64 GiB**, type *Standard SSD* (or Premium SSD).
4. Click **Review + create → Create**, then **Download private key and create resource**. Keep the `.pem` file safe.
5. When it's deployed, open the VM → **Overview** and note the **Public IP address**.
6. **Make the IP static and give it a DNS name** (needed for HTTPS):
   VM → **Overview → Public IP address** link → **Configuration** → Assignment: **Static**, DNS name label: e.g. `lifesure-demo` → **Save**.
   You now have a name like `lifesure-demo.centralindia.cloudapp.azure.com`.
7. **Restrict SSH to your own IP:** VM → **Network settings** → inbound rule for port 22 → Source: **My IP address** → Save.

### 4.3 Connect to the VM

On your laptop (PowerShell on Windows, Terminal on macOS/Linux):
```bash
# macOS/Linux: protect the key file
chmod 400 ~/Downloads/vm-lifesure_key.pem
# Windows PowerShell equivalent:
#   icacls $HOME\Downloads\vm-lifesure_key.pem /inheritance:r /grant:r "$($env:USERNAME):R"

ssh -i ~/Downloads/vm-lifesure_key.pem azureuser@<PUBLIC_IP>
```
All the following commands run **on the VM**.

### 4.4 Install Docker on the VM

```bash
sudo apt update && sudo apt upgrade -y
curl -fsSL https://get.docker.com | sudo sh          # Docker Engine + Compose plugin
sudo usermod -aG docker $USER                        # run docker without sudo
exit                                                 # log out ...
```
```bash
ssh -i ~/Downloads/vm-lifesure_key.pem azureuser@<PUBLIC_IP>   # ... and back in
docker version && docker compose version
```
*(Optional, recommended on a 4 GiB VM)* add 2 GiB of swap:
```bash
sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

### 4.5 Download the code

```bash
git clone https://github.com/<your-account>/lifesure.git
cd lifesure
```
For a private repository, GitHub asks for a username and a **personal access token** (GitHub → Settings → Developer
settings → Personal access tokens → *Fine-grained*, read-only access to this repository) instead of a password.

### 4.6 Configure secrets

```bash
cp .env.example .env
openssl rand -hex 32     # copy the output -> JWT_ACCESS_SECRET
openssl rand -hex 24     # run 3 times -> INTERNAL_API_KEY, POSTGRES_PASSWORD, RABBITMQ_PASSWORD
nano .env                # edit, then Ctrl+O, Enter, Ctrl+X to save and exit
chmod 600 .env
```
The secrets in `.env.example` are **empty on purpose**; Docker Compose refuses to start until they are set.
Values to set in `.env`:

| Variable | Value on the VM |
|---|---|
| `POSTGRES_PASSWORD`, `RABBITMQ_PASSWORD` | random values from `openssl rand -hex 24` |
| `JWT_ACCESS_SECRET` | value from `openssl rand -hex 32` |
| `INTERNAL_API_KEY` | value from `openssl rand -hex 24` |
| `SITE_ADDRESS` | `:80` for now (HTTP on the IP). Switched to your DNS name in step 4.9 |
| `COOKIE_SECURE` | `false` for now, `true` after step 4.9 |
| `ALLOW_JOB_TRIGGER` | leave `false` |
| `AZURE_*` | optional: the Policy assistant settings, see [section 5](#5-policy-qa-assistant-rag-with-azure-ai-foundry) |

> Set the passwords **before** the first start: PostgreSQL and RabbitMQ store them when their data volumes are created.

### 4.7 Build and start

```bash
docker compose --profile infra --profile apps up -d --build    # first build: ~5–10 minutes
docker compose ps                                              # wait until everything is "Up"/"healthy"
curl http://localhost/api/health                               # {"status":"ok",...}
```
Create the demo users **with your own passwords** (the VM is public, so don't use the demo ones):
```bash
docker compose exec \
  -e SEED_ADMIN_PASSWORD='<strong-password-1>' \
  -e SEED_OFFICER_PASSWORD='<strong-password-2>' \
  -e SEED_CUSTOMER_PASSWORD='<strong-password-3>' \
  user-service npm run db:seed
```

### 4.8 Open the app

Browse to **http://&lt;PUBLIC_IP&gt;**. Register, log in, edit your profile and upload KYC documents.

### 4.9 Enable HTTPS

Caddy (the `web` container) gets a free Let's Encrypt certificate automatically once it has a DNS name.
Ports 80 and 443 must be open (they are, from step 4.2).
```bash
nano .env
#   SITE_ADDRESS=lifesure-demo.centralindia.cloudapp.azure.com
#   COOKIE_SECURE=true
docker compose --profile infra --profile apps up -d             # recreates the containers whose settings changed
docker compose logs -f web                                       # look for "certificate obtained successfully"
```
Browse to **https://lifesure-demo.&lt;region&gt;.cloudapp.azure.com**. HTTP is redirected to HTTPS automatically.

### 4.10 Deploy a new version

On your laptop: commit and `git push`. Then on the VM:
```bash
cd ~/lifesure
git pull
docker compose --profile infra --profile apps up -d --build     # rebuilds changed images, runs new migrations
docker image prune -f                                            # free disk space from old images
```

### 4.11 Day-to-day operations

| Task | Command (in `~/lifesure` on the VM) |
|---|---|
| Status | `docker compose ps` |
| Logs | `docker compose logs -f --tail=100` or `docker compose logs -f user-service` |
| Restart a service | `docker compose restart user-service` |
| Mailpit / RabbitMQ UI | on your laptop: `ssh -i <key> -L 8025:localhost:8025 -L 15672:localhost:15672 azureuser@<IP>`, then open http://localhost:8025 / http://localhost:15672 |
| Back up PostgreSQL | `docker compose exec -T postgres pg_dumpall -U lifesure > backup-$(date +%F).sql` |
| Back up MongoDB | `docker compose exec -T mongo mongodump --archive > mongo-$(date +%F).archive` |
| Stop everything | `docker compose --profile infra --profile apps down` (never add `-v` unless you want to **delete all data**) |
| OS updates | `sudo apt update && sudo apt upgrade -y` (reboot if asked; containers restart automatically) |

Cost tip: **Stop (deallocate)** the VM in the portal when you aren't using it. Delete the `rg-lifesure` resource group to remove everything.

---

## 5. Policy Q&A assistant (RAG with Azure AI Foundry)

The **Ask AI** page (`/app/assistant`) answers questions such as *"Is there a waiting period for pre-existing conditions?"*
using **only** LifeSure's policy documents, and shows which document, section and page each fact comes from.
Design and reasons: [ADR-022](docs/DECISIONS.md) · service details: [docs/SERVICES.md §8](docs/SERVICES.md).

### 5.1 How it works

```
INGESTION (once, and again whenever the documents change):  npm run ingest
  services/assistant-service/knowledge/*.pdf|.md|.txt
     │ 1. extract text per page (unpdf)
     │ 2. split into ~1,000-character chunks per section, with a 1-sentence overlap
     │ 3. embed each chunk ──────────────────────────► Azure AI Foundry: text-embedding-3-small
     ▼ 4. upload chunk + vector + title/section/page ─► Azure AI Search index "lifesure-policy-docs"

QUESTION (every time a user asks):  POST /api/assistant/ask
  question ─► embed ─► hybrid search (keywords + vectors) top 5 chunks ─► prompt with numbered sources
           ─► Azure AI Foundry: GPT chat deployment ─► answer with [1] [2] citations ─► browser
```

Three demo documents are included in `services/assistant-service/knowledge/`:

| File | Product |
|---|---|
| `family-health-shield-policy-wording.pdf` | Health |
| `lifeprotect-term-plan-policy-wording.pdf` | Term Life |
| `securedrive-motor-policy-wording.pdf` | Motor |

### 5.2 What you need

- An **Azure subscription** in which you can create resources (a free or pay-as-you-go account works).
- About **15 minutes**. The rest of LifeSure keeps working while the assistant isn't configured.
- Costs: the Azure AI Search **Free** tier costs nothing. Model usage is pay-per-token: ingesting the three documents uses
  about 15k embedding tokens, and each question uses one embedding plus one chat call (~2–3k tokens). That's a few cents for
  a whole demo. Set a budget alert on the resource group anyway (step 12).

### 5.3 Step-by-step setup

**Step 1: Create a resource group.** In [portal.azure.com](https://portal.azure.com) → **Resource groups → Create**:
name `rg-lifesure-ai`, region e.g. **East US 2** or **Sweden Central** (regions with the widest choice of models).
Use the same region for everything below.

**Step 2: Create an Azure AI Foundry project.** Go to [ai.azure.com](https://ai.azure.com) and sign in with the same account.
Choose **Create new** (or **+ New project**). Select the **Azure AI Foundry resource** type, give the project a name
(e.g. `lifesure-assistant`), and under *Advanced options* pick the resource group and region from step 1. Click **Create**.
This creates a **Foundry resource** (it hosts the models) and a **project** inside it.

**Step 3: Deploy a chat model.** In the project: **Models + endpoints** (or *My assets → Models + endpoints*)
→ **+ Deploy model → Deploy base model** → search for **`gpt-4.1-mini`** → **Confirm**.
- Deployment name: `gpt-4.1-mini` (you will copy this name into `.env`)
- Deployment type: **Global Standard**
- Click **Deploy**.

Any GPT chat model works (`gpt-4.1`, `gpt-4o-mini`, `gpt-5-mini`, …). `gpt-4.1-mini` is cheap and good at sticking to sources.

**Step 4: Deploy the embedding model.** Same place: **+ Deploy model → Deploy base model → `text-embedding-3-small`**
→ deployment name `text-embedding-3-small` → **Deploy**. This model turns text into 1536-number vectors.

**Step 5: Copy the Foundry endpoint and key.** Open the chat deployment from step 3. Its details page shows:
- **Endpoint / Target URI**, e.g. `https://lifesure-ai.openai.azure.com/...` or `https://lifesure-ai.services.ai.azure.com/...`
- **Key**: click the copy icon.

You can also find both on the project's **Overview** page (*Azure OpenAI* endpoint + API key). Only the host part of the URL
is used, so the deployment URL, the resource URL or the project URL all work.

**Step 6: Create the Azure AI Search service.** In [portal.azure.com](https://portal.azure.com) → **Create a resource** →
search **Azure AI Search** → **Create**:
- Resource group: `rg-lifesure-ai`. Service name: e.g. `lifesure-search` (must be globally unique). Region: same as above.
- Pricing tier: **Change pricing tier → Free** (3 indexes, 50 MB: plenty for this demo).
- **Review + create → Create**, then **Go to resource**.

**Step 7: Copy the Search URL and admin key.**
- **Overview → Url**, e.g. `https://lifesure-search.search.windows.net`
- **Settings → Keys → Primary admin key**. Use an *admin* key, not a query key: the ingestion creates the index and uploads data.
  If the Keys page shows *Role-based access control* only, switch API access control to **Both** and save.

You don't need to create an index. The ingestion in step 10 creates it.

**Step 8: Put the values in the project's `.env`** (the single env file in the project root; run `npm run env:init` first if
the `AZURE_*` lines are missing):
```dotenv
AZURE_OPENAI_ENDPOINT=https://lifesure-ai.openai.azure.com
AZURE_OPENAI_API_KEY=<key from step 5>
AZURE_OPENAI_CHAT_DEPLOYMENT=gpt-4.1-mini
AZURE_OPENAI_EMBEDDING_DEPLOYMENT=text-embedding-3-small
AZURE_OPENAI_EMBEDDING_DIMENSIONS=1536
AZURE_SEARCH_ENDPOINT=https://lifesure-search.search.windows.net
AZURE_SEARCH_API_KEY=<admin key from step 7>
AZURE_SEARCH_INDEX=lifesure-policy-docs
```
The deployment settings take the **deployment names** you chose in steps 3–4, not the model names (here they're the same).

**Step 9: Restart and check the configuration.** Stop `npm run dev` (Ctrl+C) and start it again, then:
```bash
curl http://localhost:4007/ready
```
- `"azure":"error: not configured (...)"` → the listed settings are still empty in `.env`.
- An error saying the index `lifesure-policy-docs` doesn't exist → the configuration is complete and the keys work; the
  index is created in the next step.
- Any other error (e.g. *Forbidden*, *Unauthorized*, a DNS error) → check `AZURE_SEARCH_ENDPOINT` and `AZURE_SEARCH_API_KEY`.

**Step 10: Run the ingestion pipeline.**
```bash
npm run ingest
```
Expected output:
```
Index "lifesure-policy-docs":
  ok      Family Health Shield - Policy Wording: 3 pages, 16 chunks
  ok      LifeProtect Term Plan - Policy Wording: 3 pages, 15 chunks
  ok      SecureDrive Motor - Policy Wording: 3 pages, 13 chunks
```
Now `curl http://localhost:4007/ready` returns `"azure":"ok"`. In the portal, **Search service → Search management →
Indexes → lifesure-policy-docs** shows 44 documents (one per chunk). Try **Search explorer** with a word like `grace`.

**Step 11: Ask questions.** Open http://localhost:5173, log in (e.g. `customer@lifesure.local` / `Customer@12345`), and click
**Ask AI**. Click a suggested question or type your own. Hover a source chip to see the exact text the answer is based on.
Good test questions:

| Question | Expected answer (source) |
|---|---|
| How long is the grace period for monthly term life premiums? | 15 days; cover continues (Term Life §8) |
| What is the NCB after 3 claim-free years? | 35% on own-damage premium (Motor §7) |
| Are pre-existing conditions covered in health insurance? | Not during the first 2 years (Health §6) |
| Can I get a refund if I cancel my term plan after 2 months? | No: no surrender value after free-look (Term Life §11) |
| What is the capital of France? | "Could not find this in the policy documents" |

The same from the command line (any shell with `curl` and Node):
```bash
TOKEN=$(curl -s -X POST http://localhost:5173/api/auth/login -H 'content-type: application/json' \
  -d '{"email":"customer@lifesure.local","password":"Customer@12345"}' \
  | node -pe 'JSON.parse(require("fs").readFileSync(0)).data.accessToken')
curl -s -X POST http://localhost:5173/api/assistant/ask -H "authorization: Bearer $TOKEN" \
  -H 'content-type: application/json' \
  -d '{"question":"How long is the grace period for monthly term life premiums?","insuranceType":"TERM_LIFE"}'
```

**Step 12: Set a budget alert.** Portal → **Cost Management → Budgets → + Add**, scope `rg-lifesure-ai`, e.g. USD 5/month,
with an email alert at 80%.

### 5.4 Run it in Docker / on the Azure VM

It's the same `.env` file. On the VM, add the `AZURE_*` lines to `~/lifesure/.env` (section 4.6), then:
```bash
docker compose --profile infra --profile apps up -d --build      # (re)creates assistant-service with the new settings
docker compose exec assistant-service npm run ingest            # once; the index lives in Azure, not on the VM
```
An admin can also click **Re-ingest documents** on the Ask AI page.

### 5.5 Add or change documents

- **Add a document:** copy a text-based `.pdf`, `.md` or `.txt` file into `services/assistant-service/knowledge/`, add an entry
  to `knowledge/manifest.json` (title + `insuranceType`, so the product filter works), and run `npm run ingest` again.
  Scanned PDFs (images without a text layer) can't be read and need OCR first.
- **Edit a bundled document:** change the Markdown in `services/assistant-service/knowledge-src/`, run
  `npm run docs:generate -w services/assistant-service` to rebuild the PDFs, then `npm run ingest`.
- **Remove a document:** delete the file (and its manifest entry) and run `npm run ingest`. Its chunks are removed from the index.

Re-running the ingestion is always safe: chunks are replaced, never duplicated.

### 5.6 Settings you can tune (in `.env`)

| Setting | Default | Effect |
|---|---|---|
| `ASSISTANT_TOP_K` | `5` | Chunks sent to the model per question. More = more context, higher cost |
| `ASSISTANT_MAX_ANSWER_TOKENS` | `2000` | Upper limit for the answer (reasoning models such as gpt-5 count their reasoning here too) |
| `ASSISTANT_RATE_LIMIT_PER_MIN` | `10` | Questions per user per minute |
| `AZURE_OPENAI_EMBEDDING_DIMENSIONS` | `1536` | Must match the embedding model. After changing it (or the model), **delete the index** in the portal and ingest again |
| `AZURE_SEARCH_INDEX` | `lifesure-policy-docs` | Index name; a new name means a new, empty index |

### 5.7 Troubleshooting

| Symptom | Cause and fix |
|---|---|
| Ask AI page: *"not configured yet"* (HTTP 503) | One or more `AZURE_*` values are empty. `curl localhost:4007/ready` lists them. Restart `npm run dev` after editing `.env` |
| *"temporarily unavailable"* (HTTP 502) | Azure rejected a call. The `assist` lines in the `npm run dev` output show the reason: **401** = wrong key; **404 DeploymentNotFound** = the deployment name in `.env` doesn't match Foundry (names are case-sensitive); **429** = model quota exceeded, raise the deployment's tokens-per-minute in Foundry or wait |
| Ingestion fails with **403** from Search | You used a query key; use the **admin** key, or enable API keys (step 7) |
| Ingestion fails with a vector **dimensions** error | `AZURE_OPENAI_EMBEDDING_DIMENSIONS` doesn't match the existing index. Delete the index in the portal and ingest again |
| Every answer is *"could not find…"* | The index is empty or has another name: run `npm run ingest`, then check the index in the portal |
| `Invalid configuration: AZURE_OPENAI_ENDPOINT` at startup | The endpoint must be a full `https://...` URL |
| Answers mention the wrong product | Pick the product in the filter next to the question box, or name the product in the question |

### 5.8 Clean up

Delete the `rg-lifesure-ai` resource group in the portal. That removes the Foundry resource, its model deployments and the
Search service. Then clear the `AZURE_*` values in `.env`.

---

## 6. Documentation

The `docs/` folder is the **source of truth**. If code and docs disagree, fix one of them.

| Document | What it defines |
|---|---|
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | System overview, diagrams, key flows, cross-cutting concerns |
| [docs/SERVICES.md](docs/SERVICES.md) | Each microservice: responsibility, port, database, env vars, rules |
| [docs/DATA_MODEL.md](docs/DATA_MODEL.md) | Tables/collections, fields, enums, status lifecycles |
| [docs/API_SPEC.md](docs/API_SPEC.md) | REST endpoints, request/response conventions, error format |
| [docs/EVENTS.md](docs/EVENTS.md) | Async events, envelope, payloads, producers/consumers |
| [docs/BUSINESS_RULES.md](docs/BUSINESS_RULES.md) | Premium formulas, underwriting, claims, renewal & cancellation rules |
| [docs/FRONTEND.md](docs/FRONTEND.md) | React app structure, routes, pages per role, auth handling |
| [docs/CODING_STANDARDS.md](docs/CODING_STANDARDS.md) | Repo layout, conventions, error handling, testing, git, Docker |
| [docs/LOCAL_SETUP.md](docs/LOCAL_SETUP.md) | Local reference: containers, URLs, seed data, troubleshooting |
| [docs/DEPLOYMENT_AZURE.md](docs/DEPLOYMENT_AZURE.md) | Azure VM architecture, sizing, operations, security checklist |
| [docs/DECISIONS.md](docs/DECISIONS.md) | Architecture Decision Records |
| [docs/ROADMAP.md](docs/ROADMAP.md) | Build phases with task checklists |
| [docs/GLOSSARY.md](docs/GLOSSARY.md) | Insurance and technical terms |
