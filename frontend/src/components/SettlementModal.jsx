import React, { useState } from 'react';
import api from '../api/client.js';

export default function SettlementModal({ groupId, members, prefill, onClose, onSaved }) {
  const today = new Date().toISOString().split('T')[0];

  const [form, setForm] = useState({
    paid_by: prefill?.paid_by ? String(prefill.paid_by) : '',
    paid_to: prefill?.paid_to ? String(prefill.paid_to) : '',
    amount: prefill?.amount ? String(prefill.amount) : '',
    settled_at: today,
    notes: '',
  });
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState('');

  const activeMembers = members.filter((m) => !m.left_at);

  function handleChange(field, value) {
    setForm((f) => ({ ...f, [field]: value }));
    setErrors((e) => ({ ...e, [field]: '' }));
    setApiError('');
  }

  function validate() {
    const e = {};
    if (!form.paid_by) e.paid_by = 'Select who paid';
    if (!form.paid_to) e.paid_to = 'Select who received';
    if (form.paid_by && form.paid_to && form.paid_by === form.paid_to) {
      e.paid_to = 'Payer and receiver must be different';
    }
    if (!form.amount || isNaN(form.amount) || parseFloat(form.amount) <= 0) {
      e.amount = 'Enter a valid amount greater than 0';
    }
    if (!form.settled_at) e.settled_at = 'Select a date';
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
      await api.post(`/settlements/group/${groupId}`, {
        paid_by: form.paid_by,
        paid_to: form.paid_to,
        amount: parseFloat(form.amount),
        settled_at: form.settled_at,
        notes: form.notes.trim() || undefined,
      });
      onSaved();
    } catch (err) {
      setApiError(err.message || 'Failed to record settlement');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3 className="modal-title">🤝 Record Payment</h3>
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

            {prefill && (
              <div className="alert alert-info">
                <span>ℹ</span>
                <span>Pre-filled from suggested settlement. You can adjust values.</span>
              </div>
            )}

            <div className="grid-2">
              <div className="form-group">
                <label className="label">From (Paid By) *</label>
                <select
                  className={`input${errors.paid_by ? ' input-error' : ''}`}
                  value={form.paid_by}
                  onChange={(e) => handleChange('paid_by', e.target.value)}
                >
                  <option value="">Select member…</option>
                  {activeMembers.map((m) => (
                    <option key={m.user_id || m.id} value={String(m.user_id || m.id)}>
                      {m.name}
                    </option>
                  ))}
                </select>
                {errors.paid_by && <span className="error-text">{errors.paid_by}</span>}
              </div>

              <div className="form-group">
                <label className="label">To (Received By) *</label>
                <select
                  className={`input${errors.paid_to ? ' input-error' : ''}`}
                  value={form.paid_to}
                  onChange={(e) => handleChange('paid_to', e.target.value)}
                >
                  <option value="">Select member…</option>
                  {activeMembers.map((m) => (
                    <option key={m.user_id || m.id} value={String(m.user_id || m.id)}>
                      {m.name}
                    </option>
                  ))}
                </select>
                {errors.paid_to && <span className="error-text">{errors.paid_to}</span>}
              </div>
            </div>

            <div className="grid-2">
              <div className="form-group">
                <label className="label">Amount (₹) *</label>
                <input
                  className={`input${errors.amount ? ' input-error' : ''}`}
                  type="number"
                  min="0.01"
                  step="0.01"
                  placeholder="0.00"
                  value={form.amount}
                  onChange={(e) => handleChange('amount', e.target.value)}
                />
                {errors.amount && <span className="error-text">{errors.amount}</span>}
              </div>

              <div className="form-group">
                <label className="label">Date *</label>
                <input
                  className={`input${errors.settled_at ? ' input-error' : ''}`}
                  type="date"
                  value={form.settled_at}
                  onChange={(e) => handleChange('settled_at', e.target.value)}
                />
                {errors.settled_at && <span className="error-text">{errors.settled_at}</span>}
              </div>
            </div>

            <div className="form-group">
              <label className="label">Notes (optional)</label>
              <textarea
                className="input"
                placeholder="e.g. Paid via UPI, reference #12345"
                value={form.notes}
                onChange={(e) => handleChange('notes', e.target.value)}
                style={{ minHeight: 80 }}
              />
            </div>
          </div>

          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={loading}>
              {loading ? <><span className="loading-spinner-sm" /> Recording…</> : '✓ Record Payment'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
