import React, { useState, useEffect, useMemo } from 'react';
import api from '../api/client.js';

const CATEGORIES = ['Food', 'Utilities', 'Rent', 'Transport', 'Entertainment', 'Other'];
const SPLIT_TYPES = ['Equal', 'Exact Amounts', 'Percentage', 'Shares'];
const CURRENCIES = ['INR', 'USD'];
const CATEGORY_ICONS = {
  Food: '🍕', Utilities: '⚡', Rent: '🏠',
  Transport: '🚌', Entertainment: '🎬', Other: '📦',
};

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

/**
 * Compute per-person split amounts based on split type
 */
function computeSplits(splitType, amountINR, participants, splitValues) {
  if (!participants.length || !amountINR) return {};
  const total = parseFloat(amountINR) || 0;

  if (splitType === 'Equal') {
    const share = total / participants.length;
    return Object.fromEntries(participants.map((uid) => [uid, share]));
  }

  if (splitType === 'Exact Amounts') {
    return Object.fromEntries(participants.map((uid) => [uid, parseFloat(splitValues[uid] || 0)]));
  }

  if (splitType === 'Percentage') {
    return Object.fromEntries(
      participants.map((uid) => {
        const pct = parseFloat(splitValues[uid] || 0);
        return [uid, (pct / 100) * total];
      })
    );
  }

  if (splitType === 'Shares') {
    const totalShares = participants.reduce((sum, uid) => sum + parseFloat(splitValues[uid] || 1), 0);
    return Object.fromEntries(
      participants.map((uid) => {
        const shares = parseFloat(splitValues[uid] || 1);
        return [uid, (shares / totalShares) * total];
      })
    );
  }

  return {};
}

export default function ExpenseModal({ groupId, members, currentUser, expense, onClose, onSaved }) {
  const isEditing = !!expense;
  const today = new Date().toISOString().split('T')[0];
  const activeMembers = members.filter((m) => !m.left_at);

  const myId = currentUser?.id || currentUser?.user_id;

  // --- Form state ---
  const [description, setDescription] = useState(expense?.description || '');
  const [amountRaw, setAmountRaw] = useState(expense?.amount_raw || expense?.amount_inr || '');
  const [currency, setCurrency] = useState(expense?.currency || 'INR');
  const [fxRate, setFxRate] = useState(expense?.fx_rate || '83.5');
  const [expenseDate, setExpenseDate] = useState(expense?.expense_date?.split('T')[0] || today);
  const [paidBy, setPaidBy] = useState(
    expense?.paid_by ? String(expense.paid_by) : (myId ? String(myId) : '')
  );
  const [category, setCategory] = useState(expense?.category || 'Other');
  const [splitType, setSplitType] = useState(expense?.split_type || 'Equal');
  const [notes, setNotes] = useState(expense?.notes || '');
  const [participants, setParticipants] = useState(() => {
    if (isEditing && expense.splits?.length) {
      return expense.splits.map((s) => String(s.user_id));
    }
    return activeMembers.map((m) => String(m.user_id || m.id));
  });
  const [splitValues, setSplitValues] = useState(() => {
    if (isEditing && expense.splits?.length) {
      const vals = {};
      expense.splits.forEach((s) => { vals[String(s.user_id)] = String(s.owed_amount); });
      return vals;
    }
    return {};
  });

  const [errors, setErrors] = useState({});
  const [apiError, setApiError] = useState('');
  const [loading, setLoading] = useState(false);

  // --- Computed values ---
  const amountINR = useMemo(() => {
    const raw = parseFloat(amountRaw) || 0;
    if (currency === 'INR') return raw;
    const rate = parseFloat(fxRate) || 83.5;
    return raw * rate;
  }, [amountRaw, currency, fxRate]);

  const splits = useMemo(() => {
    return computeSplits(splitType, amountINR, participants, splitValues);
  }, [splitType, amountINR, participants, splitValues]);

  const splitTotal = useMemo(() => {
    return Object.values(splits).reduce((s, v) => s + v, 0);
  }, [splits]);

  const splitError = useMemo(() => {
    if (!amountINR || participants.length === 0) return null;
    if (splitType === 'Exact Amounts') {
      const diff = Math.abs(splitTotal - amountINR);
      if (diff > 0.5) return `Total splits (₹${splitTotal.toFixed(2)}) don't match amount (₹${amountINR.toFixed(2)})`;
    }
    if (splitType === 'Percentage') {
      const totalPct = participants.reduce((s, uid) => s + parseFloat(splitValues[uid] || 0), 0);
      if (Math.abs(totalPct - 100) > 0.1) return `Percentages must sum to 100% (currently ${totalPct.toFixed(1)}%)`;
    }
    return null;
  }, [splitType, splits, splitTotal, amountINR, participants, splitValues]);

  function toggleParticipant(userId) {
    setParticipants((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId]
    );
  }

  function setSplitValue(userId, value) {
    setSplitValues((prev) => ({ ...prev, [userId]: value }));
  }

  function getMemberName(userId) {
    const m = activeMembers.find((m) => String(m.user_id || m.id) === String(userId));
    return m?.name || `User ${userId}`;
  }

  function validate() {
    const e = {};
    if (!description.trim()) e.description = 'Description is required';
    if (!amountRaw || isNaN(amountRaw) || parseFloat(amountRaw) <= 0) e.amount = 'Enter a valid amount';
    if (!paidBy) e.paidBy = 'Select who paid';
    if (!expenseDate) e.expenseDate = 'Select a date';
    if (participants.length === 0) e.participants = 'Select at least one participant';
    if (splitError) e.splits = splitError;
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
    setApiError('');

    const payload = {
      description: description.trim(),
      amount_raw: parseFloat(amountRaw),
      currency,
      fx_rate: currency === 'INR' ? 1 : parseFloat(fxRate),
      amount_inr: amountINR,
      paid_by: paidBy,
      split_type: splitType,
      expense_date: expenseDate,
      category,
      notes: notes.trim() || undefined,
      splits: participants.map((uid) => ({
        user_id: uid,
        owed_amount: parseFloat((splits[uid] || 0).toFixed(2)),
      })),
    };

    try {
      if (isEditing) {
        await api.put(`/expenses/${expense.id}`, payload);
      } else {
        await api.post(`/expenses/group/${groupId}`, payload);
      }
      onSaved();
    } catch (err) {
      setApiError(err.message || 'Failed to save expense');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal modal-lg" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3 className="modal-title">
            {isEditing ? '✏️ Edit Expense' : '💸 Add Expense'}
          </h3>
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

            {/* Description */}
            <div className="form-group">
              <label className="label">Description *</label>
              <input
                className={`input${errors.description ? ' input-error' : ''}`}
                placeholder="e.g. Grocery run, Netflix bill, Electricity"
                value={description}
                onChange={(e) => { setDescription(e.target.value); setErrors((er) => ({ ...er, description: '' })); }}
              />
              {errors.description && <span className="error-text">{errors.description}</span>}
            </div>

            {/* Amount + Currency */}
            <div className="grid-2">
              <div className="form-group">
                <label className="label">Amount *</label>
                <div style={{ display: 'flex', gap: '0.5rem' }}>
                  <select
                    className="input"
                    style={{ width: 90, flexShrink: 0 }}
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value)}
                  >
                    {CURRENCIES.map((c) => <option key={c}>{c}</option>)}
                  </select>
                  <input
                    className={`input${errors.amount ? ' input-error' : ''}`}
                    type="number"
                    min="0.01"
                    step="0.01"
                    placeholder="0.00"
                    value={amountRaw}
                    onChange={(e) => { setAmountRaw(e.target.value); setErrors((er) => ({ ...er, amount: '' })); }}
                  />
                </div>
                {errors.amount && <span className="error-text">{errors.amount}</span>}
              </div>

              {currency !== 'INR' ? (
                <div className="form-group">
                  <label className="label">FX Rate ({currency}→INR)</label>
                  <input
                    className="input"
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={fxRate}
                    onChange={(e) => setFxRate(e.target.value)}
                  />
                  {amountINR > 0 && (
                    <span style={{ fontSize: '0.75rem', color: 'var(--color-success)', marginTop: '0.25rem' }}>
                      ≈ ₹{amountINR.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                    </span>
                  )}
                </div>
              ) : (
                <div className="form-group">
                  <label className="label">Date *</label>
                  <input
                    className={`input${errors.expenseDate ? ' input-error' : ''}`}
                    type="date"
                    value={expenseDate}
                    onChange={(e) => { setExpenseDate(e.target.value); setErrors((er) => ({ ...er, expenseDate: '' })); }}
                  />
                  {errors.expenseDate && <span className="error-text">{errors.expenseDate}</span>}
                </div>
              )}
            </div>

            {/* Date (only shown when currency != INR, otherwise shown above) */}
            {currency !== 'INR' && (
              <div className="form-group">
                <label className="label">Date *</label>
                <input
                  className={`input${errors.expenseDate ? ' input-error' : ''}`}
                  type="date"
                  value={expenseDate}
                  onChange={(e) => { setExpenseDate(e.target.value); setErrors((er) => ({ ...er, expenseDate: '' })); }}
                />
                {errors.expenseDate && <span className="error-text">{errors.expenseDate}</span>}
              </div>
            )}

            {/* Paid By + Category */}
            <div className="grid-2">
              <div className="form-group">
                <label className="label">Paid By *</label>
                <select
                  className={`input${errors.paidBy ? ' input-error' : ''}`}
                  value={paidBy}
                  onChange={(e) => { setPaidBy(e.target.value); setErrors((er) => ({ ...er, paidBy: '' })); }}
                >
                  <option value="">Select member…</option>
                  {activeMembers.map((m) => (
                    <option key={m.user_id || m.id} value={String(m.user_id || m.id)}>
                      {m.name}
                    </option>
                  ))}
                </select>
                {errors.paidBy && <span className="error-text">{errors.paidBy}</span>}
              </div>

              <div className="form-group">
                <label className="label">Category</label>
                <select
                  className="input"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>{CATEGORY_ICONS[c]} {c}</option>
                  ))}
                </select>
              </div>
            </div>

            {/* Split Type */}
            <div className="form-group">
              <label className="label">Split Type</label>
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                {SPLIT_TYPES.map((st) => (
                  <button
                    key={st}
                    type="button"
                    className={`btn btn-sm ${splitType === st ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => setSplitType(st)}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>

            {/* Participants */}
            <div className="form-group">
              <label className="label">
                Participants ({participants.length})
                {errors.participants && <span className="error-text" style={{ marginLeft: '0.5rem' }}>{errors.participants}</span>}
              </label>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', maxHeight: 240, overflowY: 'auto' }}>
                {activeMembers.map((m) => {
                  const uid = String(m.user_id || m.id);
                  const isSelected = participants.includes(uid);
                  return (
                    <div
                      key={uid}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.75rem',
                        padding: '0.625rem 0.875rem',
                        background: isSelected ? 'rgba(99,102,241,0.08)' : 'transparent',
                        border: `1px solid ${isSelected ? 'rgba(99,102,241,0.25)' : 'transparent'}`,
                        borderRadius: 'var(--radius-md)',
                        transition: 'all 0.15s ease',
                        cursor: 'pointer',
                      }}
                      onClick={() => toggleParticipant(uid)}
                    >
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleParticipant(uid)}
                        onClick={(e) => e.stopPropagation()}
                        style={{ accentColor: 'var(--color-accent)', width: 16, height: 16 }}
                      />
                      <div className="avatar avatar-sm" style={{ background: getColor(m.name) }}>
                        {initials(m.name)}
                      </div>
                      <span style={{ flex: 1, fontSize: '0.875rem', fontWeight: isSelected ? 600 : 400 }}>
                        {m.name}
                        {String(uid) === String(paidBy) && (
                          <span style={{ marginLeft: '0.4rem', fontSize: '0.7rem', color: 'var(--color-accent)' }}>(payer)</span>
                        )}
                      </span>

                      {/* Split input for non-Equal types */}
                      {isSelected && splitType !== 'Equal' && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                          <input
                            className="input input-sm"
                            style={{ width: 80, textAlign: 'right' }}
                            type="number"
                            min="0"
                            step="0.01"
                            placeholder={splitType === 'Shares' ? '1' : splitType === 'Percentage' ? '0' : '0.00'}
                            value={splitValues[uid] || ''}
                            onChange={(e) => { e.stopPropagation(); setSplitValue(uid, e.target.value); }}
                            onClick={(e) => e.stopPropagation()}
                          />
                          <span style={{ fontSize: '0.75rem', color: 'var(--color-text-dim)' }}>
                            {splitType === 'Percentage' ? '%' : splitType === 'Shares' ? 'sh' : '₹'}
                          </span>
                        </div>
                      )}

                      {/* Computed amount */}
                      {isSelected && amountINR > 0 && (
                        <div style={{
                          fontSize: '0.8rem',
                          fontWeight: 700,
                          color: 'var(--color-text-muted)',
                          minWidth: 64,
                          textAlign: 'right',
                        }}>
                          ₹{(splits[uid] || 0).toFixed(2)}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Split validation */}
              {splitError && (
                <div className="alert alert-warning" style={{ marginTop: '0.5rem', padding: '0.625rem 0.875rem' }}>
                  <span>⚠</span>
                  <span style={{ fontSize: '0.8rem' }}>{splitError}</span>
                </div>
              )}

              {/* Split summary */}
              {amountINR > 0 && participants.length > 0 && (
                <div style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '0.625rem 0.875rem',
                  background: 'rgba(17,24,39,0.5)',
                  borderRadius: 'var(--radius-md)',
                  marginTop: '0.5rem',
                  fontSize: '0.8rem',
                }}>
                  <span style={{ color: 'var(--color-text-muted)' }}>
                    {participants.length} participant{participants.length !== 1 ? 's' : ''}
                  </span>
                  <span style={{ fontWeight: 700, color: splitError ? 'var(--color-error)' : 'var(--color-success)' }}>
                    Total: ₹{splitTotal.toFixed(2)} / ₹{amountINR.toFixed(2)}
                  </span>
                </div>
              )}
            </div>

            {/* Notes */}
            <div className="form-group">
              <label className="label">Notes (optional)</label>
              <textarea
                className="input"
                placeholder="Any additional notes…"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                style={{ minHeight: 72 }}
              />
            </div>
          </div>

          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={loading}>
              {loading ? (
                <><span className="loading-spinner-sm" /> {isEditing ? 'Saving…' : 'Adding…'}</>
              ) : (
                isEditing ? '✓ Save Changes' : '+ Add Expense'
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
