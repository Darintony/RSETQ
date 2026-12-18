# RSETQ — Intelligent Campus Printing and Queue Optimization System

**Tagline:** *Print smarter. Skip the queue.*

RSETQ is a full-stack, privacy-conscious campus printing and queue optimization ecosystem built for students, faculty, and printing shops at **Rajagiri School of Engineering & Technology (RSET)**. It unifies online orders, walk-in customers, and collaborative class batch printing into a fairness-aware, multi-printer scheduling platform.

---

## Key Features

- **Unified Printing Queue**: Combines online student orders, staff-assisted walk-ins, self-service QR walk-ins, and segmented class batches in one fairness-aware queue using anonymous order tokens.
- **Intelligent Scheduling (`Aging-Based SJF`)**: Balances short-job responsiveness with anti-starvation aging safeguards and multi-printer capability-aware load balancing.
- **Dynamic ETA Engine**: Real-time workload-based completion estimates and uncertainty ranges pushed via WebSockets.
- **Smart Multi-Shop Recommendations**: Normalized weighted scoring across wait time, cost, and distance (`Fastest`, `Cheapest`, `Nearest`, `Balanced`), excluding shops that cannot meet print specifications.
- **Collaborative Class Batch Printing**: Single shared PDF upload with private joining codes, shop-approved bulk discounts, segmented queue execution, and individual collection QR codes.
- **Walk-In Customer Integration**: Staff-assisted walk-in tokens + shop-specific QR self-service guest portal with expiring tracking links.
- **Document Privacy & Security**: AES-256-GCM encryption at rest in private storage, PyMuPDF validation, browser PDF.js preview, staff-assisted Confidential Print Mode (PIN/QR release), single-use QR collection with replay protection, and automatic post-print file deletion.
- **Interactive Scheduler Comparison Lab (`/demo/scheduler`)**: Live side-by-side simulation comparing `FCFS`, `SJF`, and `Aging-SJF` with Gantt timelines and utilization metrics.
- **Shop Operational Analytics**: Real-data revenue (confirmed vs estimated), order source mix, peak hours, printer utilization, and CSV export.

---

## Technology Stack

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4, React Router, Lucide Icons, PDF.js (`pdfjs-dist`), Recharts, `html5-qrcode`.
- **Backend**: Python 3.13, FastAPI, Pydantic v2, SQLAlchemy 2.0, Alembic, PyMuPDF (`fitz`), Cryptography (`AESGCM`), PyJWT, bcrypt, `qrcode`.
- **Database**: SQLite (zero-config local dev with WAL & FK pragmas) / PostgreSQL (`psycopg` v3, schema in `database/schema.sql`).
- **Real-Time**: Native FastAPI WebSockets + polling resilience.

---

## Project Structure

```text
RSETQ/
├── frontend/               # React + TypeScript + Tailwind SPA
├── backend/                # FastAPI modular monolith + scheduling + AES-256 storage
│   ├── app/
│   │   ├── core/           # Config, DB, JWT/RBAC/rate-limiter, audit logs
│   │   ├── models/         # SQLAlchemy ORM entities
│   │   ├── routes/         # REST endpoints
│   │   ├── scheduling/     # Aging-SJF engine, failure recovery & simulator
│   │   ├── services/       # PyMuPDF, AES-256-GCM storage, pricing, QR, printer adapter
│   │   └── ws/             # WebSocket channel manager
│   ├── alembic/            # Alembic migration setup
│   └── tests/              # End-to-end pytest suite
├── database/               # PostgreSQL reference DDL (schema.sql)
├── docs/                   # Architecture diagrams, evaluation, demo script, deployment
├── scripts/                # Demo seed/reset & scheduler benchmark scripts
├── docker-compose.yml
├── render.yaml
└── .env.example
```

---

## Local Setup & Installation

### 1. Backend Setup
```bash
cd RSETQ/backend
python -m venv .venv
# Windows: .venv\Scripts\activate  |  Linux/macOS: source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```
On startup, FastAPI initializes the database schema and idempotently seeds demonstration data.

### 2. Frontend Setup
```bash
cd RSETQ/frontend
npm install
npm run dev
```
Open `http://localhost:5173`. Vite proxies `/api/*` and WebSockets to `http://localhost:8000`.

### 3. Environment Configuration
Copy `.env.example` to `.env` for custom database (`DATABASE_URL`), JWT secret (`SECRET_KEY`), AES-256 key (`DOCUMENT_ENCRYPTION_KEY_B64`), and college email domains (`ALLOWED_COLLEGE_EMAIL_DOMAINS`).

---

## Demonstration Accounts

All demo accounts share password: `DemoPass@2026` (one-click buttons are also provided on `/login`):

| Role | Email | Notes |
| --- | --- | --- |
| Student | `arjun.cs26@rset.ac.in` | Active, ready-for-pickup, and batch orders |
| Student 2 | `meera.ec26@rset.ac.in` | Secondary student for privacy/batch tests |
| Faculty / CR | `priya.faculty@rset.ac.in` | Coordinator for demo batch `CSE-S6-CD` |
| Shop Owner | `owner@campusprint.demo` | Manages all 3 fictional campus demo shops |
| Shop Staff | `staff@campusprint.demo` | Queue, walk-in, printer, and QR scanner ops |
| Platform Admin | `admin@rsetq.demo` | Governance, policies, audit logs, demo reset |

---

## Testing & Verification

### Backend Integration Tests
```bash
cd RSETQ/backend
.venv\Scripts\pytest.exe -v tests/test_rsetq_e2e.py
```
Covers RBAC enforcement, PyMuPDF validation, AES-256-GCM encryption, cost calculation, duplicate order detection, walk-in guest portal, batch creation/closure, printer failure recovery, QR single-use + replay blocking, and post-print document deletion.

### Frontend Production Build
```bash
cd RSETQ/frontend
npm run build
```

### Scheduler Benchmark
```bash
python scripts/evaluate_scheduler.py
```

---

## Documentation

- [Architecture & Mermaid Diagrams](docs/ARCHITECTURE.md)
- [Scheduling Algorithm & Evaluation Report](docs/SCHEDULING_EVALUATION.md)
- [Live Demonstration Script (5–7 min)](docs/DEMO_SCRIPT.md)
- [GitHub & Cloud Deployment Guide](docs/DEPLOYMENT.md)
- [PostgreSQL Schema](database/schema.sql)

## Known Limitations & Future Scope

- Printer integration uses a clearly labeled `SimulatedPrinterAdapter` for the prototype; a `CUPSPrinterAdapter` interface is provided for future physical print-server deployment.
- Payments default to `Pay at Counter` with staff-confirmed digital receipts; real UPI webhook integration is scoped for post-prototype production rollout.
- Hosted URL and remote GitHub push require deployment credentials (see [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)).
