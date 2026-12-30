import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { requireAuth, requireArea } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth, requireArea('suppliers'));

// snake_case to match the frontend's existing Supabase-era field names (see
// products.js's serializeProduct for the same pattern).
function serializeSupplier(supplier) {
  return {
    id: supplier.id,
    name: supplier.name,
    country_code: supplier.countryCode,
    phone: supplier.phone,
    email: supplier.email,
    address: supplier.address,
    notes: supplier.notes,
  };
}

router.get('/', async (req, res) => {
  const suppliers = await prisma.supplier.findMany({
    where: { userId: req.auth.businessId },
    orderBy: { name: 'asc' },
  });
  res.json(suppliers.map(serializeSupplier));
});

router.get('/:id', async (req, res) => {
  const supplier = await prisma.supplier.findFirst({
    where: { id: Number(req.params.id), userId: req.auth.businessId },
  });
  if (!supplier) return res.status(404).json({ error: 'Supplier not found' });
  res.json(serializeSupplier(supplier));
});

const supplierSchema = z.object({
  name: z.string().min(1),
  countryCode: z.string().optional().nullable(),
  phone: z.string().optional().nullable(),
  email: z.string().optional().nullable(),
  address: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
});

router.post('/', async (req, res) => {
  const parsed = supplierSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0].message });
  }
  const supplier = await prisma.supplier.create({
    data: { ...parsed.data, userId: req.auth.businessId },
  });
  res.status(201).json(serializeSupplier(supplier));
});

router.put('/:id', async (req, res) => {
  const parsed = supplierSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0].message });
  }
  const { count } = await prisma.supplier.updateMany({
    where: { id: Number(req.params.id), userId: req.auth.businessId },
    data: parsed.data,
  });
  if (!count) return res.status(404).json({ error: 'Supplier not found' });
  res.json({ message: 'Supplier updated' });
});

router.delete('/:id', async (req, res) => {
  await prisma.supplier.deleteMany({
    where: { id: Number(req.params.id), userId: req.auth.businessId },
  });
  res.status(204).end();
});

export default router;
