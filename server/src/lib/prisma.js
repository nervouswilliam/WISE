import { Pool } from 'pg';
import { attachDatabasePool } from '@vercel/functions';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';

// Vercel runs this app as a serverless function, so every invocation can otherwise open a
// new Postgres connection against Supabase - the driver adapter + attachDatabasePool is
// Prisma's documented pattern for releasing idle connections before a function is
// suspended, instead of exhausting Supabase's connection limit. Harmless outside Vercel too
// (plain local `node --watch` dev), since attachDatabasePool is a no-op without Vercel's
// request lifecycle to hook into.
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
attachDatabasePool(pool);

// Single shared instance across the app (Express's --watch dev mode restarts the whole
// process on change, so there's no hot-reload connection-leak concern here to guard against).
export const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });
