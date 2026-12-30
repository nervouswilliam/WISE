import jwt from 'jsonwebtoken';

const JWT_SECRET = process.env.JWT_SECRET;
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '7d';

if (!JWT_SECRET) {
  throw new Error('JWT_SECRET is not set');
}

// The token only ever carries the caller's own identity (authId) - never the business id
// they operate on, since that depends on live team_members state (a staff member's role/
// membership can change after a token was issued) and must be resolved fresh on every
// request, not trusted from a token that could be stale. See resolveBusinessContext.
export function signToken(userId) {
  return jwt.sign({ sub: userId }, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });
}

export function verifyToken(token) {
  const payload = jwt.verify(token, JWT_SECRET);
  return payload.sub;
}
