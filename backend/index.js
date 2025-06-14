'use strict';
const express = require('express');
const cors = require('cors');
const path = require('path');
const { initDB } = require('./db/init');

const authRoutes = require('./routes/auth');
const groupRoutes = require('./routes/groups');
const expenseRoutes = require('./routes/expenses');
const settlementRoutes = require('./routes/settlements');
const importRoutes = require('./routes/import');

const app = express();
const PORT = process.env.PORT || 3001;

// Initialize database on startup
initDB();

// Middleware
const pinoHttp = require('pino-http')({
  transport: {
    target: 'pino-pretty',
    options: { colorize: true }
  }
});

app.use(pinoHttp);
app.use(cors({
  origin: process.env.FRONTEND_URL || 'http://localhost:5173',
  credentials: true
}));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// Static uploads
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/groups', groupRoutes);
app.use('/api/expenses', expenseRoutes);
app.use('/api/settlements', settlementRoutes);
app.use('/api/import', importRoutes);

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString(), version: '1.0.0' });
});

const { errorHandler } = require('./middleware/errorHandler');

// 404 handler
app.use((req, res) => {
  res.status(404).json({ error: `Route ${req.method} ${req.path} not found` });
});

// Global Error Boundary
app.use(errorHandler);

app.listen(PORT, () => {
  console.log(`\n🚀 SplitSense backend running on http://localhost:${PORT}`);
  console.log(`   Health check: http://localhost:${PORT}/api/health\n`);
});

module.exports = app;
