-- Dodo Payments (additive only: nothing is dropped; existing rows keep reading as the previous provider)
ALTER TABLE "Payment" ADD COLUMN "provider" TEXT NOT NULL DEFAULT 'cashfree',
ADD COLUMN "providerPaymentId" TEXT,
ADD COLUMN "checkoutSessionId" TEXT,
ADD COLUMN "currency" TEXT NOT NULL DEFAULT 'INR',
ADD COLUMN "amountPaidMinor" INTEGER,
ADD COLUMN "taxMinor" INTEGER,
ADD COLUMN "refundedAt" TIMESTAMP(3);

CREATE INDEX "Payment_providerPaymentId_idx" ON "Payment"("providerPaymentId");
CREATE INDEX "Payment_status_createdAt_idx" ON "Payment"("status", "createdAt");
