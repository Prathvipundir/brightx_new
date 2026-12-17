-- AlterTable
ALTER TABLE "coupons" ADD COLUMN     "customer_id" UUID;

-- AlterTable
ALTER TABLE "products" ADD COLUMN     "price_max" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "price_min" INTEGER NOT NULL DEFAULT 0;

-- CreateIndex
CREATE INDEX "products_status_price_min_idx" ON "products"("status", "price_min");

-- AddForeignKey
ALTER TABLE "coupons" ADD CONSTRAINT "coupons_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE ON UPDATE CASCADE;
