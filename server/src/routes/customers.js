import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth);

function serialize(c) {
  return {
    id: c.id,
    name: c.name,
    country_code: c.countryCode,
    phone: c.phone,
    email: c.email,
    address: c.address,
    notes: c.notes,
    created_at: c.createdAt,
  };
}

router.get('/', async (req, res) => {
  const customers = await prisma.customer.findMany({
    where: { userId: req.auth.businessId },
    orderBy: { name: 'asc' },
  });
  res.json(customers.map(serialize));
});

router.get('/search', async (req, res) => {
  const q = String(req.query.q || '');
  const customers = await prisma.customer.findMany({
    where: {
      userId: req.auth.businessId,
      OR: [
        { name: { contains: q, mode: 'insensitive' } },
        { phone: { contains: q, mode: 'insensitive' } },
        { email: { contains: q, mode: 'insensitive' } },
      ],
    },
    orderBy: { name: 'asc' },
  });
  res.json(customers.map(serialize));
});

router.get('/:id', async (req, res) => {
  const customer = await prisma.customer.findFirst({
    where: { id: req.params.id, userId: req.auth.businessId },
  });
  if (!customer) return res.status(404).json({ error: 'Customer not found' });
  res.json(serialize(customer));
});

// Matches view_transaction's shape for the rows this customer's purchase history
// actually needs (transaction_id/total_amount/transaction_type/created_at) - total_amount
// is the sum of this transaction's line items, since there's no stored total column.
router.get('/:id/purchase-history', async (req, res) => {
  const customer = await prisma.customer.findFirst({
    where: { id: req.params.id, userId: req.auth.businessId },
  });
  if (!customer) return res.status(404).json({ error: 'Customer not found' });

  const transactions = await prisma.transaction.findMany({
    where: { customerId: customer.id, userId: req.auth.businessId },
    include: { items: true },
    orderBy: { createdAt: 'desc' },
  });
  res.json(
    transactions.map((t) => ({
      transaction_id: t.id,
      total_amount: t.items.reduce((sum, item) => sum + Number(item.subtotal), 0),
      transaction_type: t.transactionTypeId === 1 ? 'sale' : 'other',
      created_at: t.createdAt,
    }))
  );
});

const customerSchema = z.object({
  name: z.string().min(1),
  countryCode: z.string().optional().nullable(),
  phone: z.string().optional().nullable(),
  email: z.string().optional().nullable(),
  address: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
});

router.post('/', async (req, res) => {
  const parsed = customerSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0].message });
  }
  const customer = await prisma.customer.create({ data: { ...parsed.data, userId: req.auth.businessId } });
  res.status(201).json(serialize(customer));
});

router.put('/:id', async (req, res) => {
  const parsed = customerSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0].message });
  }
  const existing = await prisma.customer.findFirst({
    where: { id: req.params.id, userId: req.auth.businessId },
  });
  if (!existing) return res.status(404).json({ error: 'Customer not found' });
  const customer = await prisma.customer.update({ where: { id: existing.id }, data: parsed.data });
  res.json(serialize(customer));
});

router.delete('/:id', async (req, res) => {
  await prisma.customer.deleteMany({ where: { id: req.params.id, userId: req.auth.businessId } });
  res.status(204).end();
});

export default router;
