import 'dotenv/config';
import express from 'express';
import 'express-async-errors'; // must load before routes are registered - patches Express
                                // 4.x's router so a thrown/rejected async handler reaches
                                // the error middleware below instead of hanging the request.
import cors from 'cors';
import { Prisma } from '@prisma/client';
import { prisma } from './lib/prisma.js';
import authRoutes from './routes/auth.js';
import productRoutes from './routes/products.js';
import categoryRoutes from './routes/categories.js';
import supplierRoutes from './routes/suppliers.js';
import teamRoutes from './routes/team.js';
import profileRoutes from './routes/profiles.js';
import businessProfileRoutes from './routes/business-profile.js';
import notificationRoutes from './routes/notifications.js';
import expenseRoutes from './routes/expenses.js';
import customerRoutes from './routes/customers.js';
import orderRoutes from './routes/orders.js';
import transactionRoutes from './routes/transactions.js';
import chatbotRoutes from './routes/chatbot.js';

const app = express();

const allowedOrigins = (process.env.CORS_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
app.use(cors({
  origin: allowedOrigins.length ? allowedOrigins : true,
  credentials: true,
}));

// A reasonable cap on request body size - defense in depth against the kind of
// oversized-payload resource exhaustion zod's validation is otherwise exposed to.
app.use(express.json({ limit: '1mb' }));

app.get('/health', (_req, res) => res.json({ ok: true }));

// Called daily by the Vercel Cron Job configured in vercel.json - a single trivial query
// is enough to count as API activity against the underlying Supabase project and prevent
// its free-tier 7-day-inactivity pause. Vercel sends `Authorization: Bearer $CRON_SECRET`
// on cron-triggered requests; checking it stops anyone else from hitting this publicly.
app.get('/api/cron/keep-alive', async (req, res) => {
  if (req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  const count = await prisma.user.count();
  res.json({ ok: true, userCount: count });
});

app.use('/api/auth', authRoutes);
app.use('/api/products', productRoutes);
app.use('/api/categories', categoryRoutes);
app.use('/api/suppliers', supplierRoutes);
app.use('/api/team', teamRoutes);
app.use('/api/profiles', profileRoutes);
app.use('/api/business-profile', businessProfileRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/expenses', expenseRoutes);
app.use('/api/customers', customerRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/transactions', transactionRoutes);
app.use('/api/chatbot', chatbotRoutes);

// Centralized error handler - catches anything an async route handler threw instead of
// letting Express's default (which leaks stack traces to the client) handle it. Maps the
// handful of Prisma error codes that actually correspond to a client mistake (rather than
// a server-side fault) to a proper 4xx instead of a blanket 500.
app.use((err, _req, res, _next) => {
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') {
      return res.status(409).json({ error: 'A record with that value already exists' });
    }
    if (err.code === 'P2003') {
      return res.status(400).json({ error: 'That references something that doesn\'t exist' });
    }
    if (err.code === 'P2025') {
      return res.status(404).json({ error: 'Record not found' });
    }
  }
  console.error(err);
  res.status(500).json({ error: 'Internal server error' });
});

// Vercel imports this default export and runs the whole app as one Function; it never
// calls listen(). Keep listen() too so `npm run dev`/`npm start` still work for local use
// and any other host that runs this as a normal long-lived process.
const port = process.env.PORT || 8080;
if (!process.env.VERCEL) {
  app.listen(port, () => {
    console.log(`Wisely server listening on port ${port}`);
  });
}

export default app;
