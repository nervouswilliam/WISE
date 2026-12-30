import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth);

const include = {
  product: { include: { categories: { include: { category: true } } } },
  supplier: true,
};

// Matches view_orders' shape (product_name/supplier_name/category_name denormalized,
// "order_id" instead of "id") so OrderPage/OrderDetailPage's existing rendering code
// needs no changes.
function serializeOrder(order) {
  return {
    order_id: order.id,
    product_id: order.productId,
    product_name: order.product?.name ?? null,
    category_name: order.product?.categories?.[0]?.category?.name ?? null,
    stock: order.product?.stock ?? null,
    supplier_id: order.supplierId,
    supplier_name: order.supplier?.name ?? null,
    quantity_ordered: order.quantityOrdered,
    quantity_received: order.quantityReceived,
    unit_price: Number(order.unitPrice),
    subtotal: Number(order.subtotal),
    total_cost: order.totalCost != null ? Number(order.totalCost) : null,
    status: order.status,
    expected_arrival: order.expectedArrival,
    actual_arrival: order.actualArrival,
    notes: order.notes,
    created_at: order.createdAt,
  };
}

router.get('/', async (req, res) => {
  const orders = await prisma.order.findMany({
    where: { userId: req.auth.businessId },
    include,
    orderBy: { createdAt: 'desc' },
  });
  res.json(orders.map(serializeOrder));
});

// Returns an array (matching view_orders' row-per-order shape the frontend expects to
// potentially have multiple rows for), even though there's always exactly one.
router.get('/:id', async (req, res) => {
  const order = await prisma.order.findFirst({
    where: { id: Number(req.params.id), userId: req.auth.businessId },
    include,
  });
  if (!order) return res.status(404).json({ error: 'Order not found' });
  res.json([serializeOrder(order)]);
});

const orderSchema = z.object({
  product_id: z.string().min(1),
  supplier_id: z.number().int().optional().nullable(),
  quantity_ordered: z.number().int().positive(),
  quantity_received: z.number().int().nonnegative().optional(),
  unit_price: z.number().nonnegative(),
  subtotal: z.number().nonnegative(),
  total_cost: z.number().nonnegative().optional().nullable(),
  status: z.enum(['Pending', 'Done', 'Cancelled']).optional(),
  expected_arrival: z.coerce.date().optional().nullable(),
  actual_arrival: z.coerce.date().optional().nullable(),
  notes: z.string().optional().nullable(),
});

router.post('/', async (req, res) => {
  const parsed = orderSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0].message });
  }
  const d = parsed.data;
  const order = await prisma.order.create({
    data: {
      userId: req.auth.businessId,
      productId: d.product_id,
      supplierId: d.supplier_id ?? null,
      quantityOrdered: d.quantity_ordered,
      quantityReceived: d.quantity_received ?? 0,
      unitPrice: d.unit_price,
      subtotal: d.subtotal,
      totalCost: d.total_cost ?? null,
      status: d.status ?? 'Pending',
      expectedArrival: d.expected_arrival ?? null,
      actualArrival: d.actual_arrival ?? null,
      notes: d.notes ?? null,
    },
    include,
  });
  res.status(201).json(serializeOrder(order));
});

router.put('/:id', async (req, res) => {
  const parsed = orderSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0].message });
  }
  const existing = await prisma.order.findFirst({
    where: { id: Number(req.params.id), userId: req.auth.businessId },
  });
  if (!existing) return res.status(404).json({ error: 'Order not found' });

  const d = parsed.data;
  const order = await prisma.order.update({
    where: { id: existing.id },
    data: {
      ...(d.supplier_id !== undefined && { supplierId: d.supplier_id }),
      ...(d.quantity_ordered !== undefined && { quantityOrdered: d.quantity_ordered }),
      ...(d.quantity_received !== undefined && { quantityReceived: d.quantity_received }),
      ...(d.unit_price !== undefined && { unitPrice: d.unit_price }),
      ...(d.subtotal !== undefined && { subtotal: d.subtotal }),
      ...(d.total_cost !== undefined && { totalCost: d.total_cost }),
      ...(d.status !== undefined && { status: d.status }),
      ...(d.expected_arrival !== undefined && { expectedArrival: d.expected_arrival }),
      ...(d.actual_arrival !== undefined && { actualArrival: d.actual_arrival }),
      ...(d.notes !== undefined && { notes: d.notes }),
    },
    include,
  });
  res.json(serializeOrder(order));
});

router.patch('/:id/cancel', async (req, res) => {
  const existing = await prisma.order.findFirst({
    where: { id: Number(req.params.id), userId: req.auth.businessId },
  });
  if (!existing) return res.status(404).json({ error: 'Order not found' });
  const order = await prisma.order.update({
    where: { id: existing.id },
    data: { status: 'Cancelled' },
    include,
  });
  res.json(serializeOrder(order));
});

export default router;
