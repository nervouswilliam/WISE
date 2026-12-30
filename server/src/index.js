import 'dotenv/config';
import express from 'express';
import 'express-async-errors'; // must load before routes are registered - patches Express
                                // 4.x's router so a thrown/rejected async handler reaches
                                // the error middleware below instead of hanging the request.
import cors from 'cors';
import { Prisma } from '@prisma/client';
import authRoutes from './routes/auth.js';
import productRoutes from './routes/products.js';
import categoryRoutes from './routes/categories.js';
import supplierRoutes from './routes/suppliers.js';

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

app.use('/api/auth', authRoutes);
app.use('/api/products', productRoutes);
app.use('/api/categories', categoryRoutes);
app.use('/api/suppliers', supplierRoutes);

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

const port = process.env.PORT || 8080;
app.listen(port, () => {
  console.log(`Wisely server listening on port ${port}`);
});
