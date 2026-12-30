import { verifyToken } from '../lib/jwt.js';
import { resolveBusinessContext, canAccessArea } from '../lib/businessContext.js';
import { prisma } from '../lib/prisma.js';

// Verifies the bearer token and attaches the caller's resolved business context
// (req.auth = { authId, businessId, role, isStaff }) to every protected route.
export async function requireAuth(req, res, next) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Missing Authorization header' });
  }

  try {
    const authId = verifyToken(header.slice('Bearer '.length));
    const user = await prisma.user.findUnique({ where: { id: authId } });
    if (!user) {
      return res.status(401).json({ error: 'Invalid session' });
    }
    req.auth = await resolveBusinessContext(authId);
    req.user = user;
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

// Use after requireAuth to gate a route to a specific "area" (matches the frontend's
// existing cashier/purchasing restrictions in src/utils/roleAccess.js).
export function requireArea(area) {
  return (req, res, next) => {
    if (!canAccessArea(req.auth.role, area)) {
      return res.status(403).json({ error: 'Not allowed for your role' });
    }
    next();
  };
}
