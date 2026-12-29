-- CreateTable
CREATE TABLE "reminder" (
    "userId" TEXT NOT NULL,
    "id" TEXT NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL,
    "due" TIMESTAMPTZ(3),
    "text" TEXT,

    CONSTRAINT "reminder_pkey" PRIMARY KEY ("userId","id")
);

-- CreateTable
CREATE TABLE "push_device" (
    "sessionId" TEXT NOT NULL,
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,

    CONSTRAINT "push_device_pkey" PRIMARY KEY ("sessionId")
);

-- CreateIndex
CREATE INDEX "reminder_due_idx" ON "reminder"("due");

-- CreateIndex
CREATE UNIQUE INDEX "push_device_endpoint_key" ON "push_device"("endpoint");

-- AddForeignKey
ALTER TABLE "reminder" ADD CONSTRAINT "reminder_userId_fkey" FOREIGN KEY ("userId") REFERENCES "vault"("userId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "push_device" ADD CONSTRAINT "push_device_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "session"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Supabase has a public data API. Without rules, this closes the tables to it.
ALTER TABLE "reminder" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "push_device" ENABLE ROW LEVEL SECURITY;
