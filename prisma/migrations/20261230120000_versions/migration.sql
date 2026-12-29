-- CreateTable
CREATE TABLE "record_version" (
    "userId" TEXT NOT NULL,
    "id" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "sealed" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "record_version_pkey" PRIMARY KEY ("userId","id","revision")
);

-- CreateIndex
CREATE INDEX "record_version_at_idx" ON "record_version"("at");

-- AddForeignKey
ALTER TABLE "record_version" ADD CONSTRAINT "record_version_userId_fkey" FOREIGN KEY ("userId") REFERENCES "vault"("userId") ON DELETE CASCADE ON UPDATE CASCADE;

-- Supabase has a public data API. Without rules, this closes the table to it.
ALTER TABLE "record_version" ENABLE ROW LEVEL SECURITY;
