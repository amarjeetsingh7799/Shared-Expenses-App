'use strict';
const express = require('express');
const { getDB } = require('../db/init');
const authMiddleware = require('../middleware/auth');
const validate = require('../middleware/validate');
const { authorizeCreator } = require('../middleware/rbac');
const { settlementSchema } = require('../schemas/settlementSchema');

const router = express.Router();
router.use(authMiddleware);

// GET /api/settlements/group/:groupId
router.get('/group/:groupId', (req, res) => {
  try {
    const db = getDB();
    const settlements = db.prepare(`
      SELECT s.*, 
             u1.name AS paid_by_name, u1.avatar_color AS paid_by_color,
             u2.name AS paid_to_name, u2.avatar_color AS paid_to_color
      FROM settlements s
      JOIN users u1 ON u1.id = s.paid_by
      JOIN users u2 ON u2.id = s.paid_to
      WHERE s.group_id = ?
      ORDER BY s.settled_at DESC
    `).all(req.params.groupId).map(s => ({ ...s, amount: s.amount / 100 }));
    res.json({ settlements });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch settlements' });
  }
});

// POST /api/settlements/group/:groupId
router.post('/group/:groupId', validate(settlementSchema), (req, res) => {
  try {
    const { paid_by, paid_to, amount, settled_at, notes } = req.body;
    if (!paid_by || !paid_to || !amount || !settled_at) {
      return res.status(400).json({ error: 'paid_by, paid_to, amount, and settled_at are required' });
    }
    if (paid_by === paid_to) {
      return res.status(400).json({ error: 'paid_by and paid_to must be different people' });
    }
    if (parseFloat(amount) <= 0) {
      return res.status(400).json({ error: 'Amount must be positive' });
    }

    const db = getDB();
    const amount_cents = Math.round(parseFloat(amount) * 100);
    
    const result = db.prepare(`
      INSERT INTO settlements (group_id, paid_by, paid_to, amount, settled_at, notes)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(req.params.groupId, paid_by, paid_to, amount_cents, settled_at, notes || null);

    const settlement = db.prepare(`
      SELECT s.*, 
             u1.name AS paid_by_name, u1.avatar_color AS paid_by_color,
             u2.name AS paid_to_name, u2.avatar_color AS paid_to_color
      FROM settlements s
      JOIN users u1 ON u1.id = s.paid_by
      JOIN users u2 ON u2.id = s.paid_to
      WHERE s.id = ?
    `).get(result.lastInsertRowid);

    res.status(201).json({ settlement: { ...settlement, amount: settlement.amount / 100 } });
  } catch (err) {
    console.error('Create settlement error:', err);
    res.status(500).json({ error: 'Failed to record settlement' });
  }
});

// DELETE /api/settlements/:id
router.delete('/:id', authorizeCreator('settlements'), (req, res) => {
  try {
    const db = getDB();
    const result = db.prepare('DELETE FROM settlements WHERE id = ?').run(req.params.id);
    if (result.changes === 0) return res.status(404).json({ error: 'Settlement not found' });
    res.json({ message: 'Settlement deleted' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete settlement' });
  }
});

module.exports = router;
