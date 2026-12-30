import { PrismaClient } from '@prisma/client';

// Single shared instance across the app (Express's --watch dev mode restarts the whole
// process on change, so there's no hot-reload connection-leak concern here to guard against).
export const prisma = new PrismaClient();
