import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth);

// Matches view_products' shape (category_name/supplier_name denormalized onto each row)
// so the frontend's existing rendering code needs minimal changes.
function serializeProduct(product) {
  return {
    id: product.id,
    name: product.name,
    price: Number(product.price),
    selling_price: Number(product.sellingPrice),
    stock: product.stock,
    low_stock: product.lowStock,
    image_url: product.imageUrl,
    category_name: product.categories[0]?.category?.name ?? null,
    supplier_name: product.suppliers[0]?.supplier?.name ?? null,
  };
}

const include = {
  categories: { include: { category: true } },
  suppliers: { include: { supplier: true } },
};

router.get('/', async (req, res) => {
  const products = await prisma.product.findMany({
    where: { userId: req.auth.businessId },
    include,
    orderBy: { name: 'asc' },
  });
  res.json(products.map(serializeProduct));
});

router.get('/search', async (req, res) => {
  const q = String(req.query.q || '');
  const products = await prisma.product.findMany({
    where: {
      userId: req.auth.businessId,
      OR: [
        { name: { contains: q, mode: 'insensitive' } },
        { id: { contains: q, mode: 'insensitive' } },
      ],
    },
    include,
  });
  res.json(products.map(serializeProduct));
});

router.get('/:id', async (req, res) => {
  const product = await prisma.product.findFirst({
    where: { id: req.params.id, userId: req.auth.businessId },
    include,
  });
  if (!product) return res.status(404).json({ error: 'Product not found' });
  res.json(serializeProduct(product));
});

const productSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  price: z.number().nonnegative(),
  sellingPrice: z.number().nonnegative(),
  stock: z.number().int().nonnegative(),
  lowStock: z.number().int().nonnegative().default(0),
  imageUrl: z.string().optional().nullable(),
  category: z.string().optional().nullable(),
  supplier: z.string().optional().nullable(),
});

// Finds a category/supplier by name for this business, creating it if it doesn't exist
// yet - same "type a name, we'll make it if it's new" behavior as the current
// AddEditProductPage/ImportInventoryPage Autocomplete fields.
async function resolveCategoryId(name, businessId) {
  if (!name) return null;
  const existing = await prisma.category.findFirst({ where: { name, userId: businessId } });
  if (existing) return existing.id;
  const created = await prisma.category.create({ data: { name, userId: businessId } });
  return created.id;
}

async function resolveSupplierId(name, businessId) {
  if (!name) return null;
  const existing = await prisma.supplier.findFirst({ where: { name, userId: businessId } });
  if (existing) return existing.id;
  const created = await prisma.supplier.create({ data: { name, userId: businessId } });
  return created.id;
}

router.post('/', async (req, res) => {
  const parsed = productSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0].message });
  }
  const { id, name, price, sellingPrice, stock, lowStock, imageUrl, category, supplier } = parsed.data;
  const businessId = req.auth.businessId;

  const already = await prisma.product.findFirst({ where: { id, userId: businessId } });
  if (already) {
    return res.status(409).json({ error: `A product with ID "${id}" already exists` });
  }

  const [categoryId, supplierId] = await Promise.all([
    resolveCategoryId(category, businessId),
    resolveSupplierId(supplier, businessId),
  ]);

  const product = await prisma.product.create({
    data: {
      id,
      name,
      price,
      sellingPrice,
      stock,
      lowStock,
      imageUrl,
      userId: businessId,
      ...(categoryId && { categories: { create: { categoryId } } }),
      ...(supplierId && { suppliers: { create: { supplierId } } }),
    },
    include,
  });
  res.status(201).json(serializeProduct(product));
});

router.put('/:id', async (req, res) => {
  const parsed = productSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0].message });
  }
  const businessId = req.auth.businessId;
  const existing = await prisma.product.findFirst({ where: { id: req.params.id, userId: businessId } });
  if (!existing) return res.status(404).json({ error: 'Product not found' });

  const { name, price, sellingPrice, stock, lowStock, imageUrl, category, supplier } = parsed.data;

  if (category !== undefined) {
    const categoryId = await resolveCategoryId(category, businessId);
    await prisma.categoriesProduct.deleteMany({ where: { productId: existing.id } });
    if (categoryId) {
      await prisma.categoriesProduct.create({ data: { productId: existing.id, categoryId } });
    }
  }
  if (supplier !== undefined) {
    const supplierId = await resolveSupplierId(supplier, businessId);
    await prisma.supplierProduct.deleteMany({ where: { productId: existing.id } });
    if (supplierId) {
      await prisma.supplierProduct.create({ data: { productId: existing.id, supplierId } });
    }
  }

  const product = await prisma.product.update({
    where: { id: existing.id },
    data: { name, price, sellingPrice, stock, lowStock, imageUrl },
    include,
  });
  res.json(serializeProduct(product));
});

router.delete('/:id', async (req, res) => {
  await prisma.product.deleteMany({ where: { id: req.params.id, userId: req.auth.businessId } });
  res.status(204).end();
});

export default router;
