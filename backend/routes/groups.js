'use strict';
const express = require('express');
const { getDB } = require('../db/init');
const authMiddleware = require('../middleware/auth');
const { calculateGroupBalances, minimizeTransactions, getUserExpenseDetail } = require('../services/balanceCalculator');

const router = express.Router();

// All group routes require auth
router.use(authMiddleware);

// GET /api/groups — all groups where current user is a member
router.get('/', (req, res) => {
  try {
    const db = getDB();
    const groups = db.prepare(`
      SELECT g.*, 
             u.name AS creator_name,
             COUNT(DISTINCT gm2.user_id) AS member_count,
             MAX(e.expense_date) AS last_expense_date,
             COUNT(DISTINCT e.id) AS expense_count
      FROM groups_table g
      JOIN group_members gm ON gm.group_id = g.id AND gm.user_id = ?
      LEFT JOIN users u ON u.id = g.created_by
      LEFT JOIN group_members gm2 ON gm2.group_id = g.id
      LEFT JOIN expenses e ON e.group_id = g.id AND e.is_deleted = 0
      GROUP BY g.id
      ORDER BY g.created_at DESC
    `).all(req.user.id);

    res.json({ groups });
  } catch (err) {
    console.error('Get groups error:', err);
    res.status(500).json({ error: 'Failed to fetch groups' });
  }
});

// POST /api/groups — create a new group
router.post('/', (req, res) => {
  try {
    const { name, description, currency = 'INR' } = req.body;
    if (!name) return res.status(400).json({ error: 'Group name is required' });

    const db = getDB();
    const result = db.prepare(
      'INSERT INTO groups_table (name, description, created_by, currency) VALUES (?, ?, ?, ?)'
    ).run(name.trim(), description || null, req.user.id, currency);

    const groupId = result.lastInsertRowid;

    // Auto-add creator as member from today
    db.prepare(
      'INSERT INTO group_members (group_id, user_id, joined_at, added_by) VALUES (?, ?, date("now"), ?)'
    ).run(groupId, req.user.id, req.user.id);

    const group = db.prepare('SELECT * FROM groups_table WHERE id = ?').get(groupId);
    res.status(201).json({ group });
  } catch (err) {
    console.error('Create group error:', err);
    res.status(500).json({ error: 'Failed to create group' });
  }
});

// GET /api/groups/:id — get group details + members
router.get('/:id', (req, res) => {
  try {
    const db = getDB();
    const group = db.prepare('SELECT * FROM groups_table WHERE id = ?').get(req.params.id);
    if (!group) return res.status(404).json({ error: 'Group not found' });

    // Get all members with their temporal info
    const members = db.prepare(`
      SELECT gm.id AS membership_id, gm.joined_at, gm.left_at,
             u.id, u.name, u.email, u.avatar_color
      FROM group_members gm
      JOIN users u ON u.id = gm.user_id
      WHERE gm.group_id = ?
      ORDER BY gm.joined_at ASC, u.name ASC
    `).all(req.params.id);

    res.json({ group: { ...group, members } });
  } catch (err) {
    console.error('Get group error:', err);
    res.status(500).json({ error: 'Failed to fetch group' });
  }
});

// PUT /api/groups/:id — update group
router.put('/:id', (req, res) => {
  try {
    const { name, description } = req.body;
    const db = getDB();
    db.prepare('UPDATE groups_table SET name = ?, description = ? WHERE id = ?')
      .run(name, description || null, req.params.id);
    const group = db.prepare('SELECT * FROM groups_table WHERE id = ?').get(req.params.id);
    res.json({ group });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update group' });
  }
});

// POST /api/groups/:id/members — add a member
router.post('/:id/members', (req, res) => {
  try {
    const { user_id, joined_at } = req.body;
    if (!user_id || !joined_at) {
      return res.status(400).json({ error: 'user_id and joined_at are required' });
    }

    const db = getDB();
    
    // Check user exists
    const user = db.prepare('SELECT id, name FROM users WHERE id = ?').get(user_id);
    if (!user) return res.status(404).json({ error: 'User not found' });

    // Check not already an active member
    const existing = db.prepare(
      'SELECT id FROM group_members WHERE group_id = ? AND user_id = ? AND left_at IS NULL'
    ).get(req.params.id, user_id);
    if (existing) {
      return res.status(409).json({ error: `${user.name} is already an active member of this group` });
    }

    db.prepare(
      'INSERT INTO group_members (group_id, user_id, joined_at, added_by) VALUES (?, ?, ?, ?)'
    ).run(req.params.id, user_id, joined_at, req.user.id);

    res.status(201).json({ message: `${user.name} added to group` });
  } catch (err) {
    console.error('Add member error:', err);
    res.status(500).json({ error: 'Failed to add member' });
  }
});

// DELETE /api/groups/:id/members/:userId — remove a member (set left_at)
router.delete('/:id/members/:userId', (req, res) => {
  try {
    const { left_at } = req.body; // optional, defaults to today
    const db = getDB();
    
    const leaveDate = left_at || new Date().toISOString().split('T')[0];
    
    const result = db.prepare(
      'UPDATE group_members SET left_at = ? WHERE group_id = ? AND user_id = ? AND left_at IS NULL'
    ).run(leaveDate, req.params.id, req.params.userId);

    if (result.changes === 0) {
      return res.status(404).json({ error: 'Active membership not found' });
    }

    res.json({ message: 'Member removed', left_at: leaveDate });
  } catch (err) {
    res.status(500).json({ error: 'Failed to remove member' });
  }
});

// GET /api/groups/:id/balances — get group balances
router.get('/:id/balances', (req, res) => {
  try {
    const balances = calculateGroupBalances(parseInt(req.params.id));
    res.json({ balances });
  } catch (err) {
    console.error('Balance error:', err);
    res.status(500).json({ error: 'Failed to calculate balances' });
  }
});

// GET /api/groups/:id/settlements-needed — get minimized settlement list
router.get('/:id/settlements-needed', (req, res) => {
  try {
    const balances = calculateGroupBalances(parseInt(req.params.id));
    const transactions = minimizeTransactions(balances);
    res.json({ transactions, balances });
  } catch (err) {
    console.error('Settlements needed error:', err);
    res.status(500).json({ error: 'Failed to calculate settlements' });
  }
});

// GET /api/groups/:id/user-detail/:userId — drill-down for a user in a group
router.get('/:id/user-detail/:userId', (req, res) => {
  try {
    const detail = getUserExpenseDetail(parseInt(req.params.userId), parseInt(req.params.id));
    res.json({ detail });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch user detail' });
  }
});

module.exports = router;
