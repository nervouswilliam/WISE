import { Router } from 'express';
import { prisma } from '../lib/prisma.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth);

// Anyone can read anyone's profile (name/picture are shown across a business's team),
// same openness the old Supabase RLS policy allowed. ?ids=a,b,c for a batch lookup.
router.get('/', async (req, res) => {
  const ids = String(req.query.ids || '').split(',').filter(Boolean);
  if (ids.length === 0) return res.json([]);
  const profiles = await prisma.profile.findMany({ where: { id: { in: ids } } });
  res.json(profiles.map((p) => ({ id: p.id, name: p.name, avatar_url: p.avatarUrl })));
});

// Only the caller's own identity can write their own profile - never a passed id.
router.put('/me', async (req, res) => {
  const { name, avatarUrl } = req.body;
  await prisma.profile.upsert({
    where: { id: req.user.id },
    update: { name, avatarUrl },
    create: { id: req.user.id, name, avatarUrl },
  });
  res.json({ message: 'Profile updated' });
});

export default router;
