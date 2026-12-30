import { Router } from 'express';
import { prisma } from '../lib/prisma.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth);

function serialize(n) {
  return {
    id: n.id,
    user_id: n.userId,
    product_id: n.productId,
    message: n.message,
    type: n.type,
    sent: n.sent,
    read: n.read,
    created_at: n.createdAt,
  };
}

// ?limit=N for the dashboard's "recent" bell dropdown; omitted for the full list page.
router.get('/', async (req, res) => {
  const limit = req.query.limit ? parseInt(req.query.limit, 10) : undefined;
  const notifications = await prisma.notification.findMany({
    where: { userId: req.auth.businessId },
    orderBy: { createdAt: 'desc' },
    ...(limit && { take: limit }),
  });
  res.json(notifications.map(serialize));
});

router.patch('/:id/read', async (req, res) => {
  await prisma.notification.updateMany({
    where: { id: Number(req.params.id), userId: req.auth.businessId },
    data: { read: true },
  });
  res.json({ message: 'Notification marked as read' });
});

router.delete('/:id', async (req, res) => {
  await prisma.notification.deleteMany({ where: { id: Number(req.params.id), userId: req.auth.businessId } });
  res.status(204).end();
});

export default router;
