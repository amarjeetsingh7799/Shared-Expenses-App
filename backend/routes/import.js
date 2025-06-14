'use strict';
const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { getDB } = require('../db/init');
const authMiddleware = require('../middleware/auth');
const { parseCSV } = require('../services/csvImporter');
const { convertToINR, getFxRate } = require('../services/currencyConverter');

const router = express.Router();
router.use(authMiddleware);

const VALID_SPLIT_TYPES = ['equal', 'exact', 'percentage', 'shares'];

// Multer setup — store CSV files in uploads/
const uploadDir = path.join(__dirname, '..', 'uploads');
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

const storage = multer.diskStorage({
  destination: uploadDir,
  filename: (req, file, cb) => {
    cb(null, `import_${Date.now()}_${file.originalname}`);
  }
});
const upload = multer({
  storage,
  fileFilter: (req, file, cb) => {
    if (file.mimetype === 'text/csv' || file.originalname.endsWith('.csv')) {
      cb(null, true);
    } else {
      cb(new Error('Only CSV files are allowed'));
    }
  },
  limits: { fileSize: 5 * 1024 * 1024 }
});

// POST /api/import/upload
router.post('/upload', upload.single('file'), (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'No CSV file uploaded' });
    const { group_id, fx_rate = 83.5 } = req.body;
    if (!group_id) return res.status(400).json({ error: 'group_id is required' });

    const fileBuffer = fs.readFileSync(req.file.path);
    const { rows, anomalies, summary } = parseCSV(fileBuffer, { fxRate: parseFloat(fx_rate) });

    const db = getDB();

    const session = db.prepare(`
      INSERT INTO import_sessions (filename, imported_by, group_id, total_rows, status, fx_rate_used)
      VALUES (?, ?, ?, ?, 'reviewing', ?)
    `).run(req.file.originalname, req.user.id, group_id, rows.length, parseFloat(fx_rate));

    const sessionId = session.lastInsertRowid;

    const insertRow = db.prepare('INSERT INTO import_rows (session_id, row_number, raw_data, status) VALUES (?, ?, ?, ?)');
    rows.forEach((row, idx) => insertRow.run(sessionId, idx + 2, JSON.stringify(row), 'pending'));

    const insertAnomaly = db.prepare(`
      INSERT INTO import_anomalies (session_id, row_number, raw_data, anomaly_type, severity, description, suggested_action)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    anomalies.forEach(a => {
      insertAnomaly.run(sessionId, a.row_number, a.raw_data, a.anomaly_type, a.severity, a.description, a.suggested_action);
    });

    const sessionData = db.prepare('SELECT * FROM import_sessions WHERE id = ?').get(sessionId);
    const anomaliesData = db.prepare('SELECT * FROM import_anomalies WHERE session_id = ? ORDER BY row_number').all(sessionId);
    const rowsData = db.prepare('SELECT * FROM import_rows WHERE session_id = ? ORDER BY row_number').all(sessionId);

    res.status(201).json({ session: sessionData, anomalies: anomaliesData, rows: rowsData, summary });
  } catch (err) {
    console.error('Upload error:', err);
    res.status(500).json({ error: err.message || 'Upload failed' });
  }
});

// GET /api/import/:sessionId
router.get('/:sessionId', (req, res) => {
  try {
    const db = getDB();
    const session = db.prepare('SELECT * FROM import_sessions WHERE id = ?').get(req.params.sessionId);
    if (!session) return res.status(404).json({ error: 'Import session not found' });

    const anomalies = db.prepare('SELECT * FROM import_anomalies WHERE session_id = ? ORDER BY row_number').all(req.params.sessionId);
    const rows = db.prepare('SELECT * FROM import_rows WHERE session_id = ? ORDER BY row_number').all(req.params.sessionId);

    const summary = {
      total_rows: session.total_rows,
      imported_rows: session.imported_rows,
      skipped_rows: session.skipped_rows,
      anomaly_count: anomalies.length,
      errors: anomalies.filter(a => a.severity === 'error').length,
      warnings: anomalies.filter(a => a.severity === 'warning').length,
      info: anomalies.filter(a => a.severity === 'info').length,
      unresolved: anomalies.filter(a => a.user_decision === 'pending').length
    };

    res.json({ session, anomalies, rows, summary });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch session' });
  }
});

// POST /api/import/:sessionId/anomaly/:anomalyId/resolve
router.post('/:sessionId/anomaly/:anomalyId/resolve', (req, res) => {
  try {
    const { decision, override_data, resolution } = req.body;
    if (!['approve', 'skip', 'override'].includes(decision)) {
      return res.status(400).json({ error: 'decision must be approve, skip, or override' });
    }

    const db = getDB();
    const anomaly = db.prepare('SELECT * FROM import_anomalies WHERE id = ? AND session_id = ?')
      .get(req.params.anomalyId, req.params.sessionId);
    if (!anomaly) return res.status(404).json({ error: 'Anomaly not found' });

    db.prepare(`
      UPDATE import_anomalies 
      SET user_decision = ?, resolution = ?, resolved_at = datetime('now'), resolved_by = ?
      WHERE id = ?
    `).run(decision, resolution || `User chose: ${decision}`, req.user.id, req.params.anomalyId);

    if (decision === 'override' && override_data) {
      const row = db.prepare('SELECT * FROM import_rows WHERE session_id = ? AND row_number = ?')
        .get(req.params.sessionId, anomaly.row_number);
      if (row) {
        const updatedData = { ...JSON.parse(row.raw_data), ...override_data };
        db.prepare('UPDATE import_rows SET raw_data = ? WHERE id = ?').run(JSON.stringify(updatedData), row.id);
      }
    }

    if (decision === 'skip') {
      db.prepare('UPDATE import_rows SET status = ? WHERE session_id = ? AND row_number = ?')
        .run('skipped', req.params.sessionId, anomaly.row_number);
    }

    const updated = db.prepare('SELECT * FROM import_anomalies WHERE id = ?').get(req.params.anomalyId);
    res.json({ anomaly: updated });
  } catch (err) {
    console.error('Resolve anomaly error:', err);
    res.status(500).json({ error: 'Failed to resolve anomaly' });
  }
});

// POST /api/import/:sessionId/bulk-resolve
router.post('/:sessionId/bulk-resolve', (req, res) => {
  try {
    const { severity, decision } = req.body;
    if (!severity || !decision) return res.status(400).json({ error: 'severity and decision required' });
    const db = getDB();
    db.prepare(`
      UPDATE import_anomalies 
      SET user_decision = ?, resolution = 'Bulk resolved by user', resolved_at = datetime('now'), resolved_by = ?
      WHERE session_id = ? AND severity = ? AND user_decision = 'pending'
    `).run(decision, req.user.id, req.params.sessionId, severity);
    const anomalies = db.prepare('SELECT * FROM import_anomalies WHERE session_id = ? ORDER BY row_number').all(req.params.sessionId);
    res.json({ anomalies });
  } catch (err) {
    res.status(500).json({ error: 'Failed to bulk resolve' });
  }
});

// POST /api/import/:sessionId/commit
router.post('/:sessionId/commit', (req, res) => {
  try {
    const db = getDB();
    const session = db.prepare('SELECT * FROM import_sessions WHERE id = ?').get(req.params.sessionId);
    if (!session) return res.status(404).json({ error: 'Session not found' });
    if (session.status === 'completed') return res.status(409).json({ error: 'Session already committed' });

    const unresolvedErrors = db.prepare(`
      SELECT COUNT(*) as cnt FROM import_anomalies
      WHERE session_id = ? AND severity = 'error' AND user_decision = 'pending'
    `).get(req.params.sessionId);

    if (unresolvedErrors.cnt > 0) {
      return res.status(400).json({
        error: `Cannot commit: ${unresolvedErrors.cnt} unresolved error(s). Resolve all errors first.`
      });
    }

    const rows = db.prepare('SELECT * FROM import_rows WHERE session_id = ? AND status != ?')
      .all(req.params.sessionId, 'skipped');

    const skipRows = new Set(
      db.prepare(`SELECT DISTINCT row_number FROM import_anomalies WHERE session_id = ? AND user_decision = 'skip'`)
        .all(req.params.sessionId).map(r => r.row_number)
    );
    const settlementRows = new Set(
      db.prepare(`SELECT DISTINCT row_number FROM import_anomalies WHERE session_id = ? AND anomaly_type = 'settlement_as_expense' AND user_decision = 'approve'`)
        .all(req.params.sessionId).map(r => r.row_number)
    );

    const fxRate = session.fx_rate_used || 83.5;
    const groupId = session.group_id;
    const batchId = `import_${session.id}`;

    const allUsers = db.prepare('SELECT id, name FROM users').all();
    const groupMembers = db.prepare(`SELECT u.id, u.name FROM users u JOIN group_members gm ON gm.user_id = u.id WHERE gm.group_id = ?`).all(groupId);

    const userByName = {};
    allUsers.forEach(u => { userByName[u.name.toLowerCase()] = u.id; });
    const memberByName = {};
    groupMembers.forEach(m => { memberByName[m.name.toLowerCase()] = m.id; });

    let imported = 0, skipped = 0;
    const report = [];

    rows.forEach(row => {
      const data = JSON.parse(row.raw_data);
      const rowNum = row.row_number;

      if (skipRows.has(rowNum)) {
        skipped++;
        report.push({ row: rowNum, action: 'skipped', reason: 'User chose to skip' });
        return;
      }

      try {
        const amountStr = String(data.amount || '').replace(/[$,₹\s]/g, '');
        const amountRaw = parseFloat(amountStr);
        if (isNaN(amountRaw)) { skipped++; report.push({ row: rowNum, action: 'skipped', reason: 'Invalid amount' }); return; }

        const currency = String(data.currency || 'INR').trim().toUpperCase() || 'INR';
        const effectiveRate = currency === 'USD' ? fxRate : 1.0;
        const amountInr = convertToINR(amountRaw, currency, effectiveRate);

        const payerName = String(data.paid_by || '').trim().toLowerCase();
        const payerId = memberByName[payerName] || userByName[payerName];
        if (!payerId) { skipped++; report.push({ row: rowNum, action: 'skipped', reason: `Unknown payer: ${data.paid_by}` }); return; }

        const dateStr = String(data.date || data.expense_date || '').trim();
        if (!dateStr) { skipped++; report.push({ row: rowNum, action: 'skipped', reason: 'Missing date' }); return; }

        // Settlement routing
        if (settlementRows.has(rowNum)) {
          const parts = String(data.participants || '').split(/[,;]+/).map(p => p.trim().toLowerCase()).filter(Boolean);
          const paidToName = parts.find(p => p !== payerName);
          const paidToId = paidToName ? (memberByName[paidToName] || userByName[paidToName]) : null;
          if (paidToId) {
            db.prepare('INSERT INTO settlements (group_id, paid_by, paid_to, amount, settled_at, notes) VALUES (?, ?, ?, ?, ?, ?)')
              .run(groupId, payerId, paidToId, Math.abs(amountInr), dateStr, data.description);
            imported++;
            report.push({ row: rowNum, action: 'imported_as_settlement', description: data.description });
          } else {
            skipped++;
            report.push({ row: rowNum, action: 'skipped', reason: 'Settlement: could not identify recipient' });
          }
          return;
        }

        // Normal expense
        const splitType = VALID_SPLIT_TYPES.includes(String(data.split_type || '').toLowerCase())
          ? String(data.split_type).toLowerCase() : 'equal';

        const participantNames = String(data.participants || '').split(/[,;]+/).map(p => p.trim().toLowerCase()).filter(Boolean);
        const participantIds = participantNames.map(n => memberByName[n] || userByName[n]).filter(Boolean);
        const finalParticipants = participantIds.length > 0 ? participantIds : groupMembers.map(m => m.id);

        if (finalParticipants.length === 0) { skipped++; report.push({ row: rowNum, action: 'skipped', reason: 'No valid participants' }); return; }

        const n = finalParticipants.length;
        const base = Math.floor((amountInr / n) * 100) / 100;
        const remainder = Math.round((amountInr - base * n) * 100) / 100;

        const expResult = db.prepare(`
          INSERT INTO expenses (group_id, description, amount_raw, currency, fx_rate, amount_inr, paid_by, split_type, expense_date, category, notes, created_by, import_batch, source_row)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(groupId, data.description, amountRaw, currency, effectiveRate, amountInr, payerId, splitType, dateStr, data.category || null, data.notes || null, req.user.id, batchId, rowNum);

        const expId = expResult.lastInsertRowid;
        const insertSplit = db.prepare('INSERT INTO expense_splits (expense_id, user_id, owed_amount) VALUES (?, ?, ?)');
        finalParticipants.forEach((uid, i) => {
          insertSplit.run(expId, uid, i === n - 1 ? Math.round((base + remainder) * 100) / 100 : base);
        });

        db.prepare('UPDATE import_rows SET status = ?, expense_id = ? WHERE id = ?').run('imported', expId, row.id);

        imported++;
        report.push({ row: rowNum, action: 'imported', expense_id: expId, description: data.description, amount_inr: amountInr, currency_note: currency !== 'INR' ? `${amountRaw} ${currency} @ ${effectiveRate} = ₹${amountInr}` : null });
      } catch (rowErr) {
        skipped++;
        report.push({ row: rowNum, action: 'error', reason: rowErr.message });
      }
    });

    db.prepare('UPDATE import_sessions SET status = ?, completed_at = datetime(\'now\'), imported_rows = ?, skipped_rows = ? WHERE id = ?')
      .run('completed', imported, skipped, req.params.sessionId);

    const finalSession = db.prepare('SELECT * FROM import_sessions WHERE id = ?').get(req.params.sessionId);
    res.json({ session: finalSession, report, summary: { total_rows: session.total_rows, imported, skipped } });
  } catch (err) {
    console.error('Commit error:', err);
    res.status(500).json({ error: 'Commit failed: ' + err.message });
  }
});

module.exports = router;
