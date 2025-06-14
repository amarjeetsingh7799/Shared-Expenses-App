'use strict';
/**
 * balanceCalculator.js
 * 
 * Core financial logic for the Shared Expenses App.
 * 
 * Balance formula (per user U in group G):
 *   net = paid - owed - settlements_out + settlements_in
 *
 * Where:
 *   paid           = SUM(expenses.amount_inr) WHERE paid_by = U, group = G, not deleted, not settlement
 *   owed           = SUM(expense_splits.owed_amount) WHERE user_id = U, expense in G, same filters
 *   settlements_out = SUM(settlements.amount) WHERE paid_by = U, group = G
 *   settlements_in  = SUM(settlements.amount) WHERE paid_to = U, group = G
 */

const { getDB } = require('../db/init');

// No EPSILON needed for integer comparison!

/**
 * calculateGroupBalances(groupId)
 * Returns an array of balance objects, one per member (including past members).
 *
 * @param {number} groupId
 * @returns {Array<{user: Object, net_balance: number, paid_total: number, owed_total: number, settlements_out: number, settlements_in: number}>}
 */
function calculateGroupBalances(groupId) {
  const db = getDB();

  // All members who ever belonged to this group (including Meera who left)
  const members = db.prepare(`
    SELECT DISTINCT u.id, u.name, u.email, u.avatar_color,
           gm.joined_at, gm.left_at
    FROM users u
    JOIN group_members gm ON gm.user_id = u.id
    WHERE gm.group_id = ?
    ORDER BY u.name
  `).all(groupId);

  // Initialize balances map using cents
  const balances = {};
  members.forEach(m => {
    balances[m.id] = {
      user: { id: m.id, name: m.name, email: m.email, avatar_color: m.avatar_color, joined_at: m.joined_at, left_at: m.left_at },
      paid_total_cents: 0,
      owed_total_cents: 0,
      settlements_out_cents: 0,
      settlements_in_cents: 0,
      net_balance_cents: 0
    };
  });

  // What each person PAID (excluding deleted and settlement-type expenses)
  const paid = db.prepare(`
    SELECT paid_by AS user_id, SUM(amount_inr) AS total
    FROM expenses
    WHERE group_id = ?
      AND is_deleted = 0
      AND is_settlement = 0
    GROUP BY paid_by
  `).all(groupId);

  paid.forEach(p => {
    if (balances[p.user_id]) {
      balances[p.user_id].paid_total_cents = p.total || 0;
    }
  });

  // What each person OWES (from expense_splits, same filters)
  const owed = db.prepare(`
    SELECT es.user_id, SUM(es.owed_amount) AS total
    FROM expense_splits es
    JOIN expenses e ON e.id = es.expense_id
    WHERE e.group_id = ?
      AND e.is_deleted = 0
      AND e.is_settlement = 0
    GROUP BY es.user_id
  `).all(groupId);

  owed.forEach(o => {
    if (balances[o.user_id]) {
      balances[o.user_id].owed_total_cents = o.total || 0;
    }
  });

  // Settlements PAID OUT
  const settledOut = db.prepare(`
    SELECT paid_by AS user_id, SUM(amount) AS total
    FROM settlements
    WHERE group_id = ?
    GROUP BY paid_by
  `).all(groupId);

  settledOut.forEach(s => {
    if (balances[s.user_id]) {
      balances[s.user_id].settlements_out_cents = s.total || 0;
    }
  });

  // Settlements RECEIVED
  const settledIn = db.prepare(`
    SELECT paid_to AS user_id, SUM(amount) AS total
    FROM settlements
    WHERE group_id = ?
    GROUP BY paid_to
  `).all(groupId);

  settledIn.forEach(s => {
    if (balances[s.user_id]) {
      balances[s.user_id].settlements_in_cents = s.total || 0;
    }
  });

  // Compute net balance in cents, then map to final output format for API
  return Object.values(balances).map(b => {
    b.net_balance_cents = b.paid_total_cents - b.owed_total_cents - b.settlements_out_cents + b.settlements_in_cents;
    return {
      user: b.user,
      paid_total: b.paid_total_cents / 100,
      owed_total: b.owed_total_cents / 100,
      settlements_out: b.settlements_out_cents / 100,
      settlements_in: b.settlements_in_cents / 100,
      net_balance: b.net_balance_cents / 100,
      _net_balance_cents: b.net_balance_cents // Keep internal copy for minimizeTransactions
    };
  });
}

/**
 * minimizeTransactions(balances)
 * Greedy debt minimization.
 *
 * Algorithm:
 *   1. Split users into debtors (net < 0) and creditors (net > 0)
 *   2. Sort debtors descending by debt amount, creditors descending by credit
 *   3. Match largest debtor with largest creditor
 *   4. Record payment = min(debtor.amount, creditor.amount)
 *   5. Subtract from both; advance the pointer that hits zero
 *   6. Repeat until all settled
 *
 * This is O(n log n) and provably produces optimal results for up to ~10 members.
 *
 * @param {Array} balances - output of calculateGroupBalances
 * @returns {Array<{from_user: Object, to_user: Object, amount: number}>}
 */
function minimizeTransactions(balances) {
  const debtors = balances
    .filter(b => b._net_balance_cents < 0)
    .map(b => ({ user: b.user, amount_cents: -b._net_balance_cents }))
    .sort((a, b) => b.amount_cents - a.amount_cents); // largest debt first

  const creditors = balances
    .filter(b => b._net_balance_cents > 0)
    .map(b => ({ user: b.user, amount_cents: b._net_balance_cents }))
    .sort((a, b) => b.amount_cents - a.amount_cents); // largest credit first

  const transactions = [];
  let i = 0;
  let j = 0;

  while (i < debtors.length && j < creditors.length) {
    const payment_cents = Math.min(debtors[i].amount_cents, creditors[j].amount_cents);

    if (payment_cents > 0) {
      transactions.push({
        from_user: debtors[i].user,
        to_user: creditors[j].user,
        amount: payment_cents / 100 // format for API
      });
    }

    debtors[i].amount_cents -= payment_cents;
    creditors[j].amount_cents -= payment_cents;

    // Advance pointers for whichever side is settled
    if (debtors[i].amount_cents === 0) i++;
    if (creditors[j].amount_cents === 0) j++;
  }

  return transactions;
}

/**
 * getUserExpenseDetail(userId, groupId)
 * Returns a detailed breakdown of every expense in the group for a specific user.
 * Used for Rohan's "show me exactly what makes up my balance" requirement.
 *
 * @param {number} userId
 * @param {number} groupId
 * @returns {Array<{expense: Object, role: string, amount: number}>}
 */
function getUserExpenseDetail(userId, groupId) {
  const db = getDB();

  // Get all expenses in the group
  const expenses = db.prepare(`
    SELECT e.*, u.name AS payer_name, u.avatar_color AS payer_color
    FROM expenses e
    JOIN users u ON u.id = e.paid_by
    WHERE e.group_id = ?
      AND e.is_deleted = 0
      AND e.is_settlement = 0
    ORDER BY e.expense_date DESC
  `).all(groupId);

  const result = [];

  expenses.forEach(expense => {
    // Get this user's split for this expense
    const split = db.prepare(`
      SELECT owed_amount FROM expense_splits
      WHERE expense_id = ? AND user_id = ?
    `).get(expense.id, userId);

    if (!split && expense.paid_by !== userId) {
      // User is not involved in this expense at all
      return;
    }

    // Get all splits for this expense (for display)
    const allSplits = db.prepare(`
      SELECT es.owed_amount, u.name, u.id
      FROM expense_splits es
      JOIN users u ON u.id = es.user_id
      WHERE es.expense_id = ?
    `).all(expense.id);

    let contribution_cents = 0;
    let role = 'participant';

    if (expense.paid_by === userId) {
      // User paid: they get credited the full amount
      contribution_cents = expense.amount_inr;
      role = 'payer';
      if (split) {
        // But they also owe their own share
        contribution_cents -= split.owed_amount;
      }
    } else if (split) {
      // User owes money
      contribution_cents = -split.owed_amount;
      role = 'participant';
    }

    result.push({
      expense: {
        ...expense,
        amount_inr: expense.amount_inr / 100,
        amount_raw: expense.amount_raw / 100,
        splits: allSplits.map(s => ({ ...s, owed_amount: s.owed_amount / 100 }))
      },
      role,
      net_contribution: contribution_cents / 100,
      owed_amount: split ? (split.owed_amount / 100) : 0,
      paid_amount: expense.paid_by === userId ? (expense.amount_inr / 100) : 0
    });
  });

  return result;
}

module.exports = { calculateGroupBalances, minimizeTransactions, getUserExpenseDetail };
