-- AlterTable
ALTER TABLE "Client" ADD COLUMN     "audience" TEXT,
ADD COLUMN     "checkinWeekday" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "editorialLines" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "kickoffAt" TIMESTAMP(3),
ADD COLUMN     "onboardingCallAt" TIMESTAMP(3),
ADD COLUMN     "onboardingRecord" JSONB,
ADD COLUMN     "plan15" JSONB,
ADD COLUMN     "postsPerWeek" INTEGER NOT NULL DEFAULT 3,
ADD COLUMN     "procedures" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "promptBase" TEXT,
ADD COLUMN     "referenceProfiles" JSONB,
ADD COLUMN     "scriptDeadlineDay" INTEGER NOT NULL DEFAULT 25,
ADD COLUMN     "scriptsPerMonth" INTEGER NOT NULL DEFAULT 8,
ADD COLUMN     "toneOfVoice" TEXT;

-- AlterTable
ALTER TABLE "Task" ADD COLUMN     "scriptId" TEXT;

-- AlterTable
ALTER TABLE "Lead" ADD COLUMN     "awareness" TEXT,
ADD COLUMN     "confirmations" JSONB,
ADD COLUMN     "contractMonths" INTEGER,
ADD COLUMN     "decisionMaker" BOOLEAN,
ADD COLUMN     "goal" TEXT,
ADD COLUMN     "icpFit" BOOLEAN,
ADD COLUMN     "lossType" TEXT,
ADD COLUMN     "mql" BOOLEAN,
ADD COLUMN     "painPoint" TEXT,
ADD COLUMN     "revenueRange" TEXT,
ADD COLUMN     "showUp" BOOLEAN,
ADD COLUMN     "spin" JSONB,
ADD COLUMN     "urgency" TEXT;

-- AlterTable
ALTER TABLE "Transaction" ADD COLUMN     "competence" TEXT,
ADD COLUMN     "costClass" TEXT;

-- CreateTable
CREATE TABLE "EditorialPeriod" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "month" TEXT NOT NULL,
    "title" TEXT,
    "scriptsTarget" INTEGER NOT NULL DEFAULT 8,
    "hasVideo" BOOLEAN NOT NULL DEFAULT true,
    "hasArt" BOOLEAN NOT NULL DEFAULT true,
    "scriptDeadline" DATE,
    "productionDeadline" DATE,
    "captureStatus" TEXT NOT NULL DEFAULT 'AGUARDANDO',
    "captureDate" DATE,
    "okOverride" BOOLEAN NOT NULL DEFAULT false,
    "briefing" TEXT,
    "calendarOk" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EditorialPeriod_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Script" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "month" TEXT NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'VIDEO',
    "format" TEXT,
    "editorialLine" TEXT,
    "title" TEXT,
    "content" TEXT,
    "caption" TEXT,
    "referenceUrl" TEXT,
    "driveUrl" TEXT,
    "coverUrl" TEXT,
    "asanaUrl" TEXT,
    "stage" TEXT NOT NULL DEFAULT 'ROTEIRIZACAO',
    "stageNote" TEXT,
    "scriptDeadline" DATE,
    "plannedDate" DATE,
    "postDate" DATE,
    "postTime" TEXT,
    "ownerId" TEXT,
    "order" INTEGER NOT NULL DEFAULT 0,
    "completedAt" TIMESTAMP(3),
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Script_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ScriptComment" (
    "id" TEXT NOT NULL,
    "scriptId" TEXT NOT NULL,
    "author" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ScriptComment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClientCheckin" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "weekOf" DATE NOT NULL,
    "sent" BOOLEAN NOT NULL DEFAULT false,
    "responded" BOOLEAN NOT NULL DEFAULT false,
    "numbersShared" BOOLEAN NOT NULL DEFAULT false,
    "done" TEXT,
    "working" TEXT,
    "notWorking" TEXT,
    "nextFocus" TEXT,
    "risk" TEXT,
    "valueScore" INTEGER,
    "expectationScore" INTEGER,
    "churnSignals" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "classification" TEXT,
    "action" TEXT,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ClientCheckin_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DailyKpi" (
    "id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "channel" TEXT NOT NULL,
    "spend" DOUBLE PRECISION,
    "leads" INTEGER,
    "mqls" INTEGER,
    "approaches" INTEGER,
    "replies" INTEGER,
    "connected" INTEGER,
    "scheduled" INTEGER,
    "held" INTEGER,
    "sales" INTEGER,
    "notes" TEXT,
    "createdBy" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DailyKpi_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Payable" (
    "id" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "costClass" TEXT NOT NULL DEFAULT 'ESSENCIAL',
    "amount" DECIMAL(12,2) NOT NULL,
    "dueDate" DATE NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ABERTO',
    "paidAt" TIMESTAMP(3),
    "recurring" BOOLEAN NOT NULL DEFAULT false,
    "accountId" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Payable_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "EditorialPeriod_clientId_month_key" ON "EditorialPeriod"("clientId", "month");

-- CreateIndex
CREATE INDEX "Script_clientId_month_idx" ON "Script"("clientId", "month");

-- CreateIndex
CREATE INDEX "Script_plannedDate_idx" ON "Script"("plannedDate");

-- CreateIndex
CREATE INDEX "Script_postDate_idx" ON "Script"("postDate");

-- CreateIndex
CREATE INDEX "Script_stage_idx" ON "Script"("stage");

-- CreateIndex
CREATE UNIQUE INDEX "ClientCheckin_clientId_weekOf_key" ON "ClientCheckin"("clientId", "weekOf");

-- CreateIndex
CREATE UNIQUE INDEX "DailyKpi_date_channel_key" ON "DailyKpi"("date", "channel");

-- CreateIndex
CREATE INDEX "Payable_status_dueDate_idx" ON "Payable"("status", "dueDate");

-- CreateIndex
CREATE INDEX "Task_scriptId_idx" ON "Task"("scriptId");

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_scriptId_fkey" FOREIGN KEY ("scriptId") REFERENCES "Script"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EditorialPeriod" ADD CONSTRAINT "EditorialPeriod_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Script" ADD CONSTRAINT "Script_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Script" ADD CONSTRAINT "Script_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "TeamMember"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ScriptComment" ADD CONSTRAINT "ScriptComment_scriptId_fkey" FOREIGN KEY ("scriptId") REFERENCES "Script"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientCheckin" ADD CONSTRAINT "ClientCheckin_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

