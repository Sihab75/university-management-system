require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { pool, testDatabaseConnection } = require('./config/db');

const authRoutes = require('./modules/auth/auth.routes');
const adminRoutes = require('./modules/admin/admin.routes');
const studentRoutes = require('./modules/students/students.routes');
const teacherRoutes = require('./modules/teachers/teachers.routes');

const app = express();
app.use(cors({ origin: process.env.CLIENT_ORIGIN || 'http://localhost:5173' }));
app.use(express.json());

app.get('/api/health', (_req, res) => res.json({ status: 'ok' }));
app.get('/api/health/database', async (_req, res) => {
  try {
    const [rows] = await pool.query('SELECT 1 AS ok');
    res.json({
      status: rows[0]?.ok === 1 ? 'connected' : 'degraded',
      database: process.env.DB_NAME || 'university_management_system'
    });
  } catch (error) {
    res.status(503).json({
      status: 'disconnected',
      database: process.env.DB_NAME || 'university_management_system',
      message: 'Database query failed'
    });
  }
});
app.use('/api/auth', authRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/students', studentRoutes);
app.use('/api/teachers', teacherRoutes);

app.use((error, _req, res, _next) => {
  console.error(error);
  res.status(500).json({ message: 'An unexpected server error occurred' });
});

const port = Number(process.env.PORT || 5000);
async function start() {
  if (!process.env.JWT_SECRET) {
    console.error('JWT_SECRET is not configured');
  }
  try {
    await testDatabaseConnection();
    console.log('Database connection established');
  } catch (error) {
    console.error('Database connection failed:', error.message);
  }
  const server = app.listen(port, () => console.log(`UMS server listening on http://localhost:${port}`));
  let shuttingDown = false;

  function shutdown(signal) {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`${signal} received; closing UMS server`);
    server.close(async (error) => {
      if (error) {
        console.error('HTTP server shutdown failed:', error);
        process.exitCode = 1;
      }
      try {
        await pool.end();
      } catch (poolError) {
        console.error('Database pool shutdown failed:', poolError);
        process.exitCode = 1;
      }
    });
  }

  process.once('SIGINT', () => shutdown('SIGINT'));
  process.once('SIGTERM', () => shutdown('SIGTERM'));
}
start();
