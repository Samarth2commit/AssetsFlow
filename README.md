# AssetFlow

[![CI](https://github.com/Samarth2commit/AssetsFlow/actions/workflows/ci.yml/badge.svg)](https://github.com/Samarth2commit/AssetsFlow/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

**One trusted record of every asset, who holds it, and every room you share.**

[![Watch the AssetFlow demo](docs/images/video.jpg)](docs/demo/assetflow-demo.mp4)

**[Watch the demo video](docs/demo/assetflow-demo.mp4)** (2 min 26 s, with captions). The app screens are recordings of AssetFlow running on sample data; the phone and its camera are simulated.

## The Problem

Many organisations track laptops, monitors, rooms and shared equipment in a spreadsheet. The list goes out of date, two teams book the same room, warranties lapse unnoticed, and equipment nobody can find gets bought again. The cause is the same each time: there is no single record that everyone trusts.

## The Solution

AssetFlow follows each asset from purchase to retirement and puts the next action in front of the right person.

| Question | How AssetFlow answers it |
|---|---|
| Who has it? | Each asset has one holder at a time, with a full history of handovers, repairs and audits |
| Where is its record? | Scan the QR label with a phone and the asset opens |
| Is the room free? | Double bookings are refused, and the next free time is offered |
| What does a new starter need? | A kit suggests free equipment and hands it all over in one step |
| What should we replace? | A health score lists the reason for every point it takes off |
| What sits unused? | Reports show idle assets, and you can ask in plain words |

## Screenshots

| | |
|---|---|
| ![Home page with requests waiting for a decision and overdue returns](docs/images/home.jpg) **Home:** decisions, overdue items and repairs | ![Asset page with its holder, history and health score](docs/images/asset.jpg) **Asset:** holder, history and health |
| ![Booking form saying the time is taken and offering the next free time](docs/images/booking.jpg) **Bookings:** clashes caught, next free time offered | ![Reports page with utilisation by month](docs/images/reports.jpg) **Reports:** a year of records, with Excel export |

## Features

- **Assets:** automatic tags and QR labels, photos and documents, and statuses that can only change in allowed ways.
- **Allocations:** hand over, transfer and return, with approvals and a permanent history.
- **Bookings:** a week and month calendar for rooms and shared items. Drag to create or move a booking.
- **Maintenance:** a repair board from report to resolved, and planned service that creates its own tickets.
- **Audits:** check assets by scanning, then get a report of what is missing or damaged.
- **Onboarding and offboarding:** equipment kits for people joining, and a checklist for people leaving.
- **Reports:** use, idle time, repairs, health and booking times, exported to CSV, Excel or print.
- **Notifications:** live alerts for approvals, overdue returns and upcoming bookings.
- **Assistant (demo):** common questions answered from live records by fixed rules. It uses no AI model or API key, and it only reads.
- **Everywhere:** a home page for each role, light and dark mode, and phones from 375px wide.

## Roles

The server checks permissions on every request.

| Role | Can do |
|---|---|
| **Admin** | Everything, including departments, categories, people and the activity log |
| **Asset Manager** | Manage assets, allocations, approvals, rooms, maintenance, audits, onboarding and reports |
| **Department Head** | View and allocate their department's assets, approve its transfers and see its reports |
| **Employee** | See their own assets, request transfers and returns, book rooms and report problems |

## Quick Start

You need **Node.js 20.19 or later** (CI uses 22) and **PostgreSQL 14 or later**, or Docker to run PostgreSQL.

**1. Get the code and a database**

```bash
git clone https://github.com/Samarth2commit/AssetsFlow.git
cd AssetsFlow
docker compose up -d      # or: psql -U postgres -c "CREATE DATABASE assetflow;"
```

**2. Add the settings**

```bash
cp server/.env.example server/.env
cp client/.env.example client/.env
```

The example values work with the Docker database. With your own PostgreSQL, change `DATABASE_URL` in `server/.env`. Replace both JWT secrets with long random values before anyone else uses the app.

| Setting in `server/.env` | Meaning |
|---|---|
| `DATABASE_URL` | PostgreSQL connection |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | Two different long random values that sign sessions |
| `CORS_ORIGIN` | Address of the web app |
| `TEST_DATABASE_URL` | Used only by the tests, which wipe it |

**3. Start the API** (http://localhost:5000)

```bash
cd server
npm install
npx prisma generate
npx prisma migrate deploy
npm run db:seed
npm run db:seed:demo      # optional: a year of sample data
npm run dev
```

**4. Start the web app** in a second terminal, then open http://localhost:5173

```bash
cd client
npm install
npm run dev
```

**Sample accounts, for local use only**

| Role | Email | Password |
|---|---|---|
| Admin | `admin@assetflow.com` | `Admin1234#` |
| Asset Manager | `assetmanager@assetflow.com` | `Employee1234#` |
| Department Head | `manager@assetflow.com` | `Employee1234#` |
| Employee | `employee@assetflow.com` | `Employee1234#` |

Never run the seed commands on a public server, because these passwords are published here.

## How It Is Built

```mermaid
flowchart LR
    Browser["Web app<br/>React, Vite, Tailwind"]
    API["API<br/>Node.js, Express"]
    Jobs["Scheduled jobs<br/>overdue, reminders, service"]
    DB[("PostgreSQL<br/>through Prisma")]
    Browser <-->|"HTTPS and live updates"| API
    API <--> DB
    Jobs --> DB
```

| Part | Technology |
|---|---|
| Web app | React 19, Vite 6, Tailwind CSS, React Router, TanStack Query, React Hook Form |
| API | Node.js, Express, Prisma, Zod, Socket.IO, node-cron |
| Database | PostgreSQL |
| Quality | ESLint, Node's test runner, GitHub Actions |

```text
client/src/     pages, components, contexts, services
server/src/     routes, controllers, services, validators, middlewares
server/prisma/  database schema and migrations
server/tests/   unit and integration tests
docs/           API reference, guide, demo video, images
```

**Security:** short-lived access tokens with HTTP-only refresh cookies, hashed passwords, limits on login attempts, validated input, and an activity log of changes.

**Speed:** on one laptop with 153 assets and 3,212 bookings, a year of reports took 33 ms on a typical request and 45 ms at the slowest of 20.

## Tests

97 automated tests cover the rules, the permissions of each role and actions that happen at the same moment. They need their own empty database, which is **wiped on every run**. Its name must end in `_test`.

```bash
docker compose exec postgres createdb -U assetflow assetflow_test   # or: psql -U postgres -c "CREATE DATABASE assetflow_test;"
cd server
npm run lint
npm test                  # npm run test:unit needs no database
cd ../client
npm run lint
npm run build
```

## Roadmap

| Next | Later |
|---|---|
| Put it online | Asset requests |
| Email alerts and password reset emails | Calendar sync |
| Bulk import with printable label sheets | Repair help from a photo, and free conversation in the assistant (both need an AI model) |

**Known limits today:** no email is sent, uploaded files are kept on the API server's disk, and phone cameras need an https address.

## Documentation

- [API reference](docs/API.md)
- [Guide](docs/GUIDE.md): scanning on a phone, the health score, sample data and password resets
- [Contributing](CONTRIBUTING.md)

## License

[MIT](LICENSE). Originally created by [Divyansh Srivastava](https://github.com/divv28/AssetFlow) and contributors.
