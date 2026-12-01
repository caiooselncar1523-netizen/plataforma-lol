-- AlterTable
ALTER TABLE "MatchParticipant"
    ADD COLUMN "teamId" INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN "items" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    ADD COLUMN "keystoneId" INTEGER,
    ADD COLUMN "primaryStyleId" INTEGER,
    ADD COLUMN "secondaryStyleId" INTEGER,
    ADD COLUMN "summoner1Id" INTEGER,
    ADD COLUMN "summoner2Id" INTEGER;

-- CreateTable
CREATE TABLE "ChampionBuildStat" (
    "platform" TEXT NOT NULL,
    "patch" TEXT NOT NULL,
    "eloBucket" "EloBucket" NOT NULL,
    "championId" INTEGER NOT NULL,
    "role" "GameRole" NOT NULL,
    "kind" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "games" INTEGER NOT NULL,
    "wins" INTEGER NOT NULL,
    "computedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChampionBuildStat_pkey" PRIMARY KEY ("platform","patch","eloBucket","championId","role","kind","key")
);

-- CreateTable
CREATE TABLE "ChampionMatchupStat" (
    "platform" TEXT NOT NULL,
    "patch" TEXT NOT NULL,
    "eloBucket" "EloBucket" NOT NULL,
    "championId" INTEGER NOT NULL,
    "role" "GameRole" NOT NULL,
    "opponentId" INTEGER NOT NULL,
    "games" INTEGER NOT NULL,
    "wins" INTEGER NOT NULL,
    "computedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChampionMatchupStat_pkey" PRIMARY KEY ("platform","patch","eloBucket","championId","role","opponentId")
);

-- CreateIndex
CREATE INDEX "ChampionBuildStat_platform_patch_eloBucket_championId_role_kind_idx" ON "ChampionBuildStat"("platform", "patch", "eloBucket", "championId", "role", "kind");

-- CreateIndex
CREATE INDEX "ChampionMatchupStat_platform_patch_eloBucket_role_opponentId_idx" ON "ChampionMatchupStat"("platform", "patch", "eloBucket", "role", "opponentId");
