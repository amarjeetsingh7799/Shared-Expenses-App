import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import Navbar from '../components/Navbar.jsx';
import ExpenseModal from '../components/ExpenseModal.jsx';
import SettlementModal from '../components/SettlementModal.jsx';
import MemberModal from '../components/MemberModal.jsx';
import BalanceSummary from '../components/BalanceSummary.jsx';
import api from '../api/client.js';

const AVATAR_COLORS = [
  '#6366f1', '#8b5cf6', '#10b981', '#f59e0b',
  '#ef4444', '#3b82f6', '#ec4899', '#14b8a6',
];

function getColor(name) {
  if (!name) return AVATAR_COLORS[0];
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h + name.charCodeAt(i)) % AVATAR_COLORS.length;
  return AVATAR_COLORS[h];
}

function initials(name) {
  if (!name) return '?';
  return name.split(' ').map((w) => w[0]).join('').toUpperCase().slice(0, 2);
}

function formatCurrency(val) {
  if (val == null) return '₹0';
  const n = parseFloat(val);
  if (isNaN(n)) return '₹0';
  return `₹${Math.abs(n).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
}

function formatDate(dateStr) {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

const CATEGORY_ICONS = {
  Food: '🍕', Utilities: '⚡', Rent: '🏠',
  Transport: '🚌', Entertainment: '🎬', Other: '📦',
};

/* ============================================================
   Tab: Expenses
   ============================================================ */
function ExpensesTab({ groupId, members, currentUser }) {
  const [expenses, setExpenses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [expandedId, setExpandedId] = useState(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [editExpense, setEditExpense] = useState(null);

  const fetchExpenses = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.get(`/expenses/group/${groupId}`);
      const list = Array.isArray(data) ? data : (data.expenses || []);
      setExpenses(list);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [groupId]);

  useEffect(() => { fetchExpenses(); }, [fetchExpenses]);

  const filtered = expenses.filter((e) => {
    const matchSearch = !search || e.description?.toLowerCase().includes(search.toLowerCase());
    const matchCat = !categoryFilter || e.category === categoryFilter;
    const matchFrom = !dateFrom || new Date(e.expense_date) >= new Date(dateFrom);
    const matchTo = !dateTo || new Date(e.expense_date) <= new Date(dateTo);
    return matchSearch && matchCat && matchFrom && matchTo;
  });

  async function handleDelete(id) {
    if (!window.confirm('Delete this expense?')) return;
    try {
      await api.delete(`/expenses/${id}`);
      setExpenses((prev) => prev.filter((e) => e.id !== id));
    } catch (err) {
      alert('Failed to delete expense: ' + err.message);
    }
  }

  const myId = currentUser?.id || currentUser?.user_id;

  function getMyShare(expense) {
    const splits = expense.splits || expense.expense_splits || [];
    const mySplit = splits.find((s) => s.user_id === myId);
    return mySplit ? parseFloat(mySplit.owed_amount || 0) : null;
  }

  function getMemberName(userId) {
    const m = members.find((m) => (m.user_id || m.id) === userId);
    return m?.name || 'Unknown';
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* Controls */}
      <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'center' }}>
        <input
          className="input input-sm"
          style={{ flex: '1 1 200px', minWidth: 0 }}
          placeholder="🔍 Search expenses…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          className="input input-sm"
          style={{ flex: '0 0 140px' }}
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
        >
          <option value="">All Categories</option>
          {['Food', 'Utilities', 'Rent', 'Transport', 'Entertainment', 'Other'].map((c) => (
            <option key={c} value={c}>{CATEGORY_ICONS[c]} {c}</option>
          ))}
        </select>
        <input
          className="input input-sm"
          style={{ flex: '0 0 130px' }}
          type="date"
          value={dateFrom}
          onChange={(e) => setDateFrom(e.target.value)}
          title="From date"
        />
        <input
          className="input input-sm"
          style={{ flex: '0 0 130px' }}
          type="date"
          value={dateTo}
          onChange={(e) => setDateTo(e.target.value)}
          title="To date"
        />
        <button className="btn btn-primary btn-sm" onClick={() => setShowAddModal(true)}>
          + Add Expense
        </button>
      </div>

      {/* Expense List */}
      {loading ? (
        <div className="spinner-container"><div className="loading-spinner" /></div>
      ) : filtered.length === 0 ? (
        <div className="glass-card-static" style={{ padding: '3rem', textAlign: 'center' }}>
          <div className="empty-state">
            <div className="empty-state-icon">💸</div>
            <div className="empty-state-title">No expenses found</div>
            <div className="empty-state-text">
              {search || categoryFilter ? 'Try clearing your filters' : 'Add the first expense for this group'}
            </div>
            {!search && !categoryFilter && (
              <button className="btn btn-primary" style={{ marginTop: '1rem' }} onClick={() => setShowAddModal(true)}>
                Add First Expense
              </button>
            )}
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
          {filtered.map((expense) => {
            const isExpanded = expandedId === expense.id;
            const myShare = getMyShare(expense);
            const paidByMe = expense.paid_by === myId;
            const splits = expense.splits || expense.expense_splits || [];

            return (
              <div
                key={expense.id}
                className={`expense-card${isExpanded ? ' expanded' : ''}`}
                onClick={() => setExpandedId(isExpanded ? null : expense.id)}
              >
                <div className="expense-card-main">
                  <div className="expense-card-icon">
                    {CATEGORY_ICONS[expense.category] || '📦'}
                  </div>
                  <div className="expense-card-info">
                    <div className="expense-card-title">{expense.description}</div>
                    <div className="expense-card-meta">
                      <span style={{ fontSize: '0.75rem', color: 'var(--color-text-dim)' }}>
                        {formatDate(expense.expense_date)}
                      </span>
                      <div
                        className="avatar avatar-sm"
                        title={getMemberName(expense.paid_by)}
                        style={{ background: getColor(getMemberName(expense.paid_by)) }}
                      >
                        {initials(getMemberName(expense.paid_by))}
                      </div>
                      <span style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>
                        {paidByMe ? 'You paid' : `${getMemberName(expense.paid_by)} paid`}
                      </span>
                      <span className="badge badge-accent" style={{ fontSize: '0.65rem' }}>
                        {expense.split_type}
                      </span>
                      {expense.category && (
                        <span className="badge badge-neutral" style={{ fontSize: '0.65rem' }}>
                          {expense.category}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="expense-card-amount">
                    <div className="expense-card-total" style={{ color: 'var(--color-text)' }}>
                      {formatCurrency(expense.amount_inr)}
                    </div>
                    {myShare !== null && (
                      <div
                        className="expense-card-share"
                        style={{ color: paidByMe ? 'var(--color-success)' : 'var(--color-error)' }}
                      >
                        {paidByMe ? `+${formatCurrency(expense.amount_inr - myShare)}` : `-${formatCurrency(myShare)}`}
                      </div>
                    )}
                  </div>
                </div>

                {/* Expanded Detail */}
                {isExpanded && (
                  <div className="expense-detail-panel" onClick={(e) => e.stopPropagation()}>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1.5rem' }}>
                      {/* Split breakdown */}
                      <div>
                        <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--color-text-dim)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '0.75rem' }}>
                          Split Breakdown
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                          {splits.map((s) => {
                            const name = getMemberName(s.user_id);
                            return (
                              <div key={s.user_id} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.85rem' }}>
                                <div className="avatar avatar-sm" style={{ background: getColor(name) }}>
                                  {initials(name)}
                                </div>
                                <span style={{ flex: 1, color: 'var(--color-text)' }}>{name}</span>
                                <span style={{ fontWeight: 700, color: s.user_id === expense.paid_by ? 'var(--color-success)' : 'var(--color-text-muted)' }}>
                                  {formatCurrency(s.owed_amount)}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      {/* Expense details */}
                      <div>
                        <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--color-text-dim)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '0.75rem' }}>
                          Details
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', fontSize: '0.8rem' }}>
                          {expense.currency && expense.currency !== 'INR' && (
                            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                              <span style={{ color: 'var(--color-text-dim)' }}>Original</span>
                              <span>{expense.currency} {expense.amount_raw}</span>
                            </div>
                          )}
                          {expense.fx_rate && expense.currency !== 'INR' && (
                            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                              <span style={{ color: 'var(--color-text-dim)' }}>FX Rate</span>
                              <span>{expense.fx_rate}</span>
                            </div>
                          )}
                          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                            <span style={{ color: 'var(--color-text-dim)' }}>INR Amount</span>
                            <span style={{ fontWeight: 700 }}>{formatCurrency(expense.amount_inr)}</span>
                          </div>
                          {expense.notes && (
                            <div style={{ marginTop: '0.5rem', padding: '0.5rem', background: 'rgba(17,24,39,0.5)', borderRadius: '6px', color: 'var(--color-text-muted)' }}>
                              📝 {expense.notes}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Actions */}
                    <div style={{ display: 'flex', gap: '0.5rem', marginTop: '1rem', justifyContent: 'flex-end' }}>
                      <button
                        className="btn btn-secondary btn-sm"
                        onClick={(e) => { e.stopPropagation(); setEditExpense(expense); }}
                      >
                        ✏️ Edit
                      </button>
                      <button
                        className="btn btn-danger btn-sm"
                        onClick={(e) => { e.stopPropagation(); handleDelete(expense.id); }}
                      >
                        🗑 Delete
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {showAddModal && (
        <ExpenseModal
          groupId={groupId}
          members={members}
          currentUser={currentUser}
          onClose={() => setShowAddModal(false)}
          onSaved={() => { setShowAddModal(false); fetchExpenses(); }}
        />
      )}

      {editExpense && (
        <ExpenseModal
          groupId={groupId}
          members={members}
          currentUser={currentUser}
          expense={editExpense}
          onClose={() => setEditExpense(null)}
          onSaved={() => { setEditExpense(null); fetchExpenses(); }}
        />
      )}
    </div>
  );
}

/* ============================================================
   Tab: Balances
   ============================================================ */
function BalancesTab({ groupId, members }) {
  const [balances, setBalances] = useState([]);
  const [settlements, setSettlements] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showSettlementModal, setShowSettlementModal] = useState(false);
  const [prefill, setPrefill] = useState(null);

  useEffect(() => {
    async function fetchAll() {
      setLoading(true);
      try {
        const [balData, sData] = await Promise.all([
          api.get(`/groups/${groupId}/balances`),
          api.get(`/groups/${groupId}/settlements-needed`),
        ]);
        const balList = Array.isArray(balData) ? balData : (balData.balances || []);
        const settList = Array.isArray(sData) ? sData : (sData.settlements || []);
        setBalances(balList);
        setSettlements(settList);
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    }
    fetchAll();
  }, [groupId]);

  function getMemberName(userId) {
    const m = members.find((m) => (m.user_id || m.id) === userId);
    return m?.name || `User ${userId}`;
  }

  if (loading) return <div className="spinner-container"><div className="loading-spinner" /></div>;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      {/* Balance bar chart */}
      {balances.length > 0 && (
        <div className="glass-card-static" style={{ padding: '1.5rem' }}>
          <h3 style={{ fontSize: '1rem', fontWeight: 700, marginBottom: '1.25rem' }}>Balance Overview</h3>
          <BalanceSummary balances={balances} getMemberName={getMemberName} />
        </div>
      )}

      {/* Who owes whom */}
      <div className="glass-card-static" style={{ padding: '1.5rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1.25rem' }}>
          <h3 style={{ fontSize: '1rem', fontWeight: 700 }}>Settlements Needed</h3>
          <button
            className="btn btn-primary btn-sm"
            onClick={() => { setPrefill(null); setShowSettlementModal(true); }}
          >
            + Record Payment
          </button>
        </div>

        {settlements.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '2rem', color: 'var(--color-text-muted)' }}>
            <div style={{ fontSize: '2rem', marginBottom: '0.5rem' }}>✅</div>
            <div style={{ fontWeight: 600 }}>All settled up!</div>
            <div style={{ fontSize: '0.85rem', marginTop: '0.25rem' }}>No payments needed right now</div>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            {settlements.map((s, i) => (
              <div key={i} className="settlement-item">
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flex: 1 }}>
                  <div className="avatar avatar-sm" style={{ background: getColor(getMemberName(s.from || s.paid_by)) }}>
                    {initials(getMemberName(s.from || s.paid_by))}
                  </div>
                  <span style={{ fontWeight: 600, fontSize: '0.9rem' }}>{getMemberName(s.from || s.paid_by)}</span>
                  <span style={{ color: 'var(--color-text-dim)', fontSize: '0.85rem' }}>pays</span>
                  <div className="avatar avatar-sm" style={{ background: getColor(getMemberName(s.to || s.paid_to)) }}>
                    {initials(getMemberName(s.to || s.paid_to))}
                  </div>
                  <span style={{ fontWeight: 600, fontSize: '0.9rem' }}>{getMemberName(s.to || s.paid_to)}</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                  <span style={{ fontSize: '1.1rem', fontWeight: 800, color: 'var(--color-warning)' }}>
                    {formatCurrency(s.amount)}
                  </span>
                  <button
                    className="btn btn-success btn-sm"
                    onClick={() => {
                      setPrefill({
                        paid_by: s.from || s.paid_by,
                        paid_to: s.to || s.paid_to,
                        amount: s.amount,
                      });
                      setShowSettlementModal(true);
                    }}
                  >
                    Mark Settled
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {showSettlementModal && (
        <SettlementModal
          groupId={groupId}
          members={members}
          prefill={prefill}
          onClose={() => setShowSettlementModal(false)}
          onSaved={() => {
            setShowSettlementModal(false);
            // Refresh
            setLoading(true);
            Promise.all([
              api.get(`/groups/${groupId}/balances`),
              api.get(`/groups/${groupId}/settlements-needed`),
            ]).then(([b, s]) => {
              setBalances(Array.isArray(b) ? b : (b.balances || []));
              setSettlements(Array.isArray(s) ? s : (s.settlements || []));
            }).finally(() => setLoading(false));
          }}
        />
      )}
    </div>
  );
}

/* ============================================================
   Tab: Members
   ============================================================ */
function MembersTab({ groupId, members, onMembersChange }) {
  const [showAddModal, setShowAddModal] = useState(false);

  async function handleRemove(userId) {
    if (!window.confirm('Remove this member from the group?')) return;
    try {
      await api.delete(`/groups/${groupId}/members/${userId}`);
      onMembersChange();
    } catch (err) {
      alert('Failed to remove member: ' + err.message);
    }
  }

  const activeMembers = members.filter((m) => !m.left_at);
  const pastMembers = members.filter((m) => m.left_at);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      <div className="glass-card-static" style={{ padding: '1.5rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1.5rem' }}>
          <h3 style={{ fontSize: '1rem', fontWeight: 700 }}>
            Active Members <span style={{ color: 'var(--color-text-dim)', fontWeight: 400 }}>({activeMembers.length})</span>
          </h3>
          <button className="btn btn-primary btn-sm" onClick={() => setShowAddModal(true)}>
            + Add Member
          </button>
        </div>

        <div className="timeline">
          {activeMembers.map((m, i) => {
            const userId = m.user_id || m.id;
            const name = m.name || 'Unknown';
            return (
              <div key={userId} className="timeline-item">
                <div
                  className="timeline-dot"
                  style={{ background: getColor(name), border: '2px solid var(--color-success)', color: '#fff' }}
                >
                  {initials(name)}
                </div>
                <div className="timeline-content">
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '1rem' }}>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        <span style={{ fontWeight: 700, fontSize: '0.95rem' }}>{name}</span>
                        <span className="badge badge-success" style={{ fontSize: '0.6rem' }}>Active</span>
                      </div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--color-text-dim)', marginTop: '0.2rem' }}>
                        {m.email && <span>{m.email} · </span>}
                        Joined {formatDate(m.joined_at)}
                      </div>
                    </div>
                    <button
                      className="btn btn-ghost btn-sm"
                      style={{ color: 'var(--color-error)', opacity: 0.7 }}
                      onClick={() => handleRemove(userId)}
                      title="Remove member"
                    >
                      🗑
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {pastMembers.length > 0 && (
        <div className="glass-card-static" style={{ padding: '1.5rem' }}>
          <h3 style={{ fontSize: '1rem', fontWeight: 700, marginBottom: '1.25rem' }}>
            Past Members <span style={{ color: 'var(--color-text-dim)', fontWeight: 400 }}>({pastMembers.length})</span>
          </h3>
          <div className="timeline">
            {pastMembers.map((m) => {
              const userId = m.user_id || m.id;
              const name = m.name || 'Unknown';
              return (
                <div key={userId} className="timeline-item">
                  <div
                    className="timeline-dot"
                    style={{ background: 'var(--color-surface3)', color: 'var(--color-text-dim)' }}
                  >
                    {initials(name)}
                  </div>
                  <div className="timeline-content">
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <span style={{ fontWeight: 600, fontSize: '0.9rem', color: 'var(--color-text-muted)' }}>{name}</span>
                      <span className="badge badge-neutral" style={{ fontSize: '0.6rem' }}>Left</span>
                    </div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--color-text-dim)', marginTop: '0.2rem' }}>
                      Joined {formatDate(m.joined_at)} · Left {formatDate(m.left_at)}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {showAddModal && (
        <MemberModal
          groupId={groupId}
          onClose={() => setShowAddModal(false)}
          onSaved={() => { setShowAddModal(false); onMembersChange(); }}
        />
      )}
    </div>
  );
}

/* ============================================================
   Tab: Settlements
   ============================================================ */
function SettlementsTab({ groupId, members }) {
  const [settlements, setSettlements] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);

  const fetchSettlements = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.get(`/settlements/group/${groupId}`);
      const list = Array.isArray(data) ? data : (data.settlements || []);
      setSettlements(list);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [groupId]);

  useEffect(() => { fetchSettlements(); }, [fetchSettlements]);

  function getMemberName(userId) {
    const m = members.find((m) => (m.user_id || m.id) === userId);
    return m?.name || `User ${userId}`;
  }

  async function handleDelete(id) {
    if (!window.confirm('Delete this settlement record?')) return;
    try {
      await api.delete(`/settlements/${id}`);
      setSettlements((prev) => prev.filter((s) => s.id !== id));
    } catch (err) {
      alert('Failed to delete settlement: ' + err.message);
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <h3 style={{ fontSize: '1rem', fontWeight: 700 }}>Settlement History</h3>
        <button className="btn btn-primary btn-sm" onClick={() => setShowModal(true)}>
          + Record Payment
        </button>
      </div>

      {loading ? (
        <div className="spinner-container"><div className="loading-spinner" /></div>
      ) : settlements.length === 0 ? (
        <div className="glass-card-static" style={{ padding: '3rem', textAlign: 'center' }}>
          <div className="empty-state">
            <div className="empty-state-icon">🤝</div>
            <div className="empty-state-title">No settlements yet</div>
            <div className="empty-state-text">Record payments when members settle debts</div>
          </div>
        </div>
      ) : (
        <div className="table-wrapper">
          <table className="table">
            <thead>
              <tr>
                <th>Date</th>
                <th>From</th>
                <th>To</th>
                <th>Amount</th>
                <th>Notes</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {settlements.map((s) => (
                <tr key={s.id}>
                  <td style={{ color: 'var(--color-text-dim)', fontSize: '0.8rem' }}>
                    {formatDate(s.settled_at)}
                  </td>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <div className="avatar avatar-sm" style={{ background: getColor(getMemberName(s.paid_by)) }}>
                        {initials(getMemberName(s.paid_by))}
                      </div>
                      <span style={{ fontSize: '0.875rem', fontWeight: 600 }}>{getMemberName(s.paid_by)}</span>
                    </div>
                  </td>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <div className="avatar avatar-sm" style={{ background: getColor(getMemberName(s.paid_to)) }}>
                        {initials(getMemberName(s.paid_to))}
                      </div>
                      <span style={{ fontSize: '0.875rem', fontWeight: 600 }}>{getMemberName(s.paid_to)}</span>
                    </div>
                  </td>
                  <td>
                    <span style={{ fontWeight: 700, color: 'var(--color-success)', fontSize: '0.95rem' }}>
                      {formatCurrency(s.amount)}
                    </span>
                  </td>
                  <td style={{ color: 'var(--color-text-muted)', fontSize: '0.8rem', maxWidth: 180 }}>
                    {s.notes || '—'}
                  </td>
                  <td>
                    <button
                      className="btn btn-danger btn-sm"
                      onClick={() => handleDelete(s.id)}
                    >
                      🗑
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {showModal && (
        <SettlementModal
          groupId={groupId}
          members={members}
          onClose={() => setShowModal(false)}
          onSaved={() => { setShowModal(false); fetchSettlements(); }}
        />
      )}
    </div>
  );
}

/* ============================================================
   GroupDetail Main
   ============================================================ */
const TABS = [
  { key: 'expenses', label: '💸 Expenses' },
  { key: 'balances', label: '⚖️ Balances' },
  { key: 'members', label: '👥 Members' },
  { key: 'settlements', label: '🤝 Settlements' },
];

export default function GroupDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [group, setGroup] = useState(null);
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('expenses');
  const [error, setError] = useState('');

  const fetchGroup = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api.get(`/groups/${id}`);
      const g = data.group || data;
      setGroup(g);
      setMembers(g.members || []);
    } catch (err) {
      setError(err.message || 'Failed to load group');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { fetchGroup(); }, [fetchGroup]);

  if (loading) {
    return (
      <>
        <Navbar />
        <div className="loading-screen" style={{ minHeight: 'calc(100vh - 64px)' }}>
          <div className="loading-spinner" />
          <p>Loading group…</p>
        </div>
      </>
    );
  }

  if (error) {
    return (
      <>
        <Navbar />
        <div className="page-wrapper">
          <div className="page-container">
            <div className="alert alert-error">
              <span>⚠</span>
              <span>{error}</span>
            </div>
            <button className="btn btn-secondary" style={{ marginTop: '1rem' }} onClick={() => navigate('/dashboard')}>
              ← Back to Dashboard
            </button>
          </div>
        </div>
      </>
    );
  }

  const activeMembers = members.filter((m) => !m.left_at);

  return (
    <>
      <Navbar />
      <div className="page-wrapper">
        <div className="page-container">
          {/* Header */}
          <div style={{ marginBottom: '2rem', animation: 'fadeIn 0.4s ease' }}>
            <button
              className="btn btn-ghost btn-sm"
              style={{ marginBottom: '1rem', paddingLeft: '0.25rem' }}
              onClick={() => navigate('/dashboard')}
            >
              ← Dashboard
            </button>

            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '1.5rem' }}>
              <div>
                <h1 style={{ fontSize: '2rem', fontWeight: 800, marginBottom: '0.4rem' }}>
                  {group?.name}
                </h1>
                {group?.description && (
                  <p style={{ color: 'var(--color-text-muted)', fontSize: '0.95rem' }}>
                    {group.description}
                  </p>
                )}
              </div>

              {/* Member avatars */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexShrink: 0 }}>
                <div className="avatar-stack">
                  {activeMembers.slice(0, 6).map((m, i) => (
                    <div
                      key={m.user_id || m.id || i}
                      className="avatar avatar-md"
                      title={m.name}
                      style={{ background: getColor(m.name) }}
                    >
                      {initials(m.name)}
                    </div>
                  ))}
                  {activeMembers.length > 6 && (
                    <div className="avatar avatar-md" style={{ background: 'var(--color-surface3)' }}>
                      +{activeMembers.length - 6}
                    </div>
                  )}
                </div>
                <span style={{ fontSize: '0.8rem', color: 'var(--color-text-dim)' }}>
                  {activeMembers.length} active
                </span>
              </div>
            </div>
          </div>

          {/* Tabs */}
          <div className="tabs-container" style={{ marginBottom: '1.5rem' }}>
            {TABS.map((tab) => (
              <button
                key={tab.key}
                className={`tab-btn${activeTab === tab.key ? ' active' : ''}`}
                onClick={() => setActiveTab(tab.key)}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Tab Content */}
          <div style={{ animation: 'slideUp 0.3s ease' }}>
            {activeTab === 'expenses' && (
              <ExpensesTab groupId={id} members={members} currentUser={user} />
            )}
            {activeTab === 'balances' && (
              <BalancesTab groupId={id} members={members} />
            )}
            {activeTab === 'members' && (
              <MembersTab groupId={id} members={members} onMembersChange={fetchGroup} />
            )}
            {activeTab === 'settlements' && (
              <SettlementsTab groupId={id} members={members} />
            )}
          </div>
        </div>
      </div>
    </>
  );
}
