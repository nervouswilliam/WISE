import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth);

// Matches view_transaction's shape (total_amount is the sum of this transaction's line
// items, since there's no stored total column - same denormalization the view did).
function serializeTransaction(t) {
  return {
    transaction_id: t.id,
    total_amount: t.items.reduce((sum, item) => sum + Number(item.subtotal), 0),
    transaction_type: t.transactionTypeId === 1 ? 'sale' : 'other',
    created_at: t.createdAt,
  };
}

function periodStart(period) {
  const now = new Date();
  const start = new Date();
  switch (period) {
    case 'daily':
      start.setHours(0, 0, 0, 0);
      return start;
    case 'weekly':
      start.setDate(now.getDate() - 7);
      return start;
    case 'monthly':
      start.setMonth(now.getMonth() - 1);
      return start;
    case 'quarterly':
      start.setMonth(now.getMonth() - 3);
      return start;
    case 'yearly':
      start.setFullYear(now.getFullYear() - 1);
      return start;
    default:
      return null; // 'all'
  }
}

// ?period=daily|weekly|monthly|quarterly|yearly|all (default all), ?type=sale to filter to
// transaction_type_id=1, ?order=asc|desc (default desc) - covers both
// getTransactionsByPeriod (period, desc) and getSalesTransactions (type=sale, asc).
router.get('/', async (req, res) => {
  const start = periodStart(req.query.period);
  const type = req.query.type;
  const order = req.query.order === 'asc' ? 'asc' : 'desc';

  const transactions = await prisma.transaction.findMany({
    where: {
      userId: req.auth.businessId,
      ...(start && { createdAt: { gte: start, lte: new Date() } }),
      ...(type === 'sale' && { transactionTypeId: 1 }),
    },
    include: { items: true },
    orderBy: { createdAt: order },
  });
  res.json(transactions.map(serializeTransaction));
});

// Matches view_transaction_item's shape - user_id/created_at are denormalized from the
// parent transaction onto every item row, same as the view did, since ReportDetailPage
// reads them off transactionDetails[0] rather than a separate transaction header fetch.
function serializeItem(item) {
  return {
    transaction_id: item.transactionId,
    user_id: item.userId,
    product_id: item.productId,
    product_name: item.product?.name ?? null,
    quantity: item.quantity,
    price_per_unit: Number(item.pricePerUnit),
    subtotal: Number(item.subtotal),
    payment_method: item.paymentMethod,
    created_at: item.transaction.createdAt,
  };
}

router.get('/items', async (req, res) => {
  const items = await prisma.transactionItem.findMany({
    where: { userId: req.auth.businessId },
    include: { product: true, transaction: true },
  });
  res.json(items.map(serializeItem));
});

router.get('/:id/items', async (req, res) => {
  const items = await prisma.transactionItem.findMany({
    where: { userId: req.auth.businessId, transactionId: req.params.id },
    include: { product: true, transaction: true },
  });
  res.json(items.map(serializeItem));
});

const saleItemSchema = z.object({
  product_id: z.string().min(1),
  quantity: z.number().int().positive(),
  price_per_unit: z.number().nonnegative(),
});

const completeSaleSchema = z.object({
  items: z.array(saleItemSchema).min(1),
  payment_method: z.string().optional().nullable(),
  customer_id: z.string().optional().nullable(),
});

// Replaces the complete_sale Postgres RPC: creates the sale transaction + its line
// items, decrements stock per item, and raises a low-stock notification for anything
// that drops to/below its threshold - all in one DB transaction, same atomicity the RPC
// gave for free. Optionally links the sale to a customer (an extra step the old RPC call
// site did as a separate request after the fact; folding it in here removes that
// window where a sale could succeed but fail to record who bought it).
router.post('/complete-sale', async (req, res) => {
  const parsed = completeSaleSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0].message });
  }
  const { items, payment_method, customer_id } = parsed.data;
  const businessId = req.auth.businessId;

  const products = await prisma.product.findMany({
    where: { id: { in: items.map((i) => i.product_id) }, userId: businessId },
  });
  const productById = Object.fromEntries(products.map((p) => [p.id, p]));
  for (const item of items) {
    if (!productById[item.product_id]) {
      return res.status(400).json({ error: `Product ${item.product_id} not found` });
    }
  }

  const transactionId = await prisma.$transaction(async (tx) => {
    const transaction = await tx.transaction.create({
      data: {
        userId: businessId,
        transactionTypeId: 1,
        customerId: customer_id ?? null,
      },
    });

    for (const item of items) {
      await tx.transactionItem.create({
        data: {
          transactionId: transaction.id,
          productId: item.product_id,
          userId: businessId,
          quantity: item.quantity,
          pricePerUnit: item.price_per_unit,
          subtotal: item.quantity * item.price_per_unit,
          paymentMethod: payment_method ?? null,
        },
      });

      const product = productById[item.product_id];
      const newStock = product.stock - item.quantity;
      await tx.product.update({ where: { id: product.id }, data: { stock: newStock } });

      if (newStock <= product.lowStock) {
        await tx.notification.create({
          data: {
            userId: businessId,
            productId: product.id,
            message: `${product.name} is low on stock (${newStock} left).`,
            type: 'low_stock',
          },
        });
      }
    }

    return transaction.id;
  });

  res.status(201).json({ id: transactionId });
});

const historicalTransactionSchema = z.object({
  created_at: z.coerce.date(),
});
const historicalItemSchema = z.object({
  product_id: z.string().min(1),
  quantity: z.number().int().positive(),
  price_per_unit: z.number().nonnegative(),
  subtotal: z.number().nonnegative(),
  payment_method: z.string().optional().nullable(),
});

// Backfills a past sale (ImportSalesHistoryPage) with a caller-supplied date - doesn't
// touch current stock, since historical imports describe sales that already happened
// and whose stock effect is assumed already reflected in the product's current count.
router.post('/historical-sale', async (req, res) => {
  const txParsed = historicalTransactionSchema.safeParse(req.body.transaction);
  const itemParsed = historicalItemSchema.safeParse(req.body.item);
  if (!txParsed.success || !itemParsed.success) {
    return res.status(400).json({ error: (txParsed.error || itemParsed.error).issues[0].message });
  }
  const businessId = req.auth.businessId;

  const transaction = await prisma.transaction.create({
    data: { userId: businessId, transactionTypeId: 1, createdAt: txParsed.data.created_at },
  });
  await prisma.transactionItem.create({
    data: { transactionId: transaction.id, userId: businessId, ...itemParsed.data },
  });
  res.status(201).json({ id: transaction.id });
});

export default router;
