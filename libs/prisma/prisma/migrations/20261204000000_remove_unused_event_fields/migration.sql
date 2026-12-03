DROP INDEX "Event_fonbetId_idx";

ALTER TABLE "Event"
    DROP COLUMN "startTimeIso",
    DROP COLUMN "place",
    DROP COLUMN "name",
    DROP COLUMN "priority",
    DROP COLUMN "level",
    DROP COLUMN "sortOrder",
    DROP COLUMN "applicability";
