'use strict';
/**
 * db/seed.js — Demo data seeder
 * 
 * Creates 6 users + 1 group + correct membership dates + sample expenses.
 * Run with: node db/seed.js
 * 
 * Users (all password: flatmate123):
 *   Aisha  — aisha@flat.com  — joined Feb 1
 *   Rohan  — rohan@flat.com  — joined Feb 1
 *   Priya  — priya@flat.com  — joined Feb 1
 *   Meera  — meera@flat.com  — joined Feb 1, LEFT March 31
 *   Sam    — sam@flat.com    — joined April 15
 *   Dev    — dev@flat.com    — trip-only (no flat membership)
 */

const bcrypt = require('bcryptjs');
const { initDB, getDB } = require('./init');

initDB();
const db = getDB();

const AVATAR_COLORS = {
  Aisha: '#6366f1',  // indigo
  Rohan: '#8b5cf6',  // violet
  Priya: '#06b6d4',  // cyan
  Meera: '#ec4899',  // pink
  Sam:   '#10b981',  // emerald
  Dev:   '#f59e0b',  // amber
};

const USERS = [
  { name: 'Aisha', email: 'aisha@flat.com' },
  { name: 'Rohan', email: 'rohan@flat.com' },
  { name: 'Priya', email: 'priya@flat.com' },
  { name: 'Meera', email: 'meera@flat.com' },
  { name: 'Sam',   email: 'sam@flat.com' },
  { name: 'Dev',   email: 'dev@flat.com' },
];

const hash = bcrypt.hashSync('flatmate123', 10);

console.log('🌱 Seeding database...');

// Clear existing data (for idempotent re-seeding)
db.exec(`
  DELETE FROM expense_splits;
  DELETE FROM settlements;
  DELETE FROM expenses;
  DELETE FROM group_members;
  DELETE FROM groups_table;
  DELETE FROM users;
`);

// Create users
const insertUser = db.prepare(
  'INSERT INTO users (name, email, password_hash, avatar_color) VALUES (?, ?, ?, ?)'
);

const userIds = {};
USERS.forEach(u => {
  const result = insertUser.run(u.name, u.email, hash, AVATAR_COLORS[u.name]);
  userIds[u.name] = result.lastInsertRowid;
  console.log(`  ✓ Created user: ${u.name} (id=${result.lastInsertRowid})`);
});

// Create group
const groupResult = db.prepare(
  'INSERT INTO groups_table (name, description, created_by, currency) VALUES (?, ?, ?, ?)'
).run('Sunrise Flat', 'Flat mates at Sunrise Apartments', userIds['Aisha'], 'INR');

const groupId = groupResult.lastInsertRowid;
console.log(`\n  ✓ Created group: Sunrise Flat (id=${groupId})`);

// Set memberships
const memberships = [
  { user: 'Aisha', joined: '2025-02-01', left: null },
  { user: 'Rohan', joined: '2025-02-01', left: null },
  { user: 'Priya', joined: '2025-02-01', left: null },
  { user: 'Meera', joined: '2025-02-01', left: '2025-03-31' },  // moved out end of March
  { user: 'Sam',   joined: '2025-04-15', left: null },          // moved in mid-April
  // Dev is NOT a flat member — trip-only participant
];

const insertMember = db.prepare(
  'INSERT INTO group_members (group_id, user_id, joined_at, left_at, added_by) VALUES (?, ?, ?, ?, ?)'
);
memberships.forEach(m => {
  insertMember.run(groupId, userIds[m.user], m.joined, m.left, userIds['Aisha']);
  console.log(`  ✓ Added member: ${m.user} (joined: ${m.joined}${m.left ? ', left: ' + m.left : ''})`);
});

// Sample expenses (Feb–May 2025)
const insertExpense = db.prepare(`
  INSERT INTO expenses (group_id, description, amount_raw, currency, fx_rate, amount_inr, paid_by, split_type, expense_date, category, created_by)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`);
const insertSplit = db.prepare('INSERT INTO expense_splits (expense_id, user_id, owed_amount) VALUES (?, ?, ?)');

function addEqualExpense({ desc, amount, payer, participants, date, category }) {
  const amount_cents = Math.round(amount * 100);
  const expResult = insertExpense.run(groupId, desc, amount_cents, 'INR', 1.0, amount_cents, userIds[payer], 'equal', date, category, userIds[payer]);
  const expId = expResult.lastInsertRowid;
  const n = participants.length;
  const base = Math.floor(amount_cents / n);
  const remainder = amount_cents - (base * n);
  participants.forEach((name, i) => {
    insertSplit.run(expId, userIds[name], base + (i < remainder ? 1 : 0));
  });
  return expId;
}

console.log('\n  Adding sample expenses...');

// February expenses (Aisha, Rohan, Priya, Meera)
addEqualExpense({ desc: 'February Groceries', amount: 4800, payer: 'Aisha', participants: ['Aisha','Rohan','Priya','Meera'], date: '2025-02-05', category: 'Food' });
addEqualExpense({ desc: 'Netflix Subscription', amount: 649, payer: 'Rohan', participants: ['Aisha','Rohan','Priya','Meera'], date: '2025-02-10', category: 'Entertainment' });
addEqualExpense({ desc: 'February Electricity', amount: 2200, payer: 'Priya', participants: ['Aisha','Rohan','Priya','Meera'], date: '2025-02-14', category: 'Utilities' });
addEqualExpense({ desc: 'February Internet', amount: 999, payer: 'Meera', participants: ['Aisha','Rohan','Priya','Meera'], date: '2025-02-20', category: 'Utilities' });
addEqualExpense({ desc: 'February Water Bill', amount: 450, payer: 'Aisha', participants: ['Aisha','Rohan','Priya','Meera'], date: '2025-02-28', category: 'Utilities' });

// March expenses (Aisha, Rohan, Priya, Meera — last month for Meera)
addEqualExpense({ desc: 'March Groceries', amount: 5200, payer: 'Rohan', participants: ['Aisha','Rohan','Priya','Meera'], date: '2025-03-01', category: 'Food' });
addEqualExpense({ desc: 'March Electricity', amount: 1950, payer: 'Priya', participants: ['Aisha','Rohan','Priya','Meera'], date: '2025-03-15', category: 'Utilities' });
addEqualExpense({ desc: 'Farewell Dinner for Meera', amount: 4500, payer: 'Aisha', participants: ['Aisha','Rohan','Priya','Meera'], date: '2025-03-28', category: 'Food' });

// Settlement (Feb) — Rohan paid Aisha back
db.prepare('INSERT INTO settlements (group_id, paid_by, paid_to, amount, settled_at, notes) VALUES (?, ?, ?, ?, ?, ?)')
  .run(groupId, userIds['Rohan'], userIds['Aisha'], 1200 * 100, '2025-03-05', 'Partial Feb settlement');

// April expenses (Aisha, Rohan, Priya — Meera left, Sam joined April 15)
addEqualExpense({ desc: 'April Groceries', amount: 3800, payer: 'Aisha', participants: ['Aisha','Rohan','Priya'], date: '2025-04-05', category: 'Food' });
addEqualExpense({ desc: 'April Netflix', amount: 649, payer: 'Rohan', participants: ['Aisha','Rohan','Priya'], date: '2025-04-10', category: 'Entertainment' });
// Sam joins April 15
addEqualExpense({ desc: 'Welcome Dinner for Sam', amount: 3600, payer: 'Priya', participants: ['Aisha','Rohan','Priya','Sam'], date: '2025-04-15', category: 'Food' });
addEqualExpense({ desc: 'April Electricity', amount: 1750, payer: 'Sam', participants: ['Aisha','Rohan','Priya','Sam'], date: '2025-04-20', category: 'Utilities' });
addEqualExpense({ desc: 'April Water Bill', amount: 450, payer: 'Aisha', participants: ['Aisha','Rohan','Priya','Sam'], date: '2025-04-25', category: 'Utilities' });

// May expenses
addEqualExpense({ desc: 'May Groceries', amount: 4200, payer: 'Rohan', participants: ['Aisha','Rohan','Priya','Sam'], date: '2025-05-05', category: 'Food' });
addEqualExpense({ desc: 'May Electricity', amount: 1900, payer: 'Priya', participants: ['Aisha','Rohan','Priya','Sam'], date: '2025-05-15', category: 'Utilities' });
addEqualExpense({ desc: 'May Internet', amount: 999, payer: 'Sam', participants: ['Aisha','Rohan','Priya','Sam'], date: '2025-05-20', category: 'Utilities' });

console.log('\n✅ Seeding complete!');
console.log('\nDemo login credentials (all password: flatmate123):');
USERS.forEach(u => console.log(`  ${u.name.padEnd(8)} → ${u.email}`));
console.log('\nGroup: Sunrise Flat (id=' + groupId + ')');
