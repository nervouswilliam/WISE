import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth);

// Name/picture live in profiles (the shared source of truth), keyed by member_user_id,
// not on team_members itself - same denormalization teamService.js used to do client-side.
function serializeMember(member, profileById) {
  const profile = member.memberUserId ? profileById[member.memberUserId] : null;
  return {
    id: member.id,
    owner_id: member.ownerId,
    member_user_id: member.memberUserId,
    email: member.email,
    role: member.role,
    status: member.status,
    invited_at: member.invitedAt,
    joined_at: member.joinedAt,
    name: profile?.name ?? null,
    avatar_url: profile?.avatarUrl ?? null,
  };
}

router.get('/', async (req, res) => {
  const members = await prisma.teamMember.findMany({
    where: { ownerId: req.auth.businessId },
    orderBy: { invitedAt: 'desc' },
  });
  const memberIds = members.map((m) => m.memberUserId).filter(Boolean);
  const profiles = await prisma.profile.findMany({ where: { id: { in: memberIds } } });
  const profileById = Object.fromEntries(profiles.map((p) => [p.id, p]));
  res.json(members.map((m) => serializeMember(m, profileById)));
});

const inviteSchema = z.object({
  email: z.string().email(),
  role: z.enum(['manager', 'cashier', 'purchasing']),
});

router.post('/invite', async (req, res) => {
  const parsed = inviteSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0].message });
  }
  const member = await prisma.teamMember.create({
    data: { ownerId: req.auth.businessId, email: parsed.data.email, role: parsed.data.role },
  });
  res.status(201).json(serializeMember(member, {}));
});

router.delete('/:id', async (req, res) => {
  await prisma.teamMember.deleteMany({ where: { id: req.params.id, ownerId: req.auth.businessId } });
  res.status(204).end();
});

export default router;
