// One-time data migration: copies every row out of the live Supabase Postgres project
// into this backend's own Postgres database, preserving every existing UUID so foreign
// keys (products.user_id, team_members.member_user_id, etc.) stay valid without needing
// to be rewritten.
//
// auth.users becomes the new `users` table. Supabase's password hashes cannot be reused
// by a different auth system, so every migrated user gets must_reset_password=true and
// must go through POST /api/auth/password-reset/request on first login.
//
// Usage:
//   1. Fill in SUPABASE_DATABASE_URL in server/.env (Supabase dashboard -> Settings ->
//      Database -> Connection string -> URI; use the "connection pooling" string if the
//      direct one is refused, both work for this one-off script).
//   2. Make sure DATABASE_URL (this backend's own Postgres) has the schema already
//      applied: `npm run prisma:deploy` first.
//   3. npm run migrate-from-supabase
//
// Safe to re-run: tables with a preserved primary key (users, profiles, products,
// customers, transactions, ...) upsert on it. Tables with no stable id across runs
// (categories, suppliers, orders, notifications, expenses - all auto-increment, and
// orders/notifications/expenses have no natural key to match on either) clear their
// own slice first instead, so a re-run after a later table's failure redoes that
// table cleanly rather than duplicating it.

import 'dotenv/config';
import pg from 'pg';
import { prisma } from '../src/lib/prisma.js';

const { Client } = pg;

async function main() {
  if (!process.env.SUPABASE_DATABASE_URL || process.env.SUPABASE_DATABASE_URL.includes('xxxxxxxxxxxx')) {
    console.error('Set SUPABASE_DATABASE_URL in server/.env first (see the comment at the top of this file).');
    process.exit(1);
  }

  const source = new Client({ connectionString: process.env.SUPABASE_DATABASE_URL });
  await source.connect();
  console.log('Connected to source Supabase database.');

  try {
    await migrateUsers(source);
    await migrateProfiles(source);
    await migrateBusinessProfiles(source);
    await migrateTeamMembers(source);
    const categoryIdMap = await migrateCategories(source);
    const supplierIdMap = await migrateSuppliers(source);
    await migrateProducts(source, categoryIdMap, supplierIdMap);
    await migrateCustomers(source);
    await migrateTransactions(source);
    await migrateOrders(source, supplierIdMap);
    await migrateNotifications(source);
    await migrateExpenses(source);

    console.log('\nMigration complete.');
  } finally {
    await source.end();
    await prisma.$disconnect();
  }
}

async function migrateUsers(source) {
  const { rows } = await source.query(
    `SELECT id, email, raw_user_meta_data FROM auth.users`
  );
  for (const row of rows) {
    const meta = row.raw_user_meta_data || {};
    await prisma.user.upsert({
      where: { id: row.id },
      update: {},
      create: {
        id: row.id,
        email: row.email,
        passwordHash: null,
        mustResetPassword: true,
        name: meta.name ?? null,
        imageUrl: meta.imageUrl ?? null,
        countryCode: meta.countryCode ?? null,
        phoneNumber: meta.phoneNumber ?? null,
      },
    });
  }
  console.log(`users: ${rows.length}`);
}

async function migrateProfiles(source) {
  const { rows } = await source.query(`SELECT id, name, avatar_url FROM profiles`);
  for (const row of rows) {
    await prisma.profile.upsert({
      where: { id: row.id },
      update: { name: row.name, avatarUrl: row.avatar_url },
      create: { id: row.id, name: row.name, avatarUrl: row.avatar_url },
    });
  }
  console.log(`profiles: ${rows.length}`);
}

async function migrateBusinessProfiles(source) {
  const { rows } = await source.query(`SELECT owner_id, business_name, logo_url FROM business_profile`);
  for (const row of rows) {
    await prisma.businessProfile.upsert({
      where: { ownerId: row.owner_id },
      update: { businessName: row.business_name, logoUrl: row.logo_url },
      create: { ownerId: row.owner_id, businessName: row.business_name, logoUrl: row.logo_url },
    });
  }
  console.log(`business_profile: ${rows.length}`);
}

async function migrateTeamMembers(source) {
  const { rows } = await source.query(
    `SELECT id, owner_id, member_user_id, email, role, status, invited_at, joined_at FROM team_members`
  );
  for (const row of rows) {
    await prisma.teamMember.upsert({
      where: { id: row.id },
      update: {},
      create: {
        id: row.id,
        ownerId: row.owner_id,
        memberUserId: row.member_user_id,
        email: row.email,
        role: row.role,
        status: row.status,
        invitedAt: row.invited_at,
        joinedAt: row.joined_at,
      },
    });
  }
  console.log(`team_members: ${rows.length}`);
}

// Categories/suppliers get fresh auto-increment ids in the new DB (the old ones were
// never exposed as meaningful identifiers anywhere in the frontend), so a map from the
// old id to the new one is kept for products/orders to resolve their foreign keys against.
async function migrateCategories(source) {
  const { rows } = await source.query(`SELECT id, user_id, name FROM categories`);
  // No natural key to upsert on (fresh auto-increment ids every run) - clear this
  // table's own slice first so a re-run after a later table's failure doesn't
  // duplicate it. Safe: products/categories_product (which reference it) are
  // (re)populated later in this same run, against the fresh ids built below.
  await prisma.categoriesProduct.deleteMany({});
  await prisma.category.deleteMany({});
  const idMap = new Map();
  for (const row of rows) {
    const created = await prisma.category.create({ data: { userId: row.user_id, name: row.name } });
    // String(): pg returns categories.id (bigint) as a string but categories_product's
    // category_id (int) as a number - without normalizing, idMap.get() below would
    // silently miss on every row (different key types), dropping every category link.
    idMap.set(String(row.id), created.id);
  }
  console.log(`categories: ${rows.length}`);
  return idMap;
}

async function migrateSuppliers(source) {
  const { rows } = await source.query(
    `SELECT id, user_id, name, country_code, phone, email, address, notes FROM suppliers`
  );
  // Same reasoning as migrateCategories above.
  await prisma.supplierProduct.deleteMany({});
  await prisma.order.deleteMany({});
  await prisma.supplier.deleteMany({});
  const idMap = new Map();
  for (const row of rows) {
    const created = await prisma.supplier.create({
      data: {
        userId: row.user_id,
        name: row.name,
        countryCode: row.country_code,
        phone: row.phone,
        email: row.email,
        address: row.address,
        notes: row.notes,
      },
    });
    // Normalized the same way as migrateCategories above, for consistency (suppliers'
    // ids happen to be uuid-typed on both sides already, so this is a no-op here, but
    // keeps the same safe pattern rather than relying on that happening to be true).
    idMap.set(String(row.id), created.id);
  }
  console.log(`suppliers: ${rows.length}`);
  return idMap;
}

async function migrateProducts(source, categoryIdMap, supplierIdMap) {
  const { rows } = await source.query(
    `SELECT id, user_id, name, price, selling_price, stock, low_stock, image_url FROM products`
  );
  for (const row of rows) {
    await prisma.product.upsert({
      where: { id: row.id },
      update: {},
      create: {
        id: row.id,
        userId: row.user_id,
        name: row.name,
        price: row.price,
        sellingPrice: row.selling_price,
        stock: row.stock,
        // low_stock comes back as a string from the source table regardless of its
        // declared column type, so coerce rather than pass it through as-is.
        lowStock: row.low_stock != null ? parseInt(row.low_stock, 10) : 0,
        imageUrl: row.image_url,
      },
    });
  }
  console.log(`products: ${rows.length}`);

  const { rows: catLinks } = await source.query(`SELECT product_id, category_id FROM categories_product`);
  let catLinksWritten = 0;
  for (const link of catLinks) {
    const categoryId = categoryIdMap.get(String(link.category_id));
    if (!categoryId) {
      console.warn(`categories_product: no mapped category for category_id=${link.category_id} (product ${link.product_id}) - skipping`);
      continue;
    }
    await prisma.categoriesProduct.upsert({
      where: { productId_categoryId: { productId: link.product_id, categoryId } },
      update: {},
      create: { productId: link.product_id, categoryId },
    });
    catLinksWritten++;
  }
  console.log(`categories_product: ${catLinksWritten}/${catLinks.length}`);

  const { rows: supLinks } = await source.query(`SELECT product_id, supplier_id FROM supplier_product`);
  let supLinksWritten = 0;
  for (const link of supLinks) {
    const supplierId = supplierIdMap.get(String(link.supplier_id));
    if (!supplierId) {
      console.warn(`supplier_product: no mapped supplier for supplier_id=${link.supplier_id} (product ${link.product_id}) - skipping`);
      continue;
    }
    await prisma.supplierProduct.upsert({
      where: { productId_supplierId: { productId: link.product_id, supplierId } },
      update: {},
      create: { productId: link.product_id, supplierId },
    });
    supLinksWritten++;
  }
  console.log(`supplier_product: ${supLinksWritten}/${supLinks.length}`);
}

async function migrateCustomers(source) {
  const { rows } = await source.query(
    `SELECT id, user_id, name, country_code, phone, email, address, notes, created_at FROM customers`
  );
  for (const row of rows) {
    await prisma.customer.upsert({
      where: { id: row.id },
      update: {},
      create: {
        id: row.id,
        userId: row.user_id,
        name: row.name,
        countryCode: row.country_code,
        phone: row.phone,
        email: row.email,
        address: row.address,
        notes: row.notes,
        createdAt: row.created_at,
      },
    });
  }
  console.log(`customers: ${rows.length}`);
}

async function migrateTransactions(source) {
  const { rows } = await source.query(
    `SELECT id, transaction_type_id, user_id, customer_id, product_id, price_per_unit, quantity, reason, created_at FROM transactions`
  );
  for (const row of rows) {
    await prisma.transaction.upsert({
      where: { id: row.id },
      update: {},
      create: {
        id: row.id,
        transactionTypeId: row.transaction_type_id,
        userId: row.user_id,
        customerId: row.customer_id,
        productId: row.product_id,
        priceperUnit: row.price_per_unit,
        quantity: row.quantity,
        reason: row.reason,
        createdAt: row.created_at,
      },
    });
  }
  console.log(`transactions: ${rows.length}`);

  const { rows: items } = await source.query(
    `SELECT transaction_id, product_id, user_id, quantity, price_per_unit, subtotal, payment_method FROM transaction_items`
  );
  for (const item of items) {
    await prisma.transactionItem.create({
      data: {
        transactionId: item.transaction_id,
        productId: item.product_id,
        userId: item.user_id,
        quantity: item.quantity,
        pricePerUnit: item.price_per_unit,
        subtotal: item.subtotal,
        paymentMethod: item.payment_method,
      },
    });
  }
  console.log(`transaction_items: ${items.length}`);
}

async function migrateOrders(source, supplierIdMap) {
  const { rows } = await source.query(
    `SELECT product_id, user_id, supplier_id, quantity_ordered, quantity_received, unit_price,
            subtotal, total_cost, status, expected_arrival, actual_arrival, notes, created_at
     FROM orders`
  );
  // No natural key to upsert on - clear first so a re-run doesn't duplicate.
  await prisma.order.deleteMany({});
  for (const row of rows) {
    await prisma.order.create({
      data: {
        productId: row.product_id,
        userId: row.user_id,
        supplierId: row.supplier_id ? supplierIdMap.get(String(row.supplier_id)) ?? null : null,
        // Several integer columns in the source come back as strings regardless of
        // their declared column type (same issue as products.low_stock above).
        quantityOrdered: parseInt(row.quantity_ordered, 10),
        quantityReceived: row.quantity_received != null ? parseInt(row.quantity_received, 10) : 0,
        unitPrice: row.unit_price,
        subtotal: row.subtotal,
        totalCost: row.total_cost,
        status: row.status,
        expectedArrival: row.expected_arrival,
        actualArrival: row.actual_arrival,
        notes: row.notes,
        createdAt: row.created_at,
      },
    });
  }
  console.log(`orders: ${rows.length}`);
}

async function migrateNotifications(source) {
  const { rows } = await source.query(
    `SELECT user_id, product_id, message, type, sent, read, created_at FROM notifications`
  );
  // No natural key to upsert on - clear first so a re-run doesn't duplicate.
  await prisma.notification.deleteMany({});
  for (const row of rows) {
    await prisma.notification.create({
      data: {
        userId: row.user_id,
        productId: row.product_id,
        message: row.message,
        type: row.type,
        sent: row.sent,
        read: row.read,
        createdAt: row.created_at,
      },
    });
  }
  console.log(`notifications: ${rows.length}`);
}

async function migrateExpenses(source) {
  const exists = await source.query(
    `SELECT to_regclass('public.expenses') AS reg`
  );
  if (!exists.rows[0].reg) {
    console.log('expenses: table not found in source, skipping');
    return;
  }
  const { rows } = await source.query(`SELECT * FROM expenses`);
  // No natural key to upsert on - clear first so a re-run doesn't duplicate.
  await prisma.expense.deleteMany({});
  for (const row of rows) {
    await prisma.expense.create({
      data: {
        userId: row.user_id,
        category: row.category,
        amount: row.amount,
        description: row.description,
        expenseDate: row.expense_date ?? row.created_at,
        createdAt: row.created_at,
      },
    });
  }
  console.log(`expenses: ${rows.length}`);
}

main().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
