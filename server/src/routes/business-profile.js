import { Router } from 'express';
import { prisma } from '../lib/prisma.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth);

function serialize(profile) {
  if (!profile) return null;
  return { owner_id: profile.ownerId, business_name: profile.businessName, logo_url: profile.logoUrl };
}

// Scoped to the resolved business (owner id), not the caller's own id, so staff see
// their owner's branding too - same as every other business-scoped route.
router.get('/', async (req, res) => {
  const profile = await prisma.businessProfile.findUnique({ where: { ownerId: req.auth.businessId } });
  res.json(serialize(profile));
});

router.put('/', async (req, res) => {
  const { businessName, logoUrl } = req.body;
  const profile = await prisma.businessProfile.upsert({
    where: { ownerId: req.auth.businessId },
    update: { businessName, logoUrl },
    create: { ownerId: req.auth.businessId, businessName, logoUrl },
  });
  res.json(serialize(profile));
});

export default router;
