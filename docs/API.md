# AssetFlow — API Documentation

Complete REST API specifications for all AssetFlow backend modules.

## Base URL
`http://localhost:5000`

---

## Response Format

All responses follow a standardized structure.

### Success Response
```json
{
  "success": true,
  "message": "Operation successful description",
  "data": { ... } // Payload data or null
}
```

### Paginated Success Response
```json
{
  "success": true,
  "message": "Operation successful",
  "data": [ ... ], // Array of records
  "meta": {
    "page": 1,
    "limit": 20,
    "total": 45,
    "totalPages": 3
  }
}
```

### Limits
- `limit` is capped at 500 on every list. Each query value must be a single piece of text of up to 500 characters.
- Too many requests, changes, sign-ups, demo sessions or failed logins return `429`.
- Employees do not receive `acquisitionCost`, `vendor`, `remarks` or invoice documents on assets.

---

## 🔑 Authentication Endpoints (Phase 1)
Base path: `/api/auth`

### 1. User Registration (Signup)
- **Endpoint:** `POST /api/auth/signup`
- **Access:** Public
- **Description:** Registers a new user. Every new user is registered as `EMPLOYEE` by default.

#### Request Body
```json
{
  "name": "Jane Doe",
  "email": "jane.doe@company.com",
  "password": "Password1234#"
}
```

---

### 2. User Login
- **Endpoint:** `POST /api/auth/login`
- **Access:** Public
- **Description:** Verifies credentials and sets `refreshToken` in an HTTP-only secure cookie. Returns access token.

#### Request Body
```json
{
  "email": "admin@assetflow.com",
  "password": "Admin1234#"
}
```

---

### 3. User Logout
- **Endpoint:** `POST /api/auth/logout`
- **Access:** Protected (Requires Access Token)
- **Description:** Ends the user's sessions on every device and clears the `refreshToken` cookie.

---

### 4. Fetch Profile (Get Me)
- **Endpoint:** `GET /api/auth/me`
- **Access:** Protected (Requires valid Access Token)

---

### 5. Refresh Access Token
- **Endpoint:** `POST /api/auth/refresh`
- **Access:** Public (Requires valid `refreshToken` cookie)

### Forgot Password
- **Endpoint:** `POST /api/auth/forgot-password`
- **Body:** `{ "email": "name@company.com" }`
- **Response:** always `200` with the same message, whether or not the email has an account.
- In development the reset link is printed in the server console. Email is not set up yet, so in production no link is sent.

### Reset Password
- **Endpoint:** `POST /api/auth/reset-password`
- **Body:** `{ "token": "<from the link>", "password": "NewPassword1" }`
- The link works once, for 30 minutes. A reset ends every session the user has and cancels their other links. An expired or used link returns `400`.

---

## 🧪 Public Demo
Base path: `/api/demo`

A visitor can try AssetFlow without an account. Demo requests use a separate database, so they never reach a real record. The demo works only when `DEMO_OPEN=true` and `DEMO_DATABASE_URL` is set, and does not depend on `SIGNUP_OPEN`. See [Open the public demo](DEPLOYMENT.md#6-open-the-public-demo-optional).

| Endpoint | Access | What it does |
|---|---|---|
| `GET /api/demo` | Public | `{ "open": true }` or `{ "open": false }` |
| `POST /api/demo/start` | Public | Starts a session. Body: `{ "view": "EMPLOYEE" }` or `{ "view": "ASSET_MANAGER" }` |
| `POST /api/demo/switch` | Demo visitors | Changes the view. Same body as above |

`start` and `switch` return `{ user, accessToken }` and set the `refreshToken` cookie, like a login. `user.demo` holds `session`, `view` and `endsAt`. `/api/auth/me`, `/refresh` and `/logout` work as usual, and signing out ends only that visitor's session.

**What a demo visitor may change:** bookings, repair requests, allocations, transfers, returns, and their own notifications. Every other change returns `403`, whatever their role. That includes file uploads, passwords, roles, people, assets, audits and settings. The usual role checks still apply.

**What is different in a demo session:**
- Text is replaced with a sample sentence, and photo links are dropped, because other visitors can see them.
- A booking can last up to 8 hours.
- A session ends after 30 minutes without use, after 2 hours, when the sample data resets, or when the demo is switched off. Requests then return `401`.

**Limits (`429`):** 60 changes in a session. Each visitor can have 5 sessions open and start 15 an hour or 20 a day. Overall, 40 sessions can be open and 500 can start each day; `DEMO_MAX_SESSIONS` and `DEMO_SESSIONS_PER_DAY` change those two.

---

## 🏢 Department Management (Phase 2)
Base path: `/api/departments` (Requires `ADMIN` role)

### 1. List Departments
- **Endpoint:** `GET /api/departments`
- **Access:** Protected (ADMIN Only)
- **Query Params:** `?page=1&limit=20&sortBy=name&order=asc&search=IT&status=ACTIVE`

---

### 2. Create Department
- **Endpoint:** `POST /api/departments`
- **Access:** Protected (ADMIN Only)
- **Description:** Creates a new department. Verifies that it does not form recursive parent loops.

#### Request Body
```json
{
  "name": "Quality Assurance",
  "code": "QA",
  "description": "Software QA team",
  "parentDepartmentId": "c30f40d1-0428-4e3f-b883-fa492f254e21",
  "headId": "e9c2b9a7-96a8-4e89-a292-ccf7a93541ef"
}
```

---

### 3. Update Department
- **Endpoint:** `PUT /api/departments/:id`
- **Access:** Protected (ADMIN Only)

---

### 4. Patch Status (Deactivate/Reactivate)
- **Endpoint:** `PATCH /api/departments/:id/status`
- **Access:** Protected (ADMIN Only)
- **Description:** Deactivates (soft deletes) or reactivates a department.
- **Rules:** Cannot deactivate if any active employees are currently assigned to the department.

#### Request Body
```json
{
  "status": "INACTIVE"
}
```

---

## 🏷️ Asset Category Management (Phase 2)
Base path: `/api/categories` (Requires `ADMIN` role)

### 1. List Categories
- **Endpoint:** `GET /api/categories`
- **Access:** Protected (ADMIN Only)

### 2. Create Category
- **Endpoint:** `POST /api/categories`
- **Access:** Protected (ADMIN Only)

#### Request Body
```json
{
  "name": "Laptops & Hardware",
  "description": "Developer workstations",
  "warrantyMonths": 36,
  "depreciationYears": 3
}
```

### 3. Update Category
- **Endpoint:** `PUT /api/categories/:id`
- **Access:** Protected (ADMIN Only)

### 4. Patch Status
- **Endpoint:** `PATCH /api/categories/:id/status`
- **Access:** Protected (ADMIN Only)

---

## 👥 Employee Directory (Phase 2)
Base path: `/api/employees` (Requires `ADMIN` role)

### 1. List Employees
- **Endpoint:** `GET /api/employees`
- **Access:** Protected (ADMIN Only)
- **Query Params:** `?page=1&limit=20&search=john&role=EMPLOYEE&departmentId=some-uuid&status=ACTIVE`

### 2. Fetch Employee Details
- **Endpoint:** `GET /api/employees/:id`
- **Access:** Protected (ADMIN Only)

### 3. Promote Role
- **Endpoint:** `PATCH /api/employees/:id/role`
- **Access:** Protected (ADMIN Only)
- **Rules:** 
  - Admins cannot modify their own roles.
  - Cannot demote/change role if they are the last active admin in the system.
  - Setting role to `DEPARTMENT_HEAD` automatically assigns them as head of their department and demotes any previous head to `EMPLOYEE`.

#### Request Body
```json
{
  "role": "DEPARTMENT_HEAD"
}
```

### 4. Assign Department
- **Endpoint:** `PATCH /api/employees/:id/department`
- **Access:** Protected (ADMIN Only)

#### Request Body
```json
{
  "departmentId": "c30f40d1-0428-4e3f-b883-fa492f254e21"
}
```

### 5. Patch Status (Activate/Deactivate)
- **Endpoint:** `PATCH /api/employees/:id/status`
- **Access:** Protected (ADMIN Only)
- **Rules:** Cannot deactivate if they are the last active admin. Someone who still holds assets or has bookings ahead gets `409` with the code `STILL_HOLDS`, `assets` and `bookings`. Send `confirm: true` to go ahead anyway.

#### Request Body
```json
{
  "status": "INACTIVE",
  "confirm": false
}
```

---

## 📦 Asset Registration & Directory (Phase 3)
Base path: `/api/assets`

### 1. List Assets
- **Endpoint:** `GET /api/assets`
- **Access:** Protected (All Roles; scoped by role at the service layer)
- **Query Params:** `?page=1&limit=20&sortBy=createdAt&order=desc&search=macbook&status=AVAILABLE&categoryId=some-uuid&departmentId=some-uuid&isBookable=true&showDeleted=false`

---

### 2. Register Asset
- **Endpoint:** `POST /api/assets`
- **Access:** Protected (ADMIN and ASSET_MANAGER Only)
- **Description:** Registers a new asset. Asset tags (e.g. `AF-0004`) are generated atomically using a PostgreSQL sequence. Unique QR codes are generated on creation.

#### Request Body
```json
{
  "name": "Lenovo ThinkPad X1 Carbon",
  "categoryId": "d30f40d1-0428-4e3f-b883-fa492f254e22",
  "departmentId": "c30f40d1-0428-4e3f-b883-fa492f254e21",
  "serialNumber": "SN-LENOVO-X1-883",
  "acquisitionDate": "2026-06-01",
  "acquisitionCost": 1899.99,
  "manufacturer": "Lenovo",
  "vendor": "Lenovo Direct",
  "condition": "NEW",
  "location": "HQ - Floor 3",
  "isBookable": true,
  "warrantyExpiry": "2029-06-01",
  "remarks": "Standard developer workstation"
}
```

---

### 3. Get Asset Details
- **Endpoint:** `GET /api/assets/:id`
- **Access:** Protected (All Roles; DEPARTMENT_HEAD scope checked)
- **Description:** Fetches specifications, documents and the current holder (`allocatedTo`) for a single asset. `allocations` contains the open allocation, if any, and its `returns` lists a return request waiting for review. People are returned by name only. History is in the timeline below.

| Field | Contents |
|---|---|
| `services` | Planned services that cover the asset, soonest first |
| `audits` | Active audits this user can record results in for this asset, each with its `item` |
| `health` | Not for EMPLOYEE. `score` (0 to 100), `suggestion`, `reasons` with the `points` each takes off, and `missing` facts. `null` for an asset that is lost, retired or disposed of |
| `repairCosts` | Not for EMPLOYEE. `total`, how many finished repairs have a cost (`costed`) and how many do not (`unknown`) |

#### Look Up a Code
- **Endpoint:** `GET /api/assets/lookup?code=`
- **Access:** Protected (All Roles; DEPARTMENT_HEAD scope checked)
- **Description:** Finds an asset by the value in its printed QR code, or by its tag typed as `AF-0012`, `af12` or `12`. Returns `id`, `name` and `assetTag`, or `404`.

#### Timeline
- **Endpoint:** `GET /api/assets/:id/timeline`
- **Access:** Protected (All Roles; DEPARTMENT_HEAD scope checked). An EMPLOYEE receives only their own allocations and the repairs they raised or worked on.
- **Description:** Allocations, repairs, audits and changes in one list, newest first. Each entry has `kind` (`ALLOCATION`, `REPAIR`, `AUDIT`, `STATUS`, `RECORD`), `title`, `detail`, `actor`, `at`, and `statusChange` (`from`, `to`) when the asset's status changed with it.

---

### 4. Edit Asset details
- **Endpoint:** `PUT /api/assets/:id`
- **Access:** Protected (ADMIN and ASSET_MANAGER Only)

---

### 5. Duplicate Asset
- **Endpoint:** `POST /api/assets/:id/duplicate`
- **Access:** Protected (ADMIN and ASSET_MANAGER Only)
- **Description:** Creates a duplicate asset. Resets serial number, duplicates core properties, sets status to `AVAILABLE` and generates a new sequential tag and QR code.

---

### 6. Change Lifecycle Status
- **Endpoint:** `PATCH /api/assets/:id/status`
- **Access:** Protected (ADMIN and ASSET_MANAGER Only)
- **Description:** Adjusts the asset's lifecycle status. Transition must follow the matrix rules or it will reject with a 400 error. An asset that is held can only be marked `LOST` here (return it first for anything else), and the status cannot be changed by hand while a repair is open.

#### Request Body
```json
{
  "toStatus": "UNDER_MAINTENANCE",
  "reason": "Keyboard key failure"
}
```

---

### 7. Soft Delete Asset
- **Endpoint:** `DELETE /api/assets/:id`
- **Access:** Protected (ADMIN and ASSET_MANAGER Only)
- **Description:** Marks the asset as soft-deleted. The action is blocked unless the asset status is currently `AVAILABLE`.

---

### 8. Upload Document/Photo
- **Endpoint:** `POST /api/assets/:id/documents`
- **Access:** Protected (ADMIN and ASSET_MANAGER Only)
- **Format:** Multipart Form Data (`file` key)
- **Description:** Uploads a file (under 5MB limit, JPEG/PNG/WEBP/PDF) to local server disk and attaches it as a document.

---

### 9. Get QR Code PNG
- **Endpoint:** `GET /api/assets/:id/qr`
- **Access:** Protected (All Roles; DEPARTMENT_HEAD scope checked)
- **Description:** Streams the PNG QR image directly for printing or downloading.

---

## 🏠 Home
- **Endpoint:** `GET /api/home`
- **Access:** Protected (All Roles). ADMIN and ASSET_MANAGER see the whole organization, a DEPARTMENT_HEAD their department, and an EMPLOYEE only what is theirs.

| Field | Contents |
|---|---|
| `figures` | `available` (not for EMPLOYEE), `allocated`, `maintenanceToday` (in repair now, or finished today), `activeBookings`, `pendingTransfers`, `upcomingReturns` (next 7 days, including today), `overdueReturns` |
| `queue` | Requests waiting for this user's decision, oldest first: transfers, plus returns and repairs for ADMIN and ASSET_MANAGER. `total` and up to 25 `items` |
| `overdue`, `upcoming` | Up to 25 allocations each, with `holder`, `dueDate` and `daysUntilDue` (negative when late) |
| `inRepair` | `total` and up to 25 open repairs |
| `bookings` | The next 6 bookings in scope |
| `service` | ADMIN and ASSET_MANAGER only: planned services due in the next 14 days |
| `statuses` | Assets by status (not for EMPLOYEE) |
| `mine` | EMPLOYEE only: `assets` they hold and their open `requests` |
| `oversight` | ADMIN only: `weeks` (allocations, returns and repairs for the last 8 weeks) and `exceptions` (requests older than 3 days, repairs without a technician, assets lost in 30 days, people without a department) |

---

## 📊 Reports
Base path: `/api/reports`
**Access:** Admin, Asset Manager and Department Head. Employees get `403`. A Department Head always gets their own department, whatever `departmentId` says.

Every endpoint takes the same optional filters:

| Query | Meaning |
|---|---|
| `from`, `to` | Dates such as `2026-01-31`, both included. The default is the last 365 days, a later `to` becomes today, and the most is 5 years. |
| `departmentId` | A department id, or `none` for assets without one |
| `categoryId` | A category id |
| `tz` | A time zone such as `Asia/Kolkata`, used for days, weekdays and hours. The default is `UTC`. |

### 1. Get the Reports
- **Endpoint:** `GET /api/reports`
- **Returns:** `{ filters, summary, sections }`. Each section has `title`, `about` (how the figures are worked out), `columns` and `rows`. The sections are `utilization`, `departments`, `most-used`, `idle`, `repairs-by-category`, `repairs-by-asset`, `attention`, `health`, `service`, `allocations` and `bookings`.
- `idle`, `attention`, `health` (assets scoring below 75) and `service` (due in the next 90 days) describe today, whatever dates are given.

### 2. Get the Records Behind a Figure
- **Endpoint:** `GET /api/reports/records/:kind`
- **Kinds:** `assets`, `allocations`, `department-allocations` (with `state`: `held`, `overdue`, `given` or `returned`), `repairs` (with `assetId`), `bookings` (with `weekday` 1 to 7 from Monday, and `hour` 0 to 23)
- **Returns:** `{ total, rows }` with at most 200 rows

### 3. Export
- **Endpoint:** `GET /api/reports/export?format=csv&section=idle` or `?format=xlsx`
- CSV holds one section. Excel holds every section, or one if `section` is given, plus an About sheet.
- Text that starts with `=`, `+`, `-` or `@` is written so that a spreadsheet cannot run it as a formula.

---

## 🔎 Lookups
Base path: `/api/lookups` (All signed-in roles, read-only)

Names for dropdowns. Management of these records stays on the Admin endpoints.

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/lookups/departments` | Department names |
| `GET` | `/api/lookups/categories` | Category names |
| `GET` | `/api/lookups/employees` | Employee names, without email addresses |

---

## 🔄 Allocations, Transfers & Returns
Base path: `/api/allocations` (All routes require authentication)

| Method | Endpoint | Roles | Description |
|---|---|---|---|
| `GET` | `/api/allocations` | All (role-scoped) | List active/past asset allocations |
| `GET` | `/api/allocations/history` | All (role-scoped) | Fetch allocation event history |
| `GET` | `/api/allocations/:id` | All (role-scoped) | Get single allocation details |
| `POST` | `/api/allocations` | `ADMIN`, `ASSET_MANAGER`, `DEPARTMENT_HEAD` | Allocate an available asset to an employee. Returns 409 if it is already held (see below) |
| `POST` | `/api/allocations/:id/return` | `ADMIN`, `ASSET_MANAGER` | Record a return directly, without a return request |
| `PATCH` | `/api/allocations/:id` | `ADMIN`, `ASSET_MANAGER`, `DEPARTMENT_HEAD` | Update allocation details or expected return date |
| `GET` | `/api/allocations/transfers` | All (role-scoped) | List asset transfer requests |
| `POST` | `/api/allocations/transfers` | All | Request transfer of an allocated asset |
| `PATCH` | `/api/allocations/transfers/:id/approve` | `ADMIN`, `ASSET_MANAGER`, `DEPARTMENT_HEAD` | Approve a pending transfer request |
| `PATCH` | `/api/allocations/transfers/:id/reject` | `ADMIN`, `ASSET_MANAGER`, `DEPARTMENT_HEAD` | Reject a pending transfer request |
| `GET` | `/api/allocations/returns` | All (role-scoped) | List asset return requests |
| `POST` | `/api/allocations/returns` | All | Submit a return request (supports multipart `file` photo up to 5MB) |
| `PATCH` | `/api/allocations/returns/:id/approve` | `ADMIN`, `ASSET_MANAGER` | Approve return and release asset |
| `PATCH` | `/api/allocations/returns/:id/reject` | `ADMIN`, `ASSET_MANAGER` | Reject return request with reason |

This is the only way to allocate: `PATCH /api/assets/:id/allocate` has been removed. Allocating a held asset returns 409 with the message "currently held by …" and `errors[0]` containing `code: "ASSET_HELD"` and the `allocationId`, which can be used to request a transfer.

---

## 📅 Shared Resources & Bookings
Base paths: `/api/resources` and `/api/bookings` (All routes require authentication)

An asset with `isBookable` set has one linked resource (`assetId`), which follows edits to the asset and cannot be edited here.
- It cannot also be allocated to one person, and a held asset cannot be made bookable (409).
- It cannot be booked unless it is available. `unavailableReason` on a resource says why.
- It cannot stop being bookable while it has open bookings (409). If it is lost, retired or deleted, its bookings are cancelled and the people who booked are told.

| Method | Endpoint | Roles | Description |
|---|---|---|---|
| `GET` | `/api/resources` | All | List bookable organizational resources |
| `GET` | `/api/resources/:id` | All | Get resource details and schedule |
| `POST` | `/api/resources` | `ADMIN`, `ASSET_MANAGER` | Create a new bookable resource |
| `PUT` | `/api/resources/:id` | `ADMIN`, `ASSET_MANAGER` | Update resource metadata or status |
| `GET` | `/api/bookings` | All | List resource bookings. `startDate` and `endDate` return every booking that touches the range |
| `GET` | `/api/bookings/availability` | All | Busy times for a resource. Query: `resourceId`, `start`, `end` (up to 62 days). Shows times and `isMine` only, not who booked or why |
| `GET` | `/api/bookings/:id` | All | Get booking details |
| `POST` | `/api/bookings` | All | Create a new resource booking (409 on a time conflict). `employeeId` and `departmentId` are optional and default to the signed-in user |
| `PATCH` | `/api/bookings/:id` | All | Reschedule an existing booking |
| `PATCH` | `/api/bookings/:id/cancel` | All | Cancel an upcoming booking |
| `DELETE` | `/api/bookings/:id` | All | Delete a booking record |

---

## 🛠️ Maintenance Management
Base path: `/api/maintenance` (All routes require authentication)

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/maintenance` | List maintenance tickets |
| `GET` | `/api/maintenance/:id` | Get ticket details |
| `POST` | `/api/maintenance` | Raise a new maintenance request |
| `PATCH` | `/api/maintenance/:id` | Move a ticket to its next status. Accepts `technicianId`, `resolutionNotes`, `repairCost` and `rejectedReason`; skipped or backward steps are rejected |
| `PATCH` | `/api/maintenance/:id/approve` | Approve a pending ticket |
| `PATCH` | `/api/maintenance/:id/reject` | Reject a pending ticket |
| `PATCH` | `/api/maintenance/:id/assign-technician` | Assign a technician |
| `PATCH` | `/api/maintenance/:id/start` | Mark work in progress |
| `PATCH` | `/api/maintenance/:id/resolve` | Resolve ticket. Needs `resolutionNotes`; `repairCost` is optional, and leaving it out means it is not known |

A ticket made by a planned service has a `scheduleId` and a `dueDate`. It is not counted as a repair in reports or in the health score.

## 🗓️ Planned Service
Base path: `/api/schedules` (`ADMIN` and `ASSET_MANAGER` only)

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/schedules` | List schedules, active first, then by due date |
| `POST` | `/api/schedules` | Add one. Send `title`, `intervalCount`, `intervalUnit` (`DAY`, `WEEK`, `MONTH`, `YEAR`), `nextDueDate`, and exactly one of `assetId` or `categoryId`. Optional: `priority`, `instructions`, `isActive` |
| `PUT` | `/api/schedules/:id` | Replace its details. Same body |
| `DELETE` | `/api/schedules/:id` | Delete it. Tickets it already made are kept |

A job runs daily just after midnight UTC and when the server starts. For each due schedule it makes one `PENDING` ticket for every asset in service, then moves `nextDueDate` past today. Several missed dates make one ticket. An asset whose last ticket from the schedule is still open is skipped. A unique index on schedule, asset and due date rules out duplicates. A service that is due when it is saved gets its tickets at once.

---

## 📋 Audit Cycles & Verification
Base path: `/api/audit-cycles` (All routes require authentication)

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/audit-cycles` | List all audit cycles |
| `POST` | `/api/audit-cycles` | Create a new audit cycle |
| `GET` | `/api/audit-cycles/:id` | Get audit cycle details |
| `POST` | `/api/audit-cycles/:id/assign` | Assign auditors to a cycle |
| `POST` | `/api/audit-cycles/:id/close` | Close a completed audit cycle |
| `GET` | `/api/audit-cycles/:id/items` | List verification items in a cycle |
| `PATCH` | `/api/audit-cycles/items/:id` | Update an item's verification status (`VERIFIED`, `MISSING`, `DAMAGED`). Assigned auditors and `ADMIN` only |
| `POST` | `/api/audit-cycles/:id/scan` | Record a scanned `code` (a QR value or a tag). Assigned auditors and `ADMIN` only |
| `GET` | `/api/audit-cycles/:id/report` | Generate discrepancy report for a cycle |

---

A scan returns `result`, `asset`, `item` and `progress` (`total`, `checked`). `result` is `VERIFIED` (now recorded, including an item that was marked missing), `ALREADY` (recorded before, unchanged), `OUTSIDE` (not part of this audit, nothing recorded) or `UNKNOWN` (no such code).

---

## 🧰 Kits, Onboarding & Offboarding
`ADMIN` and `ASSET_MANAGER` only.

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/kits` | List kits with their categories and quantities |
| `POST`, `PUT` | `/api/kits`, `/api/kits/:id` | Add or replace a kit: `name`, `description`, `items: [{ categoryId, quantity }]` |
| `DELETE` | `/api/kits/:id` | Delete a kit. Allocated assets are not affected |
| `GET` | `/api/kits/:id/suggestions?employeeId=` | Free assets for each part of the kit: `suggested` ids, `short` (how many are missing) and up to 100 `options`. The person's department and better condition come first |
| `POST` | `/api/onboarding` | Allocate `assetIds` to `employeeId`, with an optional `expectedReturnDate`. All succeed or none do (409) |
| `GET` | `/api/offboarding` | List offboardings with how many assets are settled |
| `POST` | `/api/offboarding` | Start one: `employeeId`, optional `lastDay`. One open record for each person (409) |
| `GET` | `/api/offboarding/:id` | The checklist: `items` with a `state` (`HELD`, `RETURN_REQUESTED`, `RETURNED`, `TRANSFERRED`, `LOST`), future `bookings`, open `transfers` and `repairs`, and `waiting` |
| `POST` | `/api/offboarding/:id/complete` | Finish. 409 while an asset is held or a booking is ahead |
| `DELETE` | `/api/offboarding/:id` | Remove one started by mistake. Finished ones are kept |

---

## 💬 Assistant (demo)
Base path: `/api/assistant`

Answers a set of common questions by fixed rules. It uses no language model and no outside service. It reads through the same services as the pages, as the signed-in user, so it never returns more than that user can already see. It changes nothing.

| Method | Endpoint | Access | Description |
|---|---|---|---|
| `GET` | `/api/assistant/examples` | Protected | `examples`: questions that suit the user's role |
| `POST` | `/api/assistant/ask` | Protected | Body: `question` (2 to 300 characters) and optional `offset`, the minutes from `getTimezoneOffset()`, so that "today" and "this week" are the user's own. 30 questions a minute for each user, then `429` |

An answer has:

| Field | Meaning |
|---|---|
| `understood` | `false` when the question is not one it knows. `examples` then lists some that are |
| `text` | The answer in words |
| `items` | Up to 10 records it is based on: `title`, `detail`, `link`, and `tag` for an asset or `at` (start and end) for a booking |
| `total` | How many records there are in all |
| `more` | Optional `{ label, link }` to the page with the rest, or to a form the user submits |
| `note` | Present when part of the question was not used |

The server logs the role, topic, number of records and time taken for each question, not the question.

---

## 🔔 Notifications, Activity Logs & Health
Base paths: `/api/notifications`, `/api/activity`, `/health`

| Method | Endpoint | Access | Description |
|---|---|---|---|
| `GET` | `/api/notifications` | Protected | List current user's notifications. Query: `category` (`alerts`, `approvals` or `bookings`), `read`, `search`, `page`, `limit` (up to 100). `link` is the page to open |
| `PATCH` | `/api/notifications/read-all` | Protected | Mark all notifications as read |
| `PATCH` | `/api/notifications/:id/read` | Protected | Mark a single notification as read, or as unread with `{ "read": false }` |
| `DELETE` | `/api/notifications/:id` | Protected | Delete a notification |
| `GET` | `/api/activity` | Protected (`ADMIN`) | List system-wide activity logs |
| `GET` | `/api/activity/:id` | Protected (`ADMIN`) | Get detailed activity log entry with old/new JSON diffs |
| `GET` | `/health` | Public | Health check returning server uptime |

