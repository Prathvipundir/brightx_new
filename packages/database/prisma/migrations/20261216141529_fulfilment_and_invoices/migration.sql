-- CreateEnum
CREATE TYPE "InvoiceType" AS ENUM ('TAX_INVOICE', 'CREDIT_NOTE');

-- AlterEnum
ALTER TYPE "OrderStatus" ADD VALUE 'PARTIALLY_SHIPPED';

-- AlterTable
ALTER TABLE "order_items" ADD COLUMN     "shipped_quantity" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "shipment_items" (
    "id" UUID NOT NULL,
    "shipment_id" UUID NOT NULL,
    "order_item_id" UUID NOT NULL,
    "quantity" INTEGER NOT NULL,

    CONSTRAINT "shipment_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invoices" (
    "id" UUID NOT NULL,
    "number" VARCHAR(40) NOT NULL,
    "type" "InvoiceType" NOT NULL DEFAULT 'TAX_INVOICE',
    "order_id" UUID NOT NULL,
    "refund_id" UUID,
    "seller_name" VARCHAR(160) NOT NULL,
    "seller_gstin" VARCHAR(15) NOT NULL,
    "seller_address" VARCHAR(300) NOT NULL,
    "seller_state" VARCHAR(80) NOT NULL,
    "buyer_name" VARCHAR(120) NOT NULL,
    "buyer_address" JSONB NOT NULL,
    "place_of_supply" VARCHAR(80) NOT NULL,
    "lines" JSONB NOT NULL,
    "taxable_total" INTEGER NOT NULL,
    "cgst_total" INTEGER NOT NULL,
    "sgst_total" INTEGER NOT NULL,
    "igst_total" INTEGER NOT NULL,
    "charges_total" INTEGER NOT NULL,
    "grand_total" INTEGER NOT NULL,
    "issued_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "invoices_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "shipment_items_shipment_id_order_item_id_key" ON "shipment_items"("shipment_id", "order_item_id");

-- CreateIndex
CREATE UNIQUE INDEX "invoices_number_key" ON "invoices"("number");

-- CreateIndex
CREATE UNIQUE INDEX "invoices_refund_id_key" ON "invoices"("refund_id");

-- CreateIndex
CREATE INDEX "invoices_order_id_idx" ON "invoices"("order_id");

-- CreateIndex
CREATE INDEX "invoices_issued_at_idx" ON "invoices"("issued_at");

-- AddForeignKey
ALTER TABLE "shipment_items" ADD CONSTRAINT "shipment_items_shipment_id_fkey" FOREIGN KEY ("shipment_id") REFERENCES "shipments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shipment_items" ADD CONSTRAINT "shipment_items_order_item_id_fkey" FOREIGN KEY ("order_item_id") REFERENCES "order_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_refund_id_fkey" FOREIGN KEY ("refund_id") REFERENCES "refunds"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Shipped units can never exceed ordered units.
ALTER TABLE "order_items"
  ADD CONSTRAINT "order_items_shipped_valid" CHECK ("shipped_quantity" >= 0 AND "shipped_quantity" <= "quantity");
ALTER TABLE "shipment_items"
  ADD CONSTRAINT "shipment_items_quantity_positive" CHECK ("quantity" > 0);
