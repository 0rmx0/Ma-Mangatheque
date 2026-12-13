-- CreateEnum
CREATE TYPE "VolumeEdition" AS ENUM ('VF', 'VO');

-- AlterTable
ALTER TABLE "Series" ADD COLUMN     "totalVolumesVo" INTEGER;

-- AlterTable
ALTER TABLE "Volume" ADD COLUMN     "edition" "VolumeEdition" NOT NULL DEFAULT 'VF';

