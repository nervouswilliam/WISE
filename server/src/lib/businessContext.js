import { prisma } from './prisma.js';

// Mirrors the owner-vs-active-staff resolution the frontend used to do client-side in
// App.jsx's checkAuth - but as the actual authorization boundary now, not just UI gating.
// Every business-scoped route calls this to find out which business a caller operates on
// and what role they hold there, resolved fresh on every request (never cached in the
// JWT), since a staff member's membership/role can change between requests.
export async function resolveBusinessContext(authId) {
  const membership = await prisma.teamMember.findFirst({
    where: { memberUserId: authId, status: 'active' },
  });

  if (membership) {
    return { businessId: membership.ownerId, role: membership.role, isStaff: true, authId };
  }
  return { businessId: authId, role: 'owner', isStaff: false, authId };
}

// Role gating equivalent to src/utils/roleAccess.js's ROLE_ALLOWED_PREFIXES, but a real
// server-side boundary this time rather than only hiding UI. Owner and manager are
// unrestricted; everyone else must be in the allowed list for the given area.
const ROLE_ALLOWED_AREAS = {
  cashier: ['sales', 'warehouse', 'products', 'reports', 'customers'],
  purchasing: ['suppliers', 'orders', 'warehouse', 'products'],
};

export function canAccessArea(role, area) {
  const allowed = ROLE_ALLOWED_AREAS[role];
  if (!allowed) return true; // owner/manager: unrestricted
  return allowed.includes(area);
}
