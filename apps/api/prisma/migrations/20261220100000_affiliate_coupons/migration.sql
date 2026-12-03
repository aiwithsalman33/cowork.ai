-- Affiliate coupons and signup attribution (UTM). Additive only: new table, nullable columns, indexes.

-- AlterTable
ALTER TABLE "Payment" ADD COLUMN     "couponCode" TEXT,
ADD COLUMN     "couponId" TEXT,
ADD COLUMN     "discountPercent" INTEGER,
ADD COLUMN     "listPriceInr" INTEGER;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "signupCouponId" TEXT,
ADD COLUMN     "signupReferrer" TEXT,
ADD COLUMN     "utmCampaign" TEXT,
ADD COLUMN     "utmContent" TEXT,
ADD COLUMN     "utmMedium" TEXT,
ADD COLUMN     "utmSource" TEXT,
ADD COLUMN     "utmTerm" TEXT;

-- CreateTable
CREATE TABLE "Coupon" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "percentOff" INTEGER NOT NULL,
    "affiliateName" TEXT NOT NULL,
    "note" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "maxRedemptions" INTEGER,
    "expiresAt" TIMESTAMP(3),
    "plans" "Plan"[] DEFAULT ARRAY[]::"Plan"[],
    "oncePerUser" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Coupon_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Coupon_code_key" ON "Coupon"("code");

-- CreateIndex
CREATE INDEX "Coupon_createdAt_idx" ON "Coupon"("createdAt");

-- CreateIndex
CREATE INDEX "Payment_couponId_status_idx" ON "Payment"("couponId", "status");

-- CreateIndex
CREATE INDEX "User_utmSource_idx" ON "User"("utmSource");

-- CreateIndex
CREATE INDEX "User_signupCouponId_idx" ON "User"("signupCouponId");

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_signupCouponId_fkey" FOREIGN KEY ("signupCouponId") REFERENCES "Coupon"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_couponId_fkey" FOREIGN KEY ("couponId") REFERENCES "Coupon"("id") ON DELETE SET NULL ON UPDATE CASCADE;
