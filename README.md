# TNG VoiceTrust — Trust Link & Loan Module

Mobile-first prototype for **graph-trust based micro-lending**. Converts the
static prototype in `template/trust-flows-v5.html` into a working full-stack
demo that runs locally and is deployable on AWS EC2 with RDS PostgreSQL +
Neptune.

```
┌────────────┐   HTTPS   ┌──────────────────┐   pg     ┌────────────────┐
│  React /   │──────────▶│  Express API     │─────────▶│  Amazon RDS    │
│  Vite UI   │           │  (EC2)           │          │  (PostgreSQL)  │
│  (mobile)  │◀──────────│                  │          └────────────────┘
└────────────┘           │                  │   gremlin┌────────────────┐
                         │                  │─────────▶│ Amazon Neptune │
                         └──────────────────┘          │ (TRUSTS edges) │
                                                       └────────────────┘
```

## Folder structure

```
/template                  # static HTML prototype (do not modify)
/backend                   # Node + Express API
  src/
    config/                # env-driven config
    db/                    # pg client + in-memory fallback + schema.sql
    models/                # users / trust_requests / loans / repayments
    services/              # trustService, loanService, trustScoreService, graphService
    controllers/           # express handlers
    routes/                # /trust, /loan, /users
    middleware/            # error handler
    scripts/seedRuntime.js # idempotent mock data seeder
  scripts/
    initDb.js              # apply schema.sql to RDS
    seed.js                # one-shot seed entrypoint
  src/server.js            # entrypoint
/frontend                  # React + Vite + Tailwind + Zustand + D3
  src/
    pages/                 # Home, TrustNetwork, Connections, ApplyLoan, LoanRequests, LoanTracking, ManageGuarantee
    components/            # PhoneShell, BottomNav, SubHeader, Modal, Toast, TrustGraph, Avatar
    services/api.js        # fetch wrapper
    store/useAppStore.js   # Zustand global store
    lib/format.js          # helpers (RM formatter, score tiers)
    styles/index.css       # design tokens carried over from prototype
```

---

## Quick start (local — no AWS required)

The backend ships with an **in-memory store** + an **in-memory graph adapter**
so you can demo immediately.

```bash
# 1. Backend
cd backend
cp .env.example .env          # USE_PG=false, USE_NEPTUNE=false by default
npm install
npm run dev                   # http://localhost:4000

# 2. Frontend (new terminal)
cd frontend
cp .env.example .env          # VITE_API_BASE=http://localhost:4000
npm install
npm run dev                   # http://localhost:5173
```

Open `http://localhost:5173` and switch between **Guarantor View** (Aiman) and
**Borrower View** (Siti) using the toggle in the top-right.

---

## Mock authentication

No Cognito. Three seeded mock profiles in `users` table:

| user_id        | name        | role in demo               |
| -------------- | ----------- | -------------------------- |
| `borrower_01`  | Siti Lim    | Borrower                   |
| `guarantor_01` | Aiman Tan   | Anchor / Guarantor         |
| `guarantor_02` | Farid Ahmad | Top-of-network guarantor   |

`POST /users/login {user_id}` returns a stub token + user record.

---

## REST API

| Method | Path                            | Description |
| ------ | ------------------------------- | ----------- |
| GET    | `/health`                       | Liveness probe |
| GET    | `/users`                        | List all users |
| GET    | `/users/:id`                    | User + tier + borrowing power |
| POST   | `/users/:id/recalc`             | Force score recalculation |
| POST   | `/users/login`                  | Mock login |
| POST   | `/trust/request`                | Create trust link request |
| POST   | `/trust/accept`                 | Accept a trust request |
| POST   | `/trust/reject`                 | Reject a trust request |
| GET    | `/trust/requests?user_id&status`| List trust requests |
| GET    | `/trust/network/:userId`        | Direct + extended (2-hop) network |
| GET    | `/trust/strength/:userId`       | Aggregate trust strength |
| POST   | `/loan/apply`                   | Borrower applies (trust-decisioning) |
| POST   | `/loan/approve`                 | Guarantor approves |
| POST   | `/loan/reject`                  | Guarantor / system rejects |
| POST   | `/loan/repay`                   | Mock repayment instalment |
| POST   | `/loan/default`                 | Mark loan defaulted |
| GET    | `/loan/status/:loanId`          | Full loan status incl. repayments |
| GET    | `/loan?user_id&status`          | List loans for a user |

### Sample requests

```bash
# Apply loan
curl -X POST http://localhost:4000/loan/apply \
  -H "Content-Type: application/json" \
  -d '{"borrower_id":"borrower_01","guarantor_id":"guarantor_01","amount":1500,"term_months":6,"purpose":"Phone repair"}'

# Approve
curl -X POST http://localhost:4000/loan/approve \
  -H "Content-Type: application/json" \
  -d '{"loan_id":"<uuid>","guarantor_id":"guarantor_01"}'

# Repay
curl -X POST http://localhost:4000/loan/repay \
  -H "Content-Type: application/json" \
  -d '{"loan_id":"<uuid>","amount":260}'
```

---

## Trust scoring

Rule-based, no Bedrock. See `backend/src/services/trustScoreService.js`.

```
score = clamp(0, 850,
  500
  + 8   * successful repayments
  + 25  * fully repaid loans
  + 25  * outgoing accepted trust links
  + 40  * total accepted trust links
  - 150 * defaults
  - 10  * rejected applications
)
```

Borrowing power tier is derived from score:
`≥800 → RM 12.5K, ≥700 → 8K, ≥600 → 4K, ≥500 → 2K, else 500`.

The score is recomputed automatically after every `accept`, `repay`, `default`
or `reject`.

---

## Database

### PostgreSQL (Amazon RDS)

Schema lives in `backend/src/db/schema.sql`. Tables:

* `users(id, name, phone, email, avatar_initials, avatar_color, trust_score, created_at)`
* `trust_requests(id, sender_id, receiver_id, relationship, status, created_at, responded_at)`
* `loans(id, borrower_id, guarantor_id, amount, term_months, interest_rate, monthly_payment, purpose, status, created_at, approved_at, closed_at)`
* `repayments(id, loan_id, amount, status, paid_at)`

Apply: `npm run db:init` (requires `USE_PG=true` and RDS env vars).

### Amazon Neptune (Gremlin)

Vertex label: `User(userId, name)`
Edge labels:

| Label        | From → To              | Notes                          |
| ------------ | ---------------------- | ------------------------------ |
| `TRUSTS`     | User → User            | Bidirectional, has `strength`  |
| `GUARANTEES` | User(guar) → User(borr)| Created on loan approve        |
| `REPAID`     | User → Loan            | On full loan repayment         |
| `DEFAULTED`  | User → Loan            | On default                     |

`backend/src/services/graphService.js` writes to either Neptune (Gremlin) or
an in-memory adapter depending on `USE_NEPTUNE`.

---

## Environment variables

`backend/.env`:

```
PORT=4000
NODE_ENV=development
CORS_ORIGIN=http://localhost:5173

USE_PG=false                    # set true to use RDS
PGHOST=...rds.amazonaws.com
PGPORT=5432
PGDATABASE=trustlink
PGUSER=trustlink_admin
PGPASSWORD=...
PGSSL=true

USE_NEPTUNE=false               # set true to use Amazon Neptune
NEPTUNE_ENDPOINT=wss://...neptune.amazonaws.com:8182/gremlin
```

`frontend/.env`:

```
VITE_API_BASE=http://localhost:4000
```

---

## AWS EC2 deployment guide

### 1. Provision infrastructure

| Component | Recommended |
| --------- | ----------- |
| EC2       | `t3.small` Amazon Linux 2023, Node.js 20, 1× public IP |
| RDS       | `db.t3.micro` PostgreSQL 16, public subnet (or VPC peer to EC2) |
| Neptune   | `db.t3.medium` cluster, **same VPC** as EC2 |
| Security  | EC2 SG → port 22 (your IP), 80/443 (world). RDS SG → 5432 from EC2 SG. Neptune SG → 8182 from EC2 SG. |

### 2. Bootstrap EC2

```bash
# from your laptop
ssh ec2-user@<ec2-public-ip>

# on EC2
sudo dnf install -y git nginx
curl -fsSL https://rpm.nodesource.com/setup_20.x | sudo bash -
sudo dnf install -y nodejs
sudo npm i -g pm2
git clone https://github.com/<your-org>/tng-trustlink.git
cd tng-trustlink
```

### 3. Configure & run backend

```bash
cd backend
cp .env.example .env
# edit .env: USE_PG=true, RDS creds, USE_NEPTUNE=true, NEPTUNE_ENDPOINT
npm ci --omit=dev
npm run db:init           # apply schema.sql to RDS
npm run db:seed           # seed mock users + edges
pm2 start src/server.js --name tng-api
pm2 startup && pm2 save
```

### 4. Build & serve frontend

```bash
cd ../frontend
echo "VITE_API_BASE=http://<ec2-public-ip>:4000" > .env
npm ci
npm run build
sudo cp -r dist/* /usr/share/nginx/html/
sudo systemctl enable --now nginx
```

### 5. (Optional) Reverse proxy via Nginx

`/etc/nginx/conf.d/tng.conf`:

```nginx
server {
  listen 80 default_server;
  root /usr/share/nginx/html;
  index index.html;

  location / { try_files $uri /index.html; }
  location /api/ {
    proxy_pass http://127.0.0.1:4000/;
    proxy_set_header Host $host;
  }
}
```

Then set `VITE_API_BASE=/api` in `frontend/.env` and rebuild.

### 6. Verify

```bash
curl http://<ec2-public-ip>/api/health
# {"ok":true,"pg":true,"neptune":true,...}
```

---

## Demo script (hackathon flow)

1. **Borrower view** → Home shows trust score & power.
2. **Network** tab → see Aiman + Farid as guarantors; tap Add Trust → invite
   `Lim Mei Ling` → consent modal → graph re-renders with new node.
3. **Apply Loan** → drag slider to RM 1,500, pick Aiman as guarantor → Submit.
4. Switch to **Guarantor view** → Loan Requests shows the new pending loan →
   Approve → trust score recalculates.
5. Switch back to **Borrower view** → Loans tab → Pay now × 6 → loan moves to
   *Repaid* → trust score climbs.
6. Open **Network** again — D3 graph reflects the strengthened links and the
   Trust Link Score ring re-animates.

---

## Tech stack summary

| Layer    | Tech                                                    |
| -------- | ------------------------------------------------------- |
| Frontend | React 18, Vite 5, TailwindCSS 3, React Router 6, Zustand 4, D3 7 |
| Backend  | Node 20, Express 4, pg, gremlin                         |
| Storage  | Amazon RDS (PostgreSQL 16), Amazon Neptune (Gremlin)    |
| Hosting  | Amazon EC2 (Amazon Linux 2023), PM2, Nginx              |

Local development requires neither RDS nor Neptune — both have transparent
in-memory fallbacks behind `USE_PG` / `USE_NEPTUNE` flags.
