-- Used only in the separate demo database. In the main database these tables stay empty.
CREATE TABLE "demo_sessions" (
    "id" TEXT NOT NULL,
    "visitor" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "managerId" TEXT NOT NULL,
    "changes" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "endedAt" TIMESTAMP(3),

    CONSTRAINT "demo_sessions_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "demo_sessions_createdAt_idx" ON "demo_sessions"("createdAt");

CREATE TABLE "demo_state" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "resetAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "demo_state_pkey" PRIMARY KEY ("id")
);
