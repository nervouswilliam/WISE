import { Router } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { signToken } from '../lib/jwt.js';
import { requireAuth } from '../middleware/auth.js';
import { resolveBusinessContext } from '../lib/businessContext.js';

const router = Router();

const signupSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8, 'Password must be at least 8 characters'),
  name: z.string().min(1),
  countryCode: z.string().optional(),
  phoneNumber: z.string().optional(),
  imageUrl: z.string().optional(),
});

router.post('/signup', async (req, res) => {
  const parsed = signupSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0].message });
  }
  const { email, password, name, countryCode, phoneNumber, imageUrl } = parsed.data;

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    return res.status(409).json({ error: 'An account with this email already exists' });
  }

  const passwordHash = await bcrypt.hash(password, 12);
  const user = await prisma.user.create({
    data: { email, passwordHash, name, countryCode, phoneNumber, imageUrl },
  });
  // Keep the visible-to-team profile mirror in sync from the moment the account exists,
  // same reasoning as the Supabase version's handle_new_user trigger.
  await prisma.profile.create({ data: { id: user.id, name, avatarUrl: imageUrl } });

  // Silently claim any pending invite addressed to this email, same as the Supabase
  // version's acceptPendingInviteIfAny - safe to attempt on every signup, no-op if none.
  await prisma.teamMember.updateMany({
    where: { email, memberUserId: null, status: 'pending' },
    data: { memberUserId: user.id, status: 'active', joinedAt: new Date() },
  });

  const token = signToken(user.id);
  res.status(201).json({ token, user: publicUser(user) });
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

router.post('/login', async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Email and password are required' });
  }
  const { email, password } = parsed.data;

  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || !user.passwordHash) {
    return res.status(401).json({ error: 'Invalid email or password' });
  }
  const valid = await bcrypt.compare(password, user.passwordHash);
  if (!valid) {
    return res.status(401).json({ error: 'Invalid email or password' });
  }

  // Claims any pending invite addressed to this email on every login, not just at
  // signup - an existing account can be invited to a team after the fact, same as the
  // Supabase version's acceptPendingInviteIfAny did on every login.
  await prisma.teamMember.updateMany({
    where: { email, memberUserId: null, status: 'pending' },
    data: { memberUserId: user.id, status: 'active', joinedAt: new Date() },
  });

  const token = signToken(user.id);
  res.json({ token, user: publicUser(user) });
});

router.get('/me', requireAuth, async (req, res) => {
  const context = await resolveBusinessContext(req.user.id);
  res.json({ user: publicUser(req.user), ...context });
});

const updateMeSchema = z.object({
  name: z.string().min(1).optional(),
  imageUrl: z.string().optional().nullable(),
  countryCode: z.string().optional().nullable(),
  phoneNumber: z.string().optional().nullable(),
  dashboardLayout: z.object({}).passthrough().optional().nullable(),
});

router.put('/me', requireAuth, async (req, res) => {
  const parsed = updateMeSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0].message });
  }
  const user = await prisma.user.update({ where: { id: req.user.id }, data: parsed.data });
  res.json({ user: publicUser(user) });
});

router.delete('/me', requireAuth, async (req, res) => {
  // Cascades (products, orders, transactions, team memberships, etc. all have
  // onDelete: Cascade back to users) handle cleanup - nothing else to do here.
  await prisma.user.delete({ where: { id: req.user.id } });
  res.status(204).end();
});

const requestEmailChangeSchema = z.object({ newEmail: z.string().email() });

router.post('/email-change/request', requireAuth, async (req, res) => {
  const parsed = requestEmailChangeSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'A valid email is required' });
  }
  const { newEmail } = parsed.data;
  const existing = await prisma.user.findUnique({ where: { email: newEmail } });
  if (existing) {
    return res.status(409).json({ error: 'That email is already in use' });
  }

  const token = crypto.randomBytes(32).toString('hex');
  await prisma.emailChangeToken.create({
    data: { token, userId: req.user.id, newEmail, expiresAt: new Date(Date.now() + 60 * 60 * 1000) },
  });
  // Same no-email-provider-yet situation as password-reset/request above.
  console.log(`Email change requested for ${req.user.email} -> ${newEmail}: token=${token}`);
  res.json({ message: 'Confirmation link sent to the new email address.' });
});

const confirmEmailChangeSchema = z.object({ token: z.string().min(1) });

router.post('/email-change/confirm', async (req, res) => {
  const parsed = confirmEmailChangeSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'A token is required' });
  }
  const change = await prisma.emailChangeToken.findUnique({ where: { token: parsed.data.token } });
  if (!change || change.usedAt || change.expiresAt < new Date()) {
    return res.status(400).json({ error: 'This confirmation link is invalid or has expired' });
  }

  await prisma.$transaction([
    prisma.user.update({ where: { id: change.userId }, data: { email: change.newEmail } }),
    prisma.emailChangeToken.update({ where: { token: change.token }, data: { usedAt: new Date() } }),
  ]);
  res.json({ message: 'Email updated.' });
});

const requestResetSchema = z.object({ email: z.string().email() });

// Always responds the same way whether or not the email exists, so this can't be used to
// enumerate registered accounts.
router.post('/password-reset/request', async (req, res) => {
  const parsed = requestResetSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'A valid email is required' });
  }
  const user = await prisma.user.findUnique({ where: { email: parsed.data.email } });
  if (user) {
    const token = crypto.randomBytes(32).toString('hex');
    await prisma.passwordResetToken.create({
      data: { token, userId: user.id, expiresAt: new Date(Date.now() + 60 * 60 * 1000) },
    });
    // Phase 1 has no email provider wired up yet - log it so it's usable in dev/testing.
    // A real transactional email send (e.g. Resend/SendGrid) is a follow-up, not a Phase 1
    // blocker, since this project has no live users depending on email delivery yet.
    console.log(`Password reset requested for ${user.email}: token=${token}`);
  }
  res.json({ message: 'If that email is registered, a reset link has been sent.' });
});

const confirmResetSchema = z.object({
  token: z.string().min(1),
  newPassword: z.string().min(8, 'Password must be at least 8 characters'),
});

router.post('/password-reset/confirm', async (req, res) => {
  const parsed = confirmResetSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0].message });
  }
  const { token, newPassword } = parsed.data;

  const reset = await prisma.passwordResetToken.findUnique({ where: { token } });
  if (!reset || reset.usedAt || reset.expiresAt < new Date()) {
    return res.status(400).json({ error: 'This reset link is invalid or has expired' });
  }

  const passwordHash = await bcrypt.hash(newPassword, 12);
  await prisma.$transaction([
    prisma.user.update({
      where: { id: reset.userId },
      data: { passwordHash, mustResetPassword: false },
    }),
    prisma.passwordResetToken.update({ where: { token }, data: { usedAt: new Date() } }),
  ]);

  res.json({ message: 'Password updated. You can now log in.' });
});

function publicUser(user) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    imageUrl: user.imageUrl,
    countryCode: user.countryCode,
    phoneNumber: user.phoneNumber,
    mustResetPassword: user.mustResetPassword,
    dashboardLayout: user.dashboardLayout,
  };
}

export default router;
