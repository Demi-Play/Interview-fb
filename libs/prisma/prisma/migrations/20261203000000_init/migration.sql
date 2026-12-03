CREATE TABLE "Sport" (
    "id" SERIAL NOT NULL,
    "fonbetId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "alias" TEXT,
    "sortOrder" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Sport_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Tournament" (
    "id" SERIAL NOT NULL,
    "fonbetId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "parentId" INTEGER,
    "sportId" INTEGER NOT NULL,
    "regionId" INTEGER,
    "tournamentInfoId" INTEGER,
    "sportCategoryId" INTEGER,
    "geoCategoryId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Tournament_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Team" (
    "id" SERIAL NOT NULL,
    "fonbetId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "short" TEXT,
    "short2" TEXT,
    "regionId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Team_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Event" (
    "id" SERIAL NOT NULL,
    "fonbetId" INTEGER NOT NULL,
    "sportId" INTEGER NOT NULL,
    "team1Id" INTEGER NOT NULL,
    "team2Id" INTEGER NOT NULL,
    "tournamentId" INTEGER,
    "startTime" TIMESTAMP(3) NOT NULL,
    "startTimeIso" TEXT,
    "place" TEXT,
    "name" TEXT,
    "priority" INTEGER,
    "status" TEXT NOT NULL,
    "blocked" BOOLEAN NOT NULL DEFAULT false,
    "level" INTEGER,
    "sortOrder" TEXT,
    "applicability" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Event_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Factor" (
    "id" SERIAL NOT NULL,
    "fonbetId" INTEGER NOT NULL,
    "eventId" INTEGER NOT NULL,
    "value" DOUBLE PRECISION NOT NULL,
    "handicap" DOUBLE PRECISION,
    "point" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Factor_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "SyncLog" (
    "id" SERIAL NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),
    "eventsAdded" INTEGER NOT NULL DEFAULT 0,
    "eventsUpdated" INTEGER NOT NULL DEFAULT 0,
    "factorsAdded" INTEGER NOT NULL DEFAULT 0,
    "factorsUpdated" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL,
    "errorMessage" TEXT,

    CONSTRAINT "SyncLog_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "LineChange" (
    "id" SERIAL NOT NULL,
    "eventFonbetId" INTEGER,
    "type" TEXT NOT NULL,
    "field" TEXT,
    "oldValue" JSONB,
    "newValue" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LineChange_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Sport_fonbetId_key" ON "Sport"("fonbetId");
CREATE UNIQUE INDEX "Tournament_fonbetId_key" ON "Tournament"("fonbetId");
CREATE UNIQUE INDEX "Team_fonbetId_key" ON "Team"("fonbetId");
CREATE UNIQUE INDEX "Event_fonbetId_key" ON "Event"("fonbetId");
CREATE INDEX "Event_fonbetId_idx" ON "Event"("fonbetId");
CREATE INDEX "Event_status_idx" ON "Event"("status");
CREATE INDEX "Event_sportId_idx" ON "Event"("sportId");
CREATE INDEX "Factor_eventId_idx" ON "Factor"("eventId");
CREATE INDEX "Factor_fonbetId_eventId_idx" ON "Factor"("fonbetId", "eventId");
CREATE INDEX "SyncLog_startedAt_idx" ON "SyncLog"("startedAt");
CREATE INDEX "LineChange_eventFonbetId_idx" ON "LineChange"("eventFonbetId");
CREATE INDEX "LineChange_type_idx" ON "LineChange"("type");
CREATE INDEX "LineChange_createdAt_idx" ON "LineChange"("createdAt");

ALTER TABLE "Tournament" ADD CONSTRAINT "Tournament_parentId_fkey"
    FOREIGN KEY ("parentId") REFERENCES "Tournament"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Tournament" ADD CONSTRAINT "Tournament_sportId_fkey"
    FOREIGN KEY ("sportId") REFERENCES "Sport"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Event" ADD CONSTRAINT "Event_sportId_fkey"
    FOREIGN KEY ("sportId") REFERENCES "Sport"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Event" ADD CONSTRAINT "Event_team1Id_fkey"
    FOREIGN KEY ("team1Id") REFERENCES "Team"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Event" ADD CONSTRAINT "Event_team2Id_fkey"
    FOREIGN KEY ("team2Id") REFERENCES "Team"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Event" ADD CONSTRAINT "Event_tournamentId_fkey"
    FOREIGN KEY ("tournamentId") REFERENCES "Tournament"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Factor" ADD CONSTRAINT "Factor_eventId_fkey"
    FOREIGN KEY ("eventId") REFERENCES "Event"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
