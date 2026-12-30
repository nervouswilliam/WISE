import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth);

router.get('/', async (req, res) => {
  const categories = await prisma.category.findMany({
    where: { userId: req.auth.businessId },
    orderBy: { name: 'asc' },
  });
  res.json(categories);
});

const createSchema = z.object({ name: z.string().min(1) });

router.post('/', async (req, res) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'A category name is required' });
  }
  const category = await prisma.category.create({
    data: { name: parsed.data.name, userId: req.auth.businessId },
  });
  res.status(201).json(category);
});

export default router;
