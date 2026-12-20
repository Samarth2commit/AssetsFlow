# AssetFlow — Enterprise Asset & Resource Management System

[![CI](https://github.com/divv28/AssetFlow/actions/workflows/ci.yml/badge.svg)](https://github.com/divv28/AssetFlow/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

**AssetFlow** is a full-stack Enterprise Asset & Resource Management System built with **React 19**, **Express**, **Prisma ORM**, **PostgreSQL**, and **Socket.IO**. It manages the complete lifecycle of physical assets and shared organizational resources—from registration and QR tagging to allocations, transfers, returns, resource bookings, maintenance workflows, periodic physical audits, and real-time notifications.

---

## Key Features

- **Role-Based Access Control (RBAC) & Auth**
  - JWT access tokens with HTTP-only refresh token cookies, automatic Axios token refresh queuing, and rate-limited auth endpoints.
  - 4 roles: `ADMIN`, `ASSET_MANAGER`, `DEPARTMENT_HEAD`, and `EMPLOYEE` with service-layer scoping.
- **Organization & Master Data Setup**
  - Hierarchical department tree (with cycle detection), asset categories (warranty & depreciation rules), and employee directory with role promotion safeguards.
- **Asset Registry & Lifecycle Management**
  - Atomic sequential asset tagging (`AF-0001`, `AF-0002`, ...) via PostgreSQL sequences, downloadable PNG QR codes, document/photo uploads (`multer`), asset duplication, and state-transition validation (`AVAILABLE`, `ALLOCATED`, `RESERVED`, `UNDER_MAINTENANCE`, `LOST`, `RETIRED`, `DISPOSED`).
- **Allocations, Transfers & Returns**
  - Direct asset allocation, peer/department transfer approval workflows, return inspections with photo evidence, and immutable allocation event timelines.
- **Shared Resource Booking**
  - Bookable rooms/equipment with conflict validation, rescheduling, cancellation, and automated reminder notifications.
- **Maintenance Management Board**
  - End-to-end ticket workflow (`PENDING` → `APPROVED` → `TECHNICIAN_ASSIGNED` → `IN_PROGRESS` → `RESOLVED`) with priority levels and resolution notes.
- **Physical Audit Cycles & Compliance**
  - Draft/active/closed audit cycles, auditor assignment, per-asset verification (`VERIFIED`, `MISSING`, `DAMAGED`), and discrepancy reporting.
- **Real-Time Notifications, Activity Trail & Scheduled Jobs**
  - Live Socket.IO push notifications, system-wide activity logs with old/new JSON diffs, and `node-cron` jobs for daily overdue allocation flagging and 5-minute booking reminders.

---

## Tech Stack

| Layer | Technologies |
|---|---|
| **Frontend** | React 19, Vite 6, Tailwind CSS, React Router 7, TanStack React Query, React Hook Form, Zod, Axios, Socket.IO Client, Lucide Icons |
| **Backend** | Node.js (ESM), Express, Prisma ORM, PostgreSQL, Socket.IO, JWT, bcryptjs, Helmet, express-rate-limit, Multer, QRCode, node-cron, Zod |
| **DevOps & Quality** | Docker Compose (PostgreSQL 16), GitHub Actions CI, Node Built-in Test Runner (`node:test`) |

---

## Project Structure

```text
AssetFlow/
├── client/                     # React 19 + Vite + Tailwind frontend
│   ├── src/
│   │   ├── components/         # Reusable UI primitives (DataTable, Drawer, Modal, StatusBadge)
│   │   ├── contexts/           # AuthContext & ToastContext
│   │   ├── layouts/            # DashboardLayout with live Socket.IO notifications
│   │   ├── pages/              # 14 feature pages (Assets, Allocations, Bookings, Maintenance, Audits, etc.)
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
│   │   ├── controllers/        # HTTP route handlers
│   │   ├── middlewares/        # JWT auth, RBAC, request context, centralized error handler
│   │   ├── prisma/seed.js      # Idempotent database seeder
│   │   ├── routes/             # 12 modular API routers
│   │   ├── services/           # Business logic & transactional operations
│   │   ├── utils/              # ApiError, ApiResponse, asyncHandler, auditLogger, cron scheduler
│   │   └── validators/         # Zod request schemas
│   ├── tests/                  # Automated backend unit tests
│   ├── .env.example
│   └── package.json
├── docs/
│   └── API.md                  # Complete REST API reference
├── docker-compose.yml          # Local PostgreSQL 16 service
└── .github/workflows/ci.yml    # Automated build, schema validation & test pipeline
```

---

## Quick Start

### Prerequisites
- **Node.js** v18+ (v20 recommended)
- **PostgreSQL** 14+ (or Docker Desktop to run the included `docker-compose.yml`)

### 1. Clone & Start PostgreSQL
```bash
git clone https://github.com/divv28/AssetFlow.git
cd AssetFlow

# Optional: start a local PostgreSQL 16 database via Docker
docker compose up -d
```

### 2. Configure Environment Variables
```bash
cp server/.env.example server/.env
cp client/.env.example client/.env
```
Update `server/.env` if your PostgreSQL credentials or JWT secrets differ from the defaults.

### 3. Install Dependencies & Setup Database
```bash
# Backend
cd server
npm install
npx prisma migrate deploy
npx prisma generate
npm run db:seed

# Frontend
cd ../client
npm install
```

### 4. Run the Application
Open two terminals:
```bash
# Terminal 1 — Backend API (http://localhost:5000)
cd server
npm run dev

# Terminal 2 — Frontend App (http://localhost:5173)
cd client
npm run dev
```

---

## Default Seeded Demo Accounts

After running `npm run db:seed`, you can sign in with any of the 4 RBAC roles:

| Role | Email | Password |
|---|---|---|
| **Admin** | `admin@assetflow.com` | `Admin1234#` |
| **Asset Manager** | `assetmanager@assetflow.com` | `Employee1234#` |
| **Department Head (IT)** | `manager@assetflow.com` | `Employee1234#` |
| **Employee** | `employee@assetflow.com` | `Employee1234#` |

---

## Testing & Verification

```bash
# Run backend unit tests
cd server
npm test

# Validate Prisma schema
npx prisma validate

# Build frontend production bundle
cd ../client
npm run build
```

---

## API Documentation

Full endpoint documentation—including request/response formats, role requirements, and query parameters for all 12 API modules—is available in [docs/API.md](docs/API.md).

---

## License

This project is licensed under the [MIT License](LICENSE).
