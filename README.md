# AssetFlow — Enterprise Asset & Resource Management System

[![CI](https://github.com/Samarth2commit/AssetsFlow/actions/workflows/ci.yml/badge.svg)](https://github.com/Samarth2commit/AssetsFlow/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-18%2B-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-14%2B-4169E1?logo=postgresql&logoColor=white)](https://www.postgresql.org/)

**AssetFlow** is a full-stack **Enterprise Asset & Resource Management System** that tracks physical company assets (laptops, monitors, equipment, furniture) and shared resources (meeting rooms, shared gear) across their entire lifecycle—from purchase and QR tagging to employee allocation, transfers, maintenance, periodic audits, and retirement.

---

## Table of Contents

- [What AssetFlow Does](#what-assetflow-does)
- [Roles & Permissions (RBAC)](#roles--permissions-rbac)
- [Architecture Overview](#architecture-overview)
- [Tech Stack](#tech-stack)
- [Getting Started (Step-by-Step)](#getting-started-step-by-step)
- [Scanning on a Real Phone](#scanning-on-a-real-phone)
- [Demo Login Accounts](#demo-login-accounts)
- [Project Structure](#project-structure)
- [Testing & Production Build](#testing--production-build)
- [API Documentation](#api-documentation)
- [License](#license)

---

## What AssetFlow Does

- **Organization Setup:** Manage hierarchical departments (with loop prevention), employee directory, role promotions, and asset categories with warranty and depreciation rules.
- **Asset Registry & QR Tagging:** Register assets with auto-generated sequential tags (`AF-0001`, `AF-0002`, ...) backed by PostgreSQL sequences, downloadable PNG QR codes, document/photo uploads, one-click asset duplication, and enforced lifecycle transitions (`AVAILABLE` → `ALLOCATED` → `UNDER_MAINTENANCE` → `RETIRED` / `DISPOSED`).
- **Allocations, Transfers & Returns:** Assign assets to employees, submit and approve peer/department transfer requests, inspect returns with photo proof, and view an immutable allocation timeline.
- **Shared Resource Booking:** Book rooms, shared equipment and bookable assets on a week or month calendar. Drag to create or move a booking, or use the form. Clashes are refused on the server and the next free time is suggested.
- **Maintenance Board:** Track repair tickets through every stage (`PENDING` → `APPROVED` → `TECHNICIAN_ASSIGNED` → `IN_PROGRESS` → `RESOLVED`) with priority levels and resolution notes.
- **QR Scanning:** Scan a label with a phone or laptop camera, or type its tag, to open the asset with the actions you may take. Audit mode checks assets one after another, shows progress and warns about anything outside the audit. See [Scanning on a Real Phone](#scanning-on-a-real-phone).
- **Planned Service:** Set a service for one asset or a whole category, with an interval, priority and instructions. A daily job makes a ticket for each asset when it is due, never twice for the same date.
- **Asset Health Score:** A 0 to 100 score from fixed rules, with a suggestion (Healthy, Watch, Plan replacement or Replace) and the reason for every point taken off. Missing facts are listed, not guessed.
- **Onboarding and Offboarding:** Kits describe the equipment for a role. Joining suggests free assets and allocates them together. Leaving tracks every asset, booking and open request until it is settled.
- **Physical Audits & Real-Time Alerts:** Run scheduled physical audit cycles (`VERIFIED`, `MISSING`, `DAMAGED`) with discrepancy reports, live **Socket.IO** push notifications, a full system activity trail (with old/new JSON diffs), and automated **cron jobs** for overdue return alerts and upcoming booking reminders.

- **A Home Page for Every Role:** Employees see what they hold and what needs their attention; department heads, asset managers and admins see their approvals, overdue items and repairs.
- **Notifications:** A live bell and a full page with filters, read and unread, and links to the matching record.
- **Reports:** Utilization, most-used and idle assets, repairs, allocations, booking times and assets due for service or retirement. Filter by date, department and category, open the records behind any figure, and export to CSV, Excel or a printed page.
- **Assistant (demo):** Ask common questions in plain words, such as "Which laptops in IT have been idle for 60 days?" or "What is overdue this week?". Answers come from the live records you may already see and link to them. It uses fixed rules written in this repository: no AI model, no API key and no cost. It only reads, says so when it does not understand, and names any part of a question it did not use. Free-form conversation with an AI model and repair triage from photos are future scope and are marked that way on the page.
- **Accounts:** Password reset with a single-use link that expires after 30 minutes and signs out every other session. AssetFlow does not send email yet, so in development the link is printed in the API terminal. In production, connect an email service before relying on it.
- **Light and Dark Mode:** Follows the system setting or your own choice, and works on phones from 375px wide.

---

## Roles & Permissions (RBAC)

Authentication uses short-lived **JWT access tokens** paired with **HTTP-only refresh token cookies** and automatic Axios token-refresh queuing.

| Role | Key Capabilities |
|---|---|
| **Admin** | Full access: organization setup, departments, categories, user roles, all assets, audits, and system-wide activity logs |
| **Asset Manager** | Register/edit/duplicate assets, manage allocations, approve returns/transfers, manage resources, maintenance, and audits, plan service, and onboard or offboard people |
| **Department Head** | View and allocate assets scoped to their own department, approve department transfer requests, and see reports for that department |
| **Employee** | View assigned assets, request transfers/returns, book shared resources, and raise maintenance tickets |

---

## Architecture Overview

```mermaid
flowchart LR
    Browser["React 19 + Vite Client\n(localhost:5173)"]
    API["Express REST API\n(localhost:5000)"]
    Socket["Socket.IO Server\n(Live Notifications)"]
    Cron["node-cron Scheduler\n(Overdue & Reminders)"]
    Prisma["Prisma ORM"]
    DB[("PostgreSQL Database")]

    Browser <-->|"HTTP / JWT + Refresh Cookie"| API
    Browser <-->|"WebSocket Events"| Socket
    API --> Prisma
    Cron --> Prisma
    API --> Socket
    Prisma <--> DB
```

---

## Tech Stack

| Layer | Technologies |
|---|---|
| **Frontend** | React 19, Vite 6, Tailwind CSS, React Router 7, TanStack React Query, React Hook Form, Zod, Axios, Socket.IO Client, Lucide Icons, jsQR (reads QR codes where the browser cannot) |
| **Backend** | Node.js (ESM), Express, Prisma ORM, PostgreSQL, Socket.IO, JWT, bcryptjs, Helmet, express-rate-limit, Multer, QRCode, node-cron, Zod |
| **DevOps & Quality** | Docker Compose (PostgreSQL 16), GitHub Actions CI, Node Built-in Test Runner (`node:test`) |

---

## Getting Started (Step-by-Step)

### Prerequisites
- **Node.js** v18 or higher (v20 recommended)
- **PostgreSQL** 14+ installed locally *(or **Docker Desktop** to use the included `docker-compose.yml`)*

---

### 1. Clone the Repository
```bash
git clone https://github.com/Samarth2commit/AssetsFlow.git
cd AssetsFlow
```

### 2. Set Up PostgreSQL

Choose **either** Option A (local PostgreSQL) or Option B (Docker):

#### Option A — Local PostgreSQL (Recommended on Windows without virtualization)
Create an empty database named `assetflow`:
```bash
psql -U postgres -c "CREATE DATABASE assetflow;"
```

#### Option B — Docker Compose
Start a ready-to-use PostgreSQL 16 container:
```bash
docker compose up -d
```

### 3. Configure Environment Variables

Copy the example files:
```bash
cp server/.env.example server/.env
cp client/.env.example client/.env
```

Update `server/.env` with your PostgreSQL connection string:
```ini
PORT=5000
NODE_ENV=development

# Option A (Local PostgreSQL):
DATABASE_URL="postgresql://postgres:YOUR_PASSWORD@localhost:5432/assetflow?schema=public"

# Option B (Docker Compose):
# DATABASE_URL="postgresql://assetflow:assetflow_password@localhost:5432/assetflow?schema=public"

JWT_ACCESS_SECRET="replace-with-a-strong-random-access-secret"
JWT_REFRESH_SECRET="replace-with-a-strong-random-refresh-secret"
JWT_ACCESS_EXPIRY="15m"
JWT_REFRESH_EXPIRY="7d"
CORS_ORIGIN="http://localhost:5173"
```

And `client/.env`:
```ini
VITE_API_URL=http://localhost:5000
```

### 4. Install Dependencies, Migrate & Seed the Database

```bash
# Backend setup
cd server
npm install
npx prisma generate
npx prisma migrate deploy
npm run db:seed

# Frontend setup
cd ../client
npm install
```

### 5. Run the Application

Open **two terminals**:

```bash
# Terminal 1 — Start Backend API (http://localhost:5000)
cd server
npm run dev
```

```bash
# Terminal 2 — Start Frontend App (http://localhost:5173)
cd client
npm run dev
```

Open **http://localhost:5173** in your browser. You can also verify the backend health endpoint at **http://localhost:5000/health**.

---

## Scanning on a Real Phone

Browsers only allow the camera on `localhost` or a secure (https) address. Typing a tag always works. To try the camera on a phone, start the API as usual and pick one:

**Any phone on the same Wi-Fi**

```bash
cd client
npm run dev:phone
```

Open the `Network` address it prints, for example `https://192.168.1.20:5173`. The certificate is made on your computer, so the phone shows a warning once: choose to continue. If the page does not open, allow Node.js through your computer's firewall for private networks.

**Android with a USB cable**

1. Turn on USB debugging on the phone and connect it.
2. Run `npm run dev`, then open `chrome://inspect` in Chrome on the computer and choose **Port forwarding**. Add `5173` to `localhost:5173`, and `5000` to `localhost:5000`.
3. Open `http://localhost:5173` in Chrome on the phone.

Print a label from an asset's page, or show its QR code on another screen. A deployed AssetFlow needs https for scanning.

### How the Health Score Works

Every asset starts at 100. The rules are in one function, `server/src/services/assetHealth.js`.

| Fact | Points taken off |
|---|---|
| Age against the expected life of its category | None for the first half, rising to 30 at the end of its life and 40 at most |
| Condition | Fair 10, Poor 25, Damaged 35 |
| Repairs reported in 12 months | 6 each, 24 at most |
| Critical repairs in 6 months | 10 more each, 20 at most |
| Warranty has ended | 5 |

75 and above is Healthy, 50 to 74 Watch, 30 to 49 Plan replacement, and below 30 Replace. Planned services and declined reports do not count. Repair cost is shown next to the score but does not change it.

---

## Demo Login Accounts

Running `npm run db:seed` creates sample departments, categories, 3 sample assets (`AF-0001` to `AF-0003`), and 4 ready-to-use accounts—one for every role:

| Role | Email | Password |
|---|---|---|
| **Admin** | `admin@assetflow.com` | `Admin1234#` |
| **Asset Manager** | `assetmanager@assetflow.com` | `Employee1234#` |
| **Department Head (IT)** | `manager@assetflow.com` | `Employee1234#` |
| **Employee** | `employee@assetflow.com` | `Employee1234#` |

### A Year of Demo Data (Optional)

To see the reports with something in them, add about 150 assets, 40 people, 6 departments and 12 months of allocations, bookings, repairs and audits, with planned services, two kits and one person leaving:

```bash
cd server
npm run db:seed        # first, if you have not run it yet
npm run db:seed:demo
```

It never runs by itself and refuses to run when `NODE_ENV` is `production`. Running it again moves the dates up to today and replaces everything recorded against the demo assets, rooms and audits. Your own assets, people and rooms are left alone. Demo people sign in with `Employee1234#`, for example `ananya.iyer@example.com`.

---

## Project Structure

```text
AssetFlow/
├── client/                     # React 19 + Vite + Tailwind frontend
│   ├── src/
│   │   ├── components/         # Shared UI (ui/), app shell, home pages, booking, organization
│   │   ├── contexts/           # AuthContext & ToastContext
│   │   ├── layouts/            # DashboardLayout
│   │   ├── pages/              # One file per screen
│   │   ├── routes/             # Role-guarded AppRoutes, PrivateRoute, PublicRoute
│   │   └── services/           # Axios client with automatic refresh-token retry queue
│   ├── .env.example
│   └── package.json
├── server/                     # Express + Prisma backend API
│   ├── prisma/
│   │   ├── schema.prisma       # 15+ relational models & enums
│   │   └── migrations/         # Versioned PostgreSQL migrations
│   ├── src/
│   │   ├── config/             # Prisma DB & Socket.IO server setup
│   │   ├── controllers/        # Thin HTTP route handlers
│   │   ├── middlewares/        # JWT auth, RBAC, request context, centralized error handler
│   │   ├── prisma/seed.js      # Idempotent database seeder
│   │   ├── routes/             # 12 modular API routers
│   │   ├── services/           # Business logic & transactional operations
│   │   ├── utils/              # ApiError, ApiResponse, asyncHandler, auditLogger, cron scheduler
│   │   └── validators/         # Zod request validation schemas
│   ├── tests/                  # Backend unit and integration tests
│   ├── .env.example
│   └── package.json
├── docs/
│   └── API.md                  # Complete REST API reference
├── docker-compose.yml          # Optional local PostgreSQL 16 container
└── .github/workflows/ci.yml    # GitHub Actions CI (Prisma validate, tests, production build)
```

---

## Testing & Production Build

```bash
# Run backend unit and integration tests (needs the test database below)
cd server
npm test

# Run only the unit tests (no database needed)
npm run test:unit

# Validate Prisma schema
npx prisma validate

# Build frontend production bundle
cd ../client
npm run build
```

The integration tests need their own empty PostgreSQL database. Create it once and set `TEST_DATABASE_URL` in `server/.env` (see `server/.env.example`):

```bash
psql -U postgres -c "CREATE DATABASE assetflow_test;"
```

**This database is wiped on every run.** The tests refuse to start unless its name ends in `_test`.

---

## API Documentation

All 20 backend API modules (`/api/auth`, `/api/departments`, `/api/categories`, `/api/employees`, `/api/assets`, `/api/allocations`, `/api/resources`, `/api/bookings`, `/api/maintenance`, `/api/audit-cycles`, `/api/activity`, `/api/notifications`, `/api/lookups`, `/api/home`, `/api/reports`, `/api/schedules`, `/api/kits`, `/api/onboarding`, `/api/offboarding`, `/api/assistant`, plus `/health`) are documented with request/response formats and role requirements in **[docs/API.md](docs/API.md)**.

---

## License

This project is licensed under the [MIT License](LICENSE).

Originally created by [Divyansh Srivastava](https://github.com/divv28/AssetFlow) and contributors.
