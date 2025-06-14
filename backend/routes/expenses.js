'use strict';
const express = require('express');
const { getDB } = require('../db/init');
const authMiddleware = require('../middleware/auth');
const validate = require('../middleware/validate');
const { authorizeCreator } = require('../middleware/rbac');
const { expenseSchema } = require('../schemas/expenseSchema');
const { convertToINR, getFxRate } = require('../services/currencyConverter');

const router = express.Router();
router.use(authMiddleware);

const VALID_SPLIT_TYPES = ['equal', 'exact', 'percentage', 'shares'];

/**
 * computeSplits(split_type, amount_inr, participants, split_values)
 * Returns array of {user_id, owed_amount} after applying split logic.
 *
 * Rounding policy: remainders go to the last participant.
 * (See DECISIONS.md #3 — Rounding Policy)
 */
function computeSplits(split_type, amount_inr_cents, participants, split_values = []) {
  const n = participants.length;
  if (n === 0) throw new Error('At least one participant required');

  const splits = [];

  if (split_type === 'equal') {
    const base = Math.floor(amount_inr_cents / n);
    const remainder = amount_inr_cents - (base * n); // exactly equal to amount_inr_cents % n
    participants.forEach((uid, i) => {
      // First 'remainder' people get 1 extra cent to balance the books perfectly
      const owed = base + (i < remainder ? 1 : 0);
      splits.push({ user_id: uid, owed_amount: owed });
    });

  } else if (split_type === 'exact') {
    if (split_values.length !== n) throw new Error('Exact split requires one amount per participant');
    // split_values are still passed in as decimals from the frontend
    const total_cents = split_values.reduce((s, v) => s + Math.round(parseFloat(v) * 100), 0);
    if (total_cents !== amount_inr_cents) {
      throw new Error(`Exact split amounts (${total_cents / 100}) don't match total (${amount_inr_cents / 100})`);
    }
    participants.forEach((uid, i) => {
      splits.push({ user_id: uid, owed_amount: Math.round(parseFloat(split_values[i]) * 100) });
    });

  } else if (split_type === 'percentage') {
    if (split_values.length !== n) throw new Error('Percentage split requires one percentage per participant');
    const totalPct = split_values.reduce((s, v) => s + parseFloat(v), 0);
    if (Math.abs(totalPct - 100) > 0.01) {
      throw new Error(`Percentages must sum to 100 (got ${totalPct})`);
    }
    let allocated = 0;
    participants.forEach((uid, i) => {
      if (i === n - 1) {
        splits.push({ user_id: uid, owed_amount: amount_inr_cents - allocated });
      } else {
        const owed = Math.round((parseFloat(split_values[i]) / 100) * amount_inr_cents);
        allocated += owed;
        splits.push({ user_id: uid, owed_amount: owed });
      }
    });

  } else if (split_type === 'shares') {
    if (split_values.length !== n) throw new Error('Shares split requires one share value per participant');
    const totalShares = split_values.reduce((s, v) => s + parseFloat(v), 0);
    if (totalShares <= 0) throw new Error('Total shares must be positive');
    let allocated = 0;
    participants.forEach((uid, i) => {
      if (i === n - 1) {
        splits.push({ user_id: uid, owed_amount: amount_inr_cents - allocated });
      } else {
        const owed = Math.round((parseFloat(split_values[i]) / totalShares) * amount_inr_cents);
        allocated += owed;
        splits.push({ user_id: uid, owed_amount: owed });
      }
    });
  }

  return splits;
}

// GET /api/expenses/group/:groupId — list all expenses for a group
router.get('/group/:groupId', (req, res) => {
  try {
    const db = getDB();
    const { search, category, from_date, to_date } = req.query;

    let query = `
      SELECT e.*, u.name AS payer_name, u.avatar_color AS payer_color
      FROM expenses e
      JOIN users u ON u.id = e.paid_by
      WHERE e.group_id = ? AND e.is_deleted = 0
    `;
    const params = [req.params.groupId];

    if (search) { query += ` AND e.description LIKE ?`; params.push(`%${search}%`); }
    if (category) { query += ` AND e.category = ?`; params.push(category); }
    if (from_date) { query += ` AND e.expense_date >= ?`; params.push(from_date); }
    if (to_date) { query += ` AND e.expense_date <= ?`; params.push(to_date); }

    query += ` ORDER BY e.expense_date DESC, e.created_at DESC`;

    const expenses = db.prepare(query).all(...params);

    // Attach splits to each expense and format for frontend
    const withSplits = expenses.map(exp => {
      const splits = db.prepare(`
        SELECT es.owed_amount, u.id, u.name, u.avatar_color
        FROM expense_splits es
        JOIN users u ON u.id = es.user_id
        WHERE es.expense_id = ?
      `).all(exp.id).map(s => ({ ...s, owed_amount: s.owed_amount / 100 }));
      
      return { 
        ...exp, 
        amount_raw: exp.amount_raw / 100,
        amount_inr: exp.amount_inr / 100,
        splits 
      };
    });

    res.json({ expenses: withSplits });
  } catch (err) {
    console.error('Get expenses error:', err);
    res.status(500).json({ error: 'Failed to fetch expenses' });
  }
});

// POST /api/expenses/group/:groupId — create expense
router.post('/group/:groupId', validate(expenseSchema), (req, res) => {
  try {
    const db = getDB();
    const {
      description, amount_raw, currency = 'INR', fx_rate,
      paid_by, split_type = 'equal', expense_date, category, notes,
      participants, split_values = [], is_settlement = false,
      import_batch, source_row
    } = req.body;

    if (!description || !amount_raw || !paid_by || !expense_date || !participants?.length) {
      return res.status(400).json({ error: 'description, amount_raw, paid_by, expense_date, and participants are required' });
    }

    if (!VALID_SPLIT_TYPES.includes(split_type)) {
      return res.status(400).json({ error: `Invalid split_type. Must be one of: ${VALID_SPLIT_TYPES.join(', ')}` });
    }

    // Currency conversion
    const rate = fx_rate || getFxRate(currency);
    const amount_inr = convertToINR(amount_raw, currency, rate);
    
    // Scale to cents for DB storage
    const amount_raw_cents = Math.round(amount_raw * 100);
    const amount_inr_cents = Math.round(amount_inr * 100);

    // Compute splits in cents
    let splits;
    try {
      splits = computeSplits(split_type, amount_inr_cents, participants, split_values);
    } catch (splitErr) {
      return res.status(400).json({ error: splitErr.message });
    }

    // Insert expense
    const result = db.prepare(`
      INSERT INTO expenses 
        (group_id, description, amount_raw, currency, fx_rate, amount_inr, paid_by, split_type, 
         expense_date, category, notes, is_settlement, created_by, import_batch, source_row)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      req.params.groupId, description, amount_raw_cents, currency, rate, amount_inr_cents,
      paid_by, split_type, expense_date, category || null, notes || null,
      is_settlement ? 1 : 0, req.user.id, import_batch || null, source_row || null
    );

    const expenseId = result.lastInsertRowid;

    // Insert splits
    const insertSplit = db.prepare('INSERT INTO expense_splits (expense_id, user_id, owed_amount) VALUES (?, ?, ?)');
    splits.forEach(s => insertSplit.run(expenseId, s.user_id, s.owed_amount));

    const expense = db.prepare('SELECT * FROM expenses WHERE id = ?').get(expenseId);
    const splitsWithNames = db.prepare(`
      SELECT es.owed_amount, u.id, u.name, u.avatar_color
      FROM expense_splits es JOIN users u ON u.id = es.user_id
      WHERE es.expense_id = ?
    `).all(expenseId).map(s => ({ ...s, owed_amount: s.owed_amount / 100 }));

    res.status(201).json({ 
      expense: { 
        ...expense, 
        amount_raw: expense.amount_raw / 100,
        amount_inr: expense.amount_inr / 100,
        splits: splitsWithNames 
      } 
    });
  } catch (err) {
    console.error('Create expense error:', err);
    res.status(500).json({ error: 'Failed to create expense' });
  }
});

// GET /api/expenses/:id — get expense detail (Rohan's drill-down)
router.get('/:id', (req, res) => {
  try {
    const db = getDB();
    const expense = db.prepare(`
      SELECT e.*, u.name AS payer_name, u.avatar_color AS payer_color
      FROM expenses e
      JOIN users u ON u.id = e.paid_by
      WHERE e.id = ? AND e.is_deleted = 0
    `).get(req.params.id);

    if (!expense) return res.status(404).json({ error: 'Expense not found' });

    const splits = db.prepare(`
      SELECT es.owed_amount, u.id, u.name, u.avatar_color
      FROM expense_splits es
      JOIN users u ON u.id = es.user_id
      WHERE es.expense_id = ?
    `).all(req.params.id).map(s => ({ ...s, owed_amount: s.owed_amount / 100 }));

    res.json({ 
      expense: { 
        ...expense, 
        amount_raw: expense.amount_raw / 100,
        amount_inr: expense.amount_inr / 100,
        splits 
      } 
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch expense' });
  }
});

// PUT /api/expenses/:id — update expense
router.put('/:id', authorizeCreator('expenses'), validate(expenseSchema), (req, res) => {
  try {
    const db = getDB();
    const { description, amount_raw, currency = 'INR', fx_rate, paid_by, split_type, expense_date, category, notes, participants, split_values = [] } = req.body;

    const rate = fx_rate || getFxRate(currency);
    const amount_inr = convertToINR(amount_raw, currency, rate);
    
    const amount_raw_cents = Math.round(amount_raw * 100);
    const amount_inr_cents = Math.round(amount_inr * 100);

    db.prepare(`
      UPDATE expenses SET description=?, amount_raw=?, currency=?, fx_rate=?, amount_inr=?, 
      paid_by=?, split_type=?, expense_date=?, category=?, notes=? WHERE id=?
    `).run(description, amount_raw_cents, currency, rate, amount_inr_cents, paid_by, split_type, expense_date, category || null, notes || null, req.params.id);

    if (participants && participants.length > 0) {
      db.prepare('DELETE FROM expense_splits WHERE expense_id = ?').run(req.params.id);
      const splits = computeSplits(split_type, amount_inr_cents, participants, split_values);
      const insertSplit = db.prepare('INSERT INTO expense_splits (expense_id, user_id, owed_amount) VALUES (?, ?, ?)');
      splits.forEach(s => insertSplit.run(req.params.id, s.user_id, s.owed_amount));
    }

    const expense = db.prepare('SELECT * FROM expenses WHERE id = ?').get(req.params.id);
    const updatedSplits = db.prepare(`SELECT es.owed_amount, u.id, u.name FROM expense_splits es JOIN users u ON u.id = es.user_id WHERE es.expense_id = ?`).all(req.params.id)
      .map(s => ({ ...s, owed_amount: s.owed_amount / 100 }));
      
    res.json({ 
      expense: { 
        ...expense, 
        amount_raw: expense.amount_raw / 100,
        amount_inr: expense.amount_inr / 100,
        splits: updatedSplits 
      } 
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update expense' });
  }
});

// DELETE /api/expenses/:id — soft delete
router.delete('/:id', authorizeCreator('expenses'), (req, res) => {
  try {
    const db = getDB();
    db.prepare('UPDATE expenses SET is_deleted = 1 WHERE id = ?').run(req.params.id);
    res.json({ message: 'Expense deleted' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete expense' });
  }
});

module.exports = router;
