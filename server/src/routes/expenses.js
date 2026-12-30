import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth);

function serialize(e) {
  return {
    id: e.id,
    category: e.category,
    amount: Number(e.amount),
    description: e.description,
    expense_date: e.expenseDate,
    created_at: e.createdAt,
  };
}

router.get('/', async (req, res) => {
  const expenses = await prisma.expense.findMany({
    where: { userId: req.auth.businessId },
    orderBy: { expenseDate: 'desc' },
  });
  res.json(expenses.map(serialize));
});

const expenseSchema = z.object({
  category: z.string().min(1),
  amount: z.number().nonnegative(),
  description: z.string().optional().nullable(),
  expenseDate: z.coerce.date(),
});

router.post('/', async (req, res) => {
  const parsed = expenseSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0].message });
  }
  const expense = await prisma.expense.create({ data: { ...parsed.data, userId: req.auth.businessId } });
  res.status(201).json(serialize(expense));
});

router.put('/:id', async (req, res) => {
  const parsed = expenseSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0].message });
  }
  const existing = await prisma.expense.findFirst({
    where: { id: Number(req.params.id), userId: req.auth.businessId },
  });
  if (!existing) return res.status(404).json({ error: 'Expense not found' });
  const expense = await prisma.expense.update({ where: { id: existing.id }, data: parsed.data });
  res.json(serialize(expense));
});

router.delete('/:id', async (req, res) => {
  await prisma.expense.deleteMany({ where: { id: Number(req.params.id), userId: req.auth.businessId } });
  res.status(204).end();
});

export default router;
