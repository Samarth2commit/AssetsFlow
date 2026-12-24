<div align="center">

<a href="https://assets-flow-sable.vercel.app/demo/assetflow-demo.mp4"><img src="docs/images/video.jpg" alt="AssetFlow: know what you own, and who has it. Watch the demo." width="820"></a>

# AssetFlow

**Know what you own, who has it, and what it is costing you.**

One trusted record for equipment, the people who hold it, and the rooms you share.

[![CI](https://github.com/Samarth2commit/AssetsFlow/actions/workflows/ci.yml/badge.svg)](https://github.com/Samarth2commit/AssetsFlow/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
![React 19](https://img.shields.io/badge/React-19-149ECA?logo=react&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-Express-3C873A?logo=nodedotjs&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Prisma-4169E1?logo=postgresql&logoColor=white)

**[Try the live demo, no sign-up needed](https://assets-flow-sable.vercel.app/login)** · **[Watch the video (2 min 53 s)](https://assets-flow-sable.vercel.app/demo/assetflow-demo.mp4)**

[Problem](#the-problem) · [Tour](#a-quick-tour) · [For managers](#for-managers) · [For engineers](#for-engineers) · [Quick start](#quick-start) · [Roadmap](#roadmap)

</div>

> **An experimental project.** AssetFlow is not a commercial product. It shows a complete system designed, built, tested, secured and put online.
>
> **Try it:** choose **Employee** or **Asset Manager** on the login page and follow the short "Try this" guide. It is all sample data and resets regularly. Free hosting sleeps when nobody is using it, so the first page can take about a minute. The video shows AssetFlow with sample data; its phone and camera are simulated.

## The Problem

Many organisations track laptops, monitors, rooms and shared equipment in a spreadsheet. It goes out of date, and simple questions become hard ones: who has that laptop, is this room free, and why are we buying another one? Equipment sits idle, warranties lapse, and things nobody can find get bought again.

The cause is the same each time: **there is no single record that everyone trusts.**

## The Solution

AssetFlow follows each asset from purchase to retirement and puts the next action in front of the right person.

| | In a spreadsheet | In AssetFlow |
|---|---|---|
| **Who has it?** | Whoever was typed in last | One holder at a time, with every handover on record |
| **Is the room free?** | Two teams can write in the same slot | The second booking is refused and the next free time offered |
| **What does a new starter need?** | A round of messages | A kit suggests free equipment and hands it over in one step |
| **What should we replace?** | Guesswork | A health score with a reason for every point it takes off |
| **What sits unused?** | Nobody knows | A report of idle assets, longest first |
| **Where is its record?** | Search and scroll | Scan the label with a phone |

## A Quick Tour

**Two people want the same room.** The clash is caught, and the next free time is one click away.

<p align="center"><img src="docs/images/booking-clash.gif" alt="A booking is refused because the time is taken, then moved to the next free time" width="820"></p>

| | |
|:---:|:---:|
| <img src="docs/images/home.jpg" alt="Home page with requests waiting for a decision and overdue returns" width="410"><br>**Home:** what needs a decision, and what is late | <img src="docs/images/asset.jpg" alt="Asset page with its holder, history and health score" width="410"><br>**Asset:** holder, history and health |
| <img src="docs/images/onboarding.jpg" alt="Onboarding page suggesting four free assets for a new developer" width="410"><br>**Onboarding:** a full kit from equipment you own | <img src="docs/images/service.jpg" alt="Planned service list with dates and priorities" width="410"><br>**Planned service:** tickets that create themselves |
| <img src="docs/images/reports.jpg" alt="Reports page with utilisation by month" width="410"><br>**Reports:** a year of use, repairs and bookings | <img src="docs/images/records.jpg" alt="The list of assets behind one department's figure" width="410"><br>**Records:** open the assets behind a figure |

**On a phone:** scan a label, see the record, check your own equipment, in light or dark.

<p align="center"><img src="docs/images/phones.jpg" alt="Four phone screens: scanning a label, the asset that opens, an employee's home page, and the assistant in dark mode" width="820"></p>

### Features

- **Assets:** automatic tags and QR labels, photos and documents, and statuses that can only change in allowed ways.
- **Allocations:** hand over, transfer and return, with approvals and a permanent history.
- **Bookings:** a week and month calendar for rooms and shared items. Drag to create or move a booking.
- **Maintenance:** a repair board from report to resolved, and planned service.
- **Audits:** check assets by scanning, then get a report of what is missing or damaged.
- **Joining and leaving:** kits for people who join, and a checklist of what to collect from people who leave.
- **Reports:** use, idle time, repairs, health and booking times, exported to CSV, Excel or print.
- **Notifications:** live alerts for approvals, overdue returns and upcoming bookings.
- **Assistant (demo):** common questions answered from live records by fixed rules. It uses no AI model, and it only reads.

### Who Sees What

| Role | Can do |
|---|---|
| **Admin** | Everything, including departments, categories, people and the activity log |
| **Asset Manager** | Manage assets, allocations, approvals, rooms, maintenance, audits, onboarding and reports |
| **Department Head** | View and allocate their department's assets, approve its transfers and see its reports |
| **Employee** | See their own assets, request transfers and returns, book rooms and report problems |

## For Managers

### Where It Can Save Money

| Cost today | What AssetFlow does about it |
|---|---|
| Buying what you already own | Shows idle equipment, and suggests it first when someone joins |
| Equipment that leaves with people | Lists everything a leaver holds, and tracks each item until it is back |
| Repairing what should be replaced | Shows repeat repairs, recorded repair costs and a health score |
| Paying for repairs under warranty | Shows when each warranty ends, and lists those ending within 60 days |
| Time spent asking around | Puts the holder, location and history on one page |

### What That Looks Like

In the sample company used in the video, **25 items had sat unused for 30 days or more. They cost 24,490 to buy.** That figure comes from sample asset records, not from a customer. To estimate your own:

```text
purchases avoided = idle items you can reuse × average purchase price
```

For example, reusing 6 of those 25 items, at their average price of about 980, would avoid roughly 5,900 of new purchases.

### What It Costs to Run

There is no licence fee and no price per person: AssetFlow is open source under the MIT licence. A company would pay only for hosting, which means a small Node.js server, a PostgreSQL database and a static website. Its data stays in its own database, and reports export to Excel and CSV.

The live app runs on free plans, which suit an experiment. They sleep when idle, and Vercel's free plan is for non-commercial use.

## For Engineers

```mermaid
flowchart LR
    Browser["Web app<br/>React, Vite, Tailwind"]
    API["API<br/>Node.js, Express"]
    Jobs["Scheduled jobs<br/>overdue, reminders, service"]
    DB[("PostgreSQL<br/>through Prisma")]
    Browser <-->|"HTTPS and Socket.IO"| API
    API <--> DB
    Jobs --> DB
```

| Part | Technology |
|---|---|
| Web app | React 19, Vite 6, Tailwind CSS, React Router, TanStack Query, React Hook Form |
| API | Node.js, Express, Prisma, Zod, Socket.IO, node-cron |
| Database | PostgreSQL |
| Quality | ESLint, Node's test runner, GitHub Actions |
| Live hosting | Vercel, Render and Neon |

### Decisions Worth a Look

**The database enforces the rules that matter.** Checking first and writing later lets two requests slip through together, so PostgreSQL has the last word:

```sql
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_no_overlap" EXCLUDE USING gist (
  "resourceId" WITH =,
  tsrange("startDateTime", "endDateTime", '[)') WITH &&
) WHERE ("status" IN ('UPCOMING', 'ONGOING'));
```

A partial unique index does the same for allocations: one open allocation per asset. The API turns both refusals into a clear message.

- **Permissions live on the server.** Hiding a button is never the check.
- **Reports are calculated in the database.** On one laptop with 153 assets and 3,212 bookings, a year of reports took 33 ms on a typical request and 45 ms at the slowest of 20.
- **The health score is one tested function** with [published rules](docs/GUIDE.md#how-the-health-score-works), not a black box.

### Security

The live site is open to anyone, so it assumes that someone will try to misuse it.

| Attempt | What stops it |
|---|---|
| Guessing passwords | Limits per visitor, per account and per connecting machine, so one person cannot lock everyone out |
| Forging or copying a token | Only one signing method is accepted, roles are read from the database, and signing out ends every session |
| Reading other people's records | Each list is limited by role first, and filters can only narrow it |
| Fishing for hidden values | Costs, sellers, invoices and email addresses are left out of asset pages for Employees, and lists sort only by their own columns |
| Flooding the site | Limits on requests, changes, sign-ups, open repair reports and bookings, and on the size of every list |
| Misusing the public demo | A separate database, a temporary guest for each visitor, no Admin view, a fixed list of allowed changes, and limits on sessions. Typed text is replaced, so nobody can leave a message for the next visitor |
| Uploading something harmful | Signed-in users only, images and PDFs only, up to 5 MB, under names that cannot be guessed |
| Starting with weak secrets | The server refuses to start if its signing secrets are missing, identical or the published examples |

No paid service or API key is connected, so there is nothing for a visitor to run up a bill on. Free hosting can still be overwhelmed by a large attack from many machines.

```text
client/src/     pages, components, contexts, services
server/src/     routes, controllers, services, validators, middlewares
server/prisma/  database schema and migrations
server/tests/   unit and integration tests
docs/           API reference, guides, images
```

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
| `DEMO_OPEN`, `DEMO_DATABASE_URL` | Optional. The public demo, off by default. See [Open the public demo](docs/DEPLOYMENT.md#6-open-the-public-demo-optional) |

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

These passwords are published here, so a live site never uses them. See [Put it online](docs/DEPLOYMENT.md).

## Tests

122 automated tests cover the rules, the permissions of each role, attempts to misuse the app and actions that happen at the same moment. They need their own empty database, which is **wiped on every run**. Its name must end in `_test`. A second one for the public demo is made beside it, such as `assetflow_demo_test`.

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

| Done | Next | Later |
|---|---|---|
| Everything in the tour above | Email alerts and password reset emails | Asset requests |
| Live on Vercel, Render and Neon, with a public demo | Bulk import with printable label sheets | Calendar sync |
| | | Repair help from a photo, and free conversation in the assistant (both need an AI model) |

**Known limits today:** no email is sent, so a forgotten password cannot be reset on the live site. Uploaded files share the database's storage, and phone cameras need an https address.

## Documentation

| Document | Contents |
|---|---|
| [Put it online](docs/DEPLOYMENT.md) | Vercel, Render and Neon, step by step |
| [Guide](docs/GUIDE.md) | Scanning on a phone, the health score, sample data and password resets |
| [API reference](docs/API.md) | Every endpoint |
| [Contributing](CONTRIBUTING.md) | How to set up, test and propose a change |

## License

[MIT](LICENSE)
