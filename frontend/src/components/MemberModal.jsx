import React, { useState } from 'react';
import api from '../api/client.js';

export default function MemberModal({ groupId, onClose, onSaved }) {
  const today = new Date().toISOString().split('T')[0];

  const [form, setForm] = useState({
    email: '',
    user_id: '',
    joined_at: today,
  });
  const [searched, setSearched] = useState(false);
  const [foundUser, setFoundUser] = useState(null);
  const [searching, setSearching] = useState(false);
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState('');

  function handleChange(field, value) {
    setForm((f) => ({ ...f, [field]: value }));
    setErrors((e) => ({ ...e, [field]: '' }));
    setApiError('');
    if (field === 'email') {
      setFoundUser(null);
      setSearched(false);
    }
  }

  // Search user by email — try GET /api/auth/me won't work here,
  // so we post a dummy request or directly allow user_id input
  // as a fallback for self-hosted. We provide both approaches.
  async function handleSearch(e) {
    e.preventDefault();
    if (!form.email.trim()) {
      setErrors({ email: 'Enter an email to search' });
      return;
    }
    setSearching(true);
    setApiError('');
    try {
      // Try searching via a users endpoint if it exists
      const data = await api.get(`/users?email=${encodeURIComponent(form.email.trim())}`);
      const user = Array.isArray(data) ? data[0] : (data.user || data.users?.[0] || data);
      if (user && (user.id || user.user_id)) {
        setFoundUser(user);
        setForm((f) => ({ ...f, user_id: String(user.id || user.user_id) }));
      } else {
        setFoundUser(null);
        setApiError('No user found with that email');
      }
    } catch {
      // Fallback: let them enter user_id manually
      setFoundUser(null);
      setApiError('User lookup unavailable. Enter User ID manually below.');
    } finally {
      setSearched(true);
      setSearching(false);
    }
  }

  function validate() {
    const e = {};
    if (!form.user_id.trim()) e.user_id = 'User ID is required (search by email first)';
    if (!form.joined_at) e.joined_at = 'Joined date is required';
    return e;
  }

  async function handleSubmit(e) {
    e.preventDefault();
    const errs = validate();
    if (Object.keys(errs).length > 0) {
      setErrors(errs);
      return;
    }
    setLoading(true);
    try {
      await api.post(`/groups/${groupId}/members`, {
        user_id: form.user_id.trim(),
        joined_at: form.joined_at,
      });
      onSaved();
    } catch (err) {
      setApiError(err.message || 'Failed to add member');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3 className="modal-title">👥 Add Member</h3>
          <button className="modal-close" onClick={onClose}>×</button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="modal-body">
            {apiError && (
              <div className="alert alert-error">
                <span>⚠</span>
                <span>{apiError}</span>
              </div>
            )}

            {/* Membership date note */}
            <div className="alert alert-info" style={{ fontSize: '0.8rem' }}>
              <span>ℹ</span>
              <div>
                <strong>Note:</strong> The join date determines which expenses affect this member's balance.
                Only expenses created on or after the join date (and before any leave date) are included in their balance calculations.
              </div>
            </div>

            {/* Email search */}
            <div className="form-group">
              <label className="label">Search by Email</label>
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <input
                  className={`input${errors.email ? ' input-error' : ''}`}
                  type="email"
                  placeholder="member@example.com"
                  value={form.email}
                  onChange={(e) => handleChange('email', e.target.value)}
                  style={{ flex: 1 }}
                />
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={handleSearch}
                  disabled={searching}
                >
                  {searching ? <span className="loading-spinner-sm" /> : '🔍 Find'}
                </button>
              </div>
              {errors.email && <span className="error-text">{errors.email}</span>}
            </div>

            {/* Found user display */}
            {foundUser && (
              <div style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.75rem',
                padding: '0.75rem 1rem',
                background: 'var(--color-success-bg)',
                border: '1px solid rgba(16,185,129,0.25)',
                borderRadius: 'var(--radius-md)',
              }}>
                <span style={{ fontSize: '1.25rem' }}>✅</span>
                <div>
                  <div style={{ fontWeight: 700, color: 'var(--color-success)', fontSize: '0.9rem' }}>
                    {foundUser.name}
                  </div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>
                    {foundUser.email} · ID: {foundUser.id || foundUser.user_id}
                  </div>
                </div>
              </div>
            )}

            {/* Manual User ID */}
            <div className="form-group">
              <label className="label">User ID *</label>
              <input
                className={`input${errors.user_id ? ' input-error' : ''}`}
                type="text"
                placeholder="Enter user ID (auto-filled on search)"
                value={form.user_id}
                onChange={(e) => handleChange('user_id', e.target.value)}
              />
              {errors.user_id && <span className="error-text">{errors.user_id}</span>}
            </div>

            {/* Joined date */}
            <div className="form-group">
              <label className="label">Date Joined *</label>
              <input
                className={`input${errors.joined_at ? ' input-error' : ''}`}
                type="date"
                value={form.joined_at}
                onChange={(e) => handleChange('joined_at', e.target.value)}
              />
              {errors.joined_at && <span className="error-text">{errors.joined_at}</span>}
              <span style={{ fontSize: '0.75rem', color: 'var(--color-text-dim)' }}>
                Expenses before this date will not affect the member's balance
              </span>
            </div>
          </div>

          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={loading}>
              {loading ? <><span className="loading-spinner-sm" /> Adding…</> : '+ Add to Group'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
