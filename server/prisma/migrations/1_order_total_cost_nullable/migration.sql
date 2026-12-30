-- Real source data has orders with no total_cost yet (e.g. not fully received), which
-- the original schema reconstruction didn't anticipate - discovered when migrating
-- actual data, not just a design preference.
ALTER TABLE "orders" ALTER COLUMN "total_cost" DROP NOT NULL;
