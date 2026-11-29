-- Features v2 Phase 4: flows engine (additive)
CREATE TYPE "FlowStatus" AS ENUM ('DRAFT', 'PUBLISHED');
CREATE TYPE "FlowTrigger" AS ENUM ('KEYWORD', 'FIRST_MESSAGE', 'MANUAL', 'ANY_MESSAGE');
CREATE TYPE "FlowRunStatus" AS ENUM ('ACTIVE', 'COMPLETED', 'HANDED_OFF', 'AI_HANDOFF', 'TIMED_OUT', 'PAUSED_BY_OWNER', 'CANCELLED', 'FAILED');

ALTER TABLE "Message" ADD COLUMN "flowRunId" TEXT;
ALTER TABLE "Message" ADD COLUMN "replyId" TEXT;
ALTER TABLE "Conversation" ADD COLUMN "aiPausedUntil" TIMESTAMP(3);

CREATE TABLE "Flow" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "status" "FlowStatus" NOT NULL DEFAULT 'DRAFT',
    "channelIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "triggerType" "FlowTrigger" NOT NULL DEFAULT 'KEYWORD',
    "triggerConfig" JSONB NOT NULL,
    "priority" INTEGER NOT NULL DEFAULT 100,
    "draft" JSONB NOT NULL,
    "published" JSONB,
    "publishedVersion" INTEGER NOT NULL DEFAULT 0,
    "publishedAt" TIMESTAMP(3),
    "fallbackPolicy" TEXT NOT NULL DEFAULT 'reprompt',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Flow_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "Flow_userId_enabled_idx" ON "Flow"("userId", "enabled");
ALTER TABLE "Flow" ADD CONSTRAINT "Flow_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "FlowRun" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "flowId" TEXT NOT NULL,
    "flowVersion" INTEGER NOT NULL,
    "graph" JSONB NOT NULL,
    "conversationId" TEXT NOT NULL,
    "contactId" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "status" "FlowRunStatus" NOT NULL DEFAULT 'ACTIVE',
    "currentNodeKey" TEXT,
    "vars" JSONB NOT NULL DEFAULT '{}',
    "repromptCount" INTEGER NOT NULL DEFAULT 0,
    "transitionSeq" INTEGER NOT NULL DEFAULT 0,
    "waiting" BOOLEAN NOT NULL DEFAULT false,
    "waitingSince" TIMESTAMP(3),
    "resumeAt" TIMESTAMP(3),
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMP(3),
    "endReason" TEXT,
    CONSTRAINT "FlowRun_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "FlowRun_userId_startedAt_idx" ON "FlowRun"("userId", "startedAt");
CREATE INDEX "FlowRun_flowId_startedAt_idx" ON "FlowRun"("flowId", "startedAt");
CREATE INDEX "FlowRun_conversationId_status_idx" ON "FlowRun"("conversationId", "status");
CREATE INDEX "FlowRun_status_resumeAt_idx" ON "FlowRun"("status", "resumeAt");
-- at most one ACTIVE run per conversation
CREATE UNIQUE INDEX "FlowRun_one_active_per_conversation" ON "FlowRun"("conversationId") WHERE "status" = 'ACTIVE';
ALTER TABLE "FlowRun" ADD CONSTRAINT "FlowRun_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FlowRun" ADD CONSTRAINT "FlowRun_flowId_fkey" FOREIGN KEY ("flowId") REFERENCES "Flow"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "FlowRunEvent" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "nodeKey" TEXT,
    "type" TEXT NOT NULL,
    "detail" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "FlowRunEvent_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "FlowRunEvent_runId_createdAt_idx" ON "FlowRunEvent"("runId", "createdAt");
ALTER TABLE "FlowRunEvent" ADD CONSTRAINT "FlowRunEvent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FlowRunEvent" ADD CONSTRAINT "FlowRunEvent_runId_fkey" FOREIGN KEY ("runId") REFERENCES "FlowRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;
