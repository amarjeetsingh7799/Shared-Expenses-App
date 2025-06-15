import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import Navbar from '../components/Navbar.jsx';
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
  return `₹${Math.abs(n).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
}

function CreateGroupModal({ onClose, onCreated }) {
  const [form, setForm] = useState({ name: '', description: '' });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    if (!form.name.trim()) {
      setError('Group name is required');
      return;
    }
    setLoading(true);
    try {
      const data = await api.post('/groups', { name: form.name.trim(), description: form.description.trim() });
      onCreated(data.group || data);
      onClose();
    } catch (err) {
      setError(err.message || 'Failed to create group');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()} style={{ animation: 'bounceIn 0.3s ease' }}>
        <div className="modal-header">
          <h3 className="modal-title">✨ Create New Group</h3>
          <button className="modal-close" onClick={onClose}>×</button>
        </div>
        <div className="modal-body">
          {error && (
            <div className="alert alert-error">
              <span>⚠</span>
              <span>{error}</span>
            </div>
          )}
          <div className="form-group">
            <label className="label">Group Name *</label>
            <input
              className="input"
              placeholder="e.g. Indira Nagar Flat, Goa Trip 2025"
              value={form.name}
              onChange={(e) => { setForm((f) => ({ ...f, name: e.target.value })); setError(''); }}
              autoFocus
            />
          </div>
          <div className="form-group">
            <label className="label">Description (optional)</label>
            <textarea
              className="input"
              placeholder="What is this group for?"
              value={form.description}
              onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
              style={{ minHeight: 80 }}
            />
          </div>
        </div>
        <div className="modal-footer">
          <button className="btn btn-secondary" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" onClick={handleSubmit} disabled={loading}>
            {loading ? <><span className="loading-spinner-sm" /> Creating…</> : 'Create Group'}
          </button>
        </div>
      </div>
    </div>
  );
}

function GroupCard({ group, onClick }) {
  const members = group.members || [];
  const balance = parseFloat(group.my_balance || group.myBalance || 0);
  const lastExpense = group.last_expense || group.lastExpense;

  return (
    <div
      className="glass-card"
      style={{ padding: '1.5rem', cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: '1rem' }}
      onClick={onClick}
    >
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '1rem' }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h3 style={{ fontSize: '1.1rem', fontWeight: 700, marginBottom: '0.25rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {group.name}
          </h3>
          {group.description && (
            <p style={{ fontSize: '0.8rem', color: 'var(--color-text-dim)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {group.description}
            </p>
          )}
        </div>
        <div
          style={{
            width: 40, height: 40, borderRadius: 'var(--radius-md)',
            background: 'rgba(99,102,241,0.15)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: '1.2rem', flexShrink: 0,
          }}
        >
          🏠
        </div>
      </div>

      {/* Members */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div className="avatar-stack">
          {members.slice(0, 5).map((m, i) => (
            <div
              key={m.user_id || m.id || i}
              className="avatar avatar-sm"
              title={m.name}
              style={{ background: getColor(m.name) }}
            >
              {initials(m.name)}
            </div>
          ))}
          {members.length > 5 && (
            <div
              className="avatar avatar-sm"
              style={{ background: 'var(--color-surface3)' }}
            >
              +{members.length - 5}
            </div>
          )}
        </div>
        <span style={{ fontSize: '0.75rem', color: 'var(--color-text-dim)' }}>
          {members.length} member{members.length !== 1 ? 's' : ''}
        </span>
      </div>

      {/* Last expense */}
      {lastExpense && (
        <div style={{
          padding: '0.5rem 0.75rem',
          background: 'rgba(17,24,39,0.5)',
          borderRadius: 'var(--radius-sm)',
          fontSize: '0.75rem',
          color: 'var(--color-text-muted)',
        }}>
          <span style={{ color: 'var(--color-text-dim)' }}>Last: </span>
          {lastExpense.description} · {formatCurrency(lastExpense.amount_inr)}
        </div>
      )}

      {/* Balance */}
      <div style={{
        padding: '0.75rem',
        background: balance >= 0 ? 'var(--color-success-bg)' : 'var(--color-error-bg)',
        border: `1px solid ${balance >= 0 ? 'rgba(16,185,129,0.25)' : 'rgba(239,68,68,0.25)'}`,
        borderRadius: 'var(--radius-md)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
      }}>
        <span style={{ fontSize: '0.75rem', fontWeight: 600, color: balance >= 0 ? 'var(--color-success)' : 'var(--color-error)' }}>
          {balance >= 0 ? '💚 You are owed' : '🔴 You owe'}
        </span>
        <span style={{ fontSize: '1rem', fontWeight: 800, color: balance >= 0 ? 'var(--color-success)' : 'var(--color-error)' }}>
          {formatCurrency(balance)}
        </span>
      </div>
    </div>
  );
}

export default function Dashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [groups, setGroups] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [stats, setStats] = useState({ totalGroups: 0, totalExpenses: 0, netBalance: 0 });

  const fetchGroups = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.get('/groups');
      const list = Array.isArray(data) ? data : (data.groups || []);
      setGroups(list);

      let netBalance = 0;
      let totalExpenses = 0;
      list.forEach((g) => {
        netBalance += parseFloat(g.my_balance || g.myBalance || 0);
        totalExpenses += parseInt(g.expense_count || g.expenseCount || 0, 10);
      });
      setStats({ totalGroups: list.length, totalExpenses, netBalance });
    } catch (err) {
      console.error('Failed to fetch groups', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchGroups();
  }, [fetchGroups]);

  const greeting = () => {
    const h = new Date().getHours();
    if (h < 12) return 'Good morning';
    if (h < 17) return 'Good afternoon';
    return 'Good evening';
  };

  return (
    <>
      <Navbar />
      <div className="page-wrapper">
        <div className="page-container">
          {/* Welcome + Stats */}
          <div className="page-header" style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
            <div>
              <h1 className="page-title">
                {greeting()},{' '}
                <span className="text-gradient">{user?.name?.split(' ')[0] || 'there'}</span> 👋
              </h1>
              <p className="page-subtitle">Here's your expense overview across all groups</p>
            </div>

            {/* Quick Stats */}
            <div className="grid-3" style={{ gap: '1rem' }}>
              <div className="stat-card">
                <div className="stat-icon">🏠</div>
                <div className="stat-label">Total Groups</div>
                <div className="stat-value" style={{ color: 'var(--color-accent)' }}>{stats.totalGroups}</div>
                <div className="stat-subtext">Active groups you're part of</div>
              </div>
              <div className="stat-card">
                <div className="stat-icon">📊</div>
                <div className="stat-label">Total Expenses</div>
                <div className="stat-value">{stats.totalExpenses.toLocaleString()}</div>
                <div className="stat-subtext">Across all your groups</div>
              </div>
              <div className="stat-card">
                <div className="stat-icon">{stats.netBalance >= 0 ? '💚' : '🔴'}</div>
                <div className="stat-label">Net Balance</div>
                <div
                  className="stat-value"
                  style={{ color: stats.netBalance >= 0 ? 'var(--color-success)' : 'var(--color-error)', fontSize: '1.75rem' }}
                >
                  {stats.netBalance >= 0 ? '+' : '-'}{formatCurrency(stats.netBalance)}
                </div>
                <div className="stat-subtext">
                  {stats.netBalance >= 0 ? 'Others owe you' : 'You owe others'}
                </div>
              </div>
            </div>
          </div>

          {/* Groups Grid */}
          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1.5rem' }}>
              <h2 style={{ fontSize: '1.25rem', fontWeight: 700 }}>Your Groups</h2>
              <button
                className="btn btn-primary btn-sm"
                onClick={() => setShowCreateModal(true)}
              >
                + New Group
              </button>
            </div>

            {loading ? (
              <div className="grid-auto">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="glass-card" style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                    <div className="shimmer" style={{ height: 20, width: '60%' }} />
                    <div className="shimmer" style={{ height: 14, width: '80%' }} />
                    <div className="shimmer" style={{ height: 36 }} />
                    <div className="shimmer" style={{ height: 48 }} />
                  </div>
                ))}
              </div>
            ) : groups.length === 0 ? (
              <div className="glass-card-static" style={{ padding: '4rem 2rem', textAlign: 'center' }}>
                <div className="empty-state">
                  <div className="empty-state-icon">🏠</div>
                  <div className="empty-state-title">No groups yet</div>
                  <div className="empty-state-text">
                    Create your first group to start tracking shared expenses
                  </div>
                  <button
                    className="btn btn-primary"
                    style={{ marginTop: '1rem' }}
                    onClick={() => setShowCreateModal(true)}
                  >
                    Create Your First Group
                  </button>
                </div>
              </div>
            ) : (
              <div className="grid-auto">
                {groups.map((group) => (
                  <GroupCard
                    key={group.id}
                    group={group}
                    onClick={() => navigate(`/groups/${group.id}`)}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* FAB */}
      <button className="fab" onClick={() => setShowCreateModal(true)} title="New Group">
        +
      </button>

      {showCreateModal && (
        <CreateGroupModal
          onClose={() => setShowCreateModal(false)}
          onCreated={(newGroup) => setGroups((prev) => [newGroup, ...prev])}
        />
      )}
    </>
  );
}
