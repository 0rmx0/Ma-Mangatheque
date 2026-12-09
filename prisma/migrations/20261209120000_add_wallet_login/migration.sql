-- AlterTable
ALTER TABLE "User" ADD COLUMN     "walletAddress" TEXT,
ALTER COLUMN "passwordHash" DROP NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "User_walletAddress_key" ON "User"("walletAddress");
