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
- **Description:** Clears session and clears the `refreshToken` cookie.

---

### 4. Fetch Profile (Get Me)
- **Endpoint:** `GET /api/auth/me`
- **Access:** Protected (Requires valid Access Token)

---

### 5. Refresh Access Token
- **Endpoint:** `POST /api/auth/refresh`
- **Access:** Public (Requires valid `refreshToken` cookie)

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
- **Rules:** Cannot deactivate if they are the last active admin.

#### Request Body
```json
{
  "status": "INACTIVE"
}
```

### 6. Dashboard Metrics
- **Endpoint:** `GET /api/employees/dashboard-stats`
- **Access:** Protected (ADMIN Only)
- **Description:** Returns total department, categories, employees, department head, and asset manager count metrics.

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
- **Description:** Fetches specifications, uploader details, documents, manual transition history, and audit log action entries for a single asset. `allocations` contains the open allocation, if any, so the current holder is `allocations[0].employee`.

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

| Method | Endpoint | Roles | Description |
|---|---|---|---|
| `GET` | `/api/resources` | All | List bookable organizational resources |
| `GET` | `/api/resources/:id` | All | Get resource details and schedule |
| `POST` | `/api/resources` | `ADMIN`, `ASSET_MANAGER` | Create a new bookable resource |
| `PUT` | `/api/resources/:id` | `ADMIN`, `ASSET_MANAGER` | Update resource metadata or status |
| `GET` | `/api/bookings` | All | List resource bookings |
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
| `PATCH` | `/api/maintenance/:id` | Move a ticket to its next status. Accepts `technicianId`, `resolutionNotes` and `rejectedReason`; skipped or backward steps are rejected |
| `PATCH` | `/api/maintenance/:id/approve` | Approve a pending ticket |
| `PATCH` | `/api/maintenance/:id/reject` | Reject a pending ticket |
| `PATCH` | `/api/maintenance/:id/assign-technician` | Assign a technician |
| `PATCH` | `/api/maintenance/:id/start` | Mark work in progress |
| `PATCH` | `/api/maintenance/:id/resolve` | Resolve ticket with resolution notes |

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
| `GET` | `/api/audit-cycles/:id/report` | Generate discrepancy report for a cycle |

---

## 🔔 Notifications, Activity Logs & Health
Base paths: `/api/notifications`, `/api/activity`, `/health`

| Method | Endpoint | Access | Description |
|---|---|---|---|
| `GET` | `/api/notifications` | Protected | List current user's notifications |
| `PATCH` | `/api/notifications/read-all` | Protected | Mark all notifications as read |
| `PATCH` | `/api/notifications/:id/read` | Protected | Mark a single notification as read |
| `DELETE` | `/api/notifications/:id` | Protected | Delete a notification |
| `GET` | `/api/activity` | Protected (`ADMIN`) | List system-wide activity logs |
| `GET` | `/api/activity/:id` | Protected (`ADMIN`) | Get detailed activity log entry with old/new JSON diffs |
| `GET` | `/health` | Public | Health check returning server uptime |

