import React, { useState, useRef, useCallback, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import Navbar from '../components/Navbar.jsx';
import AnomalyBadge from '../components/AnomalyBadge.jsx';
import api from '../api/client.js';

/* ============================================================
   Step 1: Upload
   ============================================================ */
function UploadStep({ onUploaded }) {
  const [groups, setGroups] = useState([]);
  const [selectedGroup, setSelectedGroup] = useState('');
  const [fxRate, setFxRate] = useState('83.5');
  const [file, setFile] = useState(null);
  const [dragover, setDragover] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const fileRef = useRef(null);

  useEffect(() => {
    api.get('/groups')
      .then((data) => {
        const list = Array.isArray(data) ? data : (data.groups || []);
        setGroups(list);
        if (list.length > 0) setSelectedGroup(String(list[0].id));
      })
      .catch(console.error);
  }, []);

  function handleDrop(e) {
    e.preventDefault();
    setDragover(false);
    const dropped = e.dataTransfer.files[0];
    if (dropped && (dropped.name.endsWith('.csv') || dropped.type === 'text/csv')) {
      setFile(dropped);
      setError('');
    } else {
      setError('Please drop a .csv file');
    }
  }

  function handleFileChange(e) {
    const f = e.target.files[0];
    if (f) { setFile(f); setError(''); }
  }

  async function handleUpload() {
    if (!file) { setError('Please select a CSV file'); return; }
    if (!selectedGroup) { setError('Please select a group'); return; }
    if (!fxRate || isNaN(fxRate) || parseFloat(fxRate) <= 0) { setError('Enter a valid FX rate'); return; }

    setLoading(true);
    setError('');
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('group_id', selectedGroup);
      formData.append('fx_rate', fxRate);
      const data = await api.upload('/import/upload', formData);
      onUploaded(data.sessionId || data.session_id || data.id, data);
    } catch (err) {
      setError(err.message || 'Upload failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem', maxWidth: 640, margin: '0 auto' }}>
      <div className="glass-card-static" style={{ padding: '1.5rem' }}>
        <h3 style={{ fontSize: '1rem', fontWeight: 700, marginBottom: '1.25rem' }}>1. Select Group & Settings</h3>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
          <div className="form-group">
            <label className="label">Group *</label>
            <select
              className="input"
              value={selectedGroup}
              onChange={(e) => setSelectedGroup(e.target.value)}
            >
              {groups.length === 0 && <option value="">No groups found</option>}
              {groups.map((g) => (
                <option key={g.id} value={String(g.id)}>{g.name}</option>
              ))}
            </select>
          </div>
          <div className="form-group">
            <label className="label">USD → INR FX Rate</label>
            <input
              className="input"
              type="number"
              min="1"
              step="0.1"
              value={fxRate}
              onChange={(e) => setFxRate(e.target.value)}
              placeholder="83.5"
            />
          </div>
        </div>
      </div>

      <div className="glass-card-static" style={{ padding: '1.5rem' }}>
        <h3 style={{ fontSize: '1rem', fontWeight: 700, marginBottom: '1.25rem' }}>2. Upload CSV File</h3>

        <div
          className={`dropzone${dragover ? ' dragover' : ''}`}
          onDragOver={(e) => { e.preventDefault(); setDragover(true); }}
          onDragLeave={() => setDragover(false)}
          onDrop={handleDrop}
          onClick={() => fileRef.current?.click()}
        >
          <div className="dropzone-icon">{file ? '✅' : '📂'}</div>
          <div className="dropzone-title">
            {file ? file.name : 'Drop your CSV here'}
          </div>
          <div className="dropzone-subtitle">
            {file
              ? `${(file.size / 1024).toFixed(1)} KB · Click to change`
              : 'or click to browse files · CSV format required'}
          </div>
          {!file && (
            <span className="badge badge-accent">Browse Files</span>
          )}
          <input
            ref={fileRef}
            type="file"
            accept=".csv,text/csv"
            style={{ display: 'none' }}
            onChange={handleFileChange}
          />
        </div>

        <div style={{ marginTop: '1rem', padding: '0.875rem', background: 'rgba(59,130,246,0.08)', border: '1px solid rgba(59,130,246,0.2)', borderRadius: 'var(--radius-md)', fontSize: '0.8rem', color: 'var(--color-info)' }}>
          📋 <strong>Expected CSV columns:</strong> date, description, amount, currency, paid_by, category, notes
        </div>
      </div>

      {error && (
        <div className="alert alert-error">
          <span>⚠</span>
          <span>{error}</span>
        </div>
      )}

      <button
        className="btn btn-primary btn-lg"
        style={{ alignSelf: 'flex-end' }}
        onClick={handleUpload}
        disabled={loading || !file}
      >
        {loading ? <><span className="loading-spinner-sm" /> Uploading…</> : '⬆ Upload & Analyse →'}
      </button>
    </div>
  );
}

/* ============================================================
   Step 2: Review Anomalies
   ============================================================ */
function ReviewStep({ sessionId, onCommitted }) {
  const [session, setSession] = useState(null);
  const [anomalies, setAnomalies] = useState([]);
  const [decisions, setDecisions] = useState({});
  const [overrideData, setOverrideData] = useState({});
  const [filter, setFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [committing, setCommitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    api.get(`/import/${sessionId}`)
      .then((data) => {
        setSession(data);
        const anomList = data.anomalies || [];
        setAnomalies(anomList);
        // Default all to 'approve'
        const d = {};
        anomList.forEach((a) => { d[a.id] = 'approve'; });
        setDecisions(d);
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [sessionId]);

  function setDecision(anomalyId, decision) {
    setDecisions((prev) => ({ ...prev, [anomalyId]: decision }));
  }

  function setOverride(anomalyId, field, value) {
    setOverrideData((prev) => ({
      ...prev,
      [anomalyId]: { ...(prev[anomalyId] || {}), [field]: value },
    }));
  }

  async function resolveAll() {
    const toResolve = anomalies.filter((a) => decisions[a.id]);
    for (const anomaly of toResolve) {
      const decision = decisions[anomaly.id];
      try {
        await api.post(`/import/${sessionId}/anomaly/${anomaly.id}/resolve`, {
          decision,
          override_data: decision === 'override' ? overrideData[anomaly.id] : undefined,
        });
      } catch (err) {
        console.warn(`Failed to resolve anomaly ${anomaly.id}:`, err.message);
      }
    }
  }

  async function handleCommit() {
    const unresolvedErrors = anomalies.filter(
      (a) => a.severity === 'error' && decisions[a.id] === 'approve'
    );
    if (unresolvedErrors.length > 0) {
      setError(`${unresolvedErrors.length} error(s) must be skipped or overridden before committing`);
      return;
    }

    setCommitting(true);
    setError('');
    try {
      await resolveAll();
      const result = await api.post(`/import/${sessionId}/commit`, {});
      onCommitted(result);
    } catch (err) {
      setError(err.message || 'Commit failed');
    } finally {
      setCommitting(false);
    }
  }

  function bulkDecision(severity, decision) {
    setDecisions((prev) => {
      const updated = { ...prev };
      anomalies
        .filter((a) => a.severity === severity)
        .forEach((a) => { updated[a.id] = decision; });
      return updated;
    });
  }

  const filteredAnomalies = filter === 'all'
    ? anomalies
    : anomalies.filter((a) => a.severity === filter);

  const counts = {
    error: anomalies.filter((a) => a.severity === 'error').length,
    warning: anomalies.filter((a) => a.severity === 'warning').length,
    info: anomalies.filter((a) => a.severity === 'info').length,
  };

  const hasUnresolvedErrors = anomalies.some(
    (a) => a.severity === 'error' && decisions[a.id] === 'approve'
  );

  if (loading) return <div className="spinner-container"><div className="loading-spinner" /></div>;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      {/* Summary stats */}
      <div className="grid-4" style={{ gap: '1rem' }}>
        {[
          { label: 'Rows Found', value: session?.total_rows || session?.totalRows || 0, color: 'var(--color-accent)' },
          { label: 'Errors', value: counts.error, color: 'var(--color-error)' },
          { label: 'Warnings', value: counts.warning, color: 'var(--color-warning)' },
          { label: 'Info', value: counts.info, color: 'var(--color-info)' },
        ].map((s) => (
          <div key={s.label} className="stat-card" style={{ padding: '1rem 1.25rem' }}>
            <div className="stat-label">{s.label}</div>
            <div className="stat-value" style={{ color: s.color, fontSize: '1.75rem' }}>{s.value}</div>
          </div>
        ))}
      </div>

      {anomalies.length === 0 ? (
        <div className="glass-card-static" style={{ padding: '2.5rem', textAlign: 'center' }}>
          <div style={{ fontSize: '2.5rem', marginBottom: '0.75rem' }}>✅</div>
          <div style={{ fontWeight: 700, fontSize: '1.1rem', marginBottom: '0.5rem' }}>No anomalies detected!</div>
          <div style={{ color: 'var(--color-text-muted)', fontSize: '0.875rem' }}>
            All rows look clean. You can commit the import now.
          </div>
        </div>
      ) : (
        <div className="glass-card-static" style={{ padding: '1.5rem' }}>
          {/* Filter + bulk actions */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '1.25rem' }}>
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              {['all', 'error', 'warning', 'info'].map((f) => (
                <button
                  key={f}
                  className={`btn btn-sm ${filter === f ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => setFilter(f)}
                >
                  {f.charAt(0).toUpperCase() + f.slice(1)}
                  {f !== 'all' && <span style={{ marginLeft: '0.25rem', opacity: 0.7 }}>({counts[f] || 0})</span>}
                </button>
              ))}
            </div>
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <button className="btn btn-secondary btn-sm" onClick={() => bulkDecision('warning', 'approve')}>
                ✓ Approve All Warnings
              </button>
              <button className="btn btn-secondary btn-sm" onClick={() => bulkDecision('error', 'skip')}>
                ✗ Skip All Errors
              </button>
            </div>
          </div>

          {/* Anomaly table */}
          <div className="table-wrapper">
            <table className="table">
              <thead>
                <tr>
                  <th>Row #</th>
                  <th>Severity</th>
                  <th>Description</th>
                  <th>Suggested</th>
                  <th>Decision</th>
                </tr>
              </thead>
              <tbody>
                {filteredAnomalies.map((anomaly) => (
                  <React.Fragment key={anomaly.id}>
                    <tr>
                      <td style={{ fontWeight: 600, color: 'var(--color-text-dim)', width: 60 }}>
                        #{anomaly.row_number || anomaly.rowNumber || '—'}
                      </td>
                      <td>
                        <AnomalyBadge severity={anomaly.severity} />
                      </td>
                      <td style={{ maxWidth: 260 }}>
                        <div style={{ fontSize: '0.85rem', color: 'var(--color-text)' }}>{anomaly.message || anomaly.description}</div>
                        {anomaly.field && (
                          <div style={{ fontSize: '0.7rem', color: 'var(--color-text-dim)', marginTop: '0.15rem' }}>
                            Field: <code style={{ color: 'var(--color-accent)' }}>{anomaly.field}</code>
                            {anomaly.value !== undefined && (
                              <> · Value: <code style={{ color: 'var(--color-warning)' }}>{String(anomaly.value)}</code></>
                            )}
                          </div>
                        )}
                      </td>
                      <td>
                        <span style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>
                          {anomaly.suggested_action || anomaly.suggestedAction || '—'}
                        </span>
                      </td>
                      <td>
                        <select
                          className="input input-sm"
                          style={{ width: 120 }}
                          value={decisions[anomaly.id] || 'approve'}
                          onChange={(e) => setDecision(anomaly.id, e.target.value)}
                        >
                          <option value="approve">✓ Approve</option>
                          <option value="skip">✗ Skip</option>
                          <option value="override">✏ Override</option>
                        </select>
                      </td>
                    </tr>
                    {decisions[anomaly.id] === 'override' && (
                      <tr style={{ background: 'rgba(99,102,241,0.05)' }}>
                        <td colSpan={5} style={{ padding: '0.75rem 1rem' }}>
                          <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--color-accent)', marginBottom: '0.5rem' }}>
                            Override Data
                          </div>
                          <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
                            {['description', 'amount', 'currency', 'paid_by', 'category'].map((field) => (
                              <div key={field} style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
                                <label style={{ fontSize: '0.65rem', color: 'var(--color-text-dim)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                                  {field}
                                </label>
                                <input
                                  className="input input-sm"
                                  style={{ width: 120 }}
                                  placeholder={anomaly.row_data?.[field] || ''}
                                  value={overrideData[anomaly.id]?.[field] || ''}
                                  onChange={(e) => setOverride(anomaly.id, field, e.target.value)}
                                />
                              </div>
                            ))}
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {error && (
        <div className="alert alert-error">
          <span>⚠</span>
          <span>{error}</span>
        </div>
      )}

      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
        <button
          className="btn btn-primary btn-lg"
          onClick={handleCommit}
          disabled={committing || hasUnresolvedErrors}
          title={hasUnresolvedErrors ? 'Resolve or skip all errors first' : ''}
        >
          {committing ? (
            <><span className="loading-spinner-sm" /> Committing…</>
          ) : (
            `🚀 Commit Import${hasUnresolvedErrors ? ` (${counts.error} errors remain)` : ''}`
          )}
        </button>
      </div>
    </div>
  );
}

/* ============================================================
   Step 3: Report
   ============================================================ */
function ReportStep({ result, onReset }) {
  const expenses = result?.committed_expenses || result?.expenses || [];
  const summary = result?.summary || {};

  function downloadReport() {
    const blob = new Blob([JSON.stringify(result, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `import-report-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem', maxWidth: 800, margin: '0 auto' }}>
      {/* Success banner */}
      <div style={{
        background: 'var(--color-success-bg)',
        border: '1px solid rgba(16,185,129,0.3)',
        borderRadius: 'var(--radius-xl)',
        padding: '2rem',
        textAlign: 'center',
        animation: 'bounceIn 0.4s ease',
      }}>
        <div style={{ fontSize: '3rem', marginBottom: '0.75rem' }}>🎉</div>
        <h2 style={{ color: 'var(--color-success)', fontSize: '1.5rem', fontWeight: 800, marginBottom: '0.5rem' }}>
          Import Successful!
        </h2>
        <p style={{ color: 'var(--color-success)', opacity: 0.8 }}>
          Your expenses have been imported and recorded.
        </p>
      </div>

      {/* Stats */}
      <div className="grid-3" style={{ gap: '1rem' }}>
        {[
          { label: 'Rows Imported', value: summary.imported ?? expenses.length, color: 'var(--color-success)' },
          { label: 'Rows Skipped', value: summary.skipped ?? 0, color: 'var(--color-warning)' },
          { label: 'Anomalies Handled', value: summary.anomalies_handled ?? summary.anomaliesHandled ?? 0, color: 'var(--color-info)' },
        ].map((s) => (
          <div key={s.label} className="stat-card">
            <div className="stat-label">{s.label}</div>
            <div className="stat-value" style={{ color: s.color }}>{s.value}</div>
          </div>
        ))}
      </div>

      {/* Committed expenses table */}
      {expenses.length > 0 && (
        <div className="glass-card-static" style={{ padding: '1.5rem' }}>
          <h3 style={{ fontSize: '1rem', fontWeight: 700, marginBottom: '1rem' }}>
            Committed Expenses ({expenses.length})
          </h3>
          <div className="table-wrapper">
            <table className="table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Description</th>
                  <th>Category</th>
                  <th>Amount (INR)</th>
                  <th>Paid By</th>
                </tr>
              </thead>
              <tbody>
                {expenses.slice(0, 50).map((e, i) => (
                  <tr key={e.id || i}>
                    <td style={{ color: 'var(--color-text-dim)', fontSize: '0.8rem' }}>
                      {e.expense_date ? new Date(e.expense_date).toLocaleDateString('en-IN') : '—'}
                    </td>
                    <td style={{ fontWeight: 500 }}>{e.description}</td>
                    <td>
                      {e.category && <span className="badge badge-neutral">{e.category}</span>}
                    </td>
                    <td style={{ fontWeight: 700, color: 'var(--color-success)' }}>
                      ₹{parseFloat(e.amount_inr || 0).toLocaleString('en-IN')}
                    </td>
                    <td>{e.paid_by_name || e.paid_by || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end' }}>
        <button className="btn btn-secondary" onClick={downloadReport}>
          ⬇ Download Report (JSON)
        </button>
        <button className="btn btn-primary" onClick={onReset}>
          Import Another File
        </button>
      </div>
    </div>
  );
}

/* ============================================================
   Import page
   ============================================================ */
const STEPS = [
  { label: 'Upload' },
  { label: 'Review Anomalies' },
  { label: 'Done' },
];

export default function Import() {
  const [step, setStep] = useState(0); // 0=upload, 1=review, 2=report
  const [sessionId, setSessionId] = useState(null);
  const [result, setResult] = useState(null);

  function handleUploaded(sid) {
    setSessionId(sid);
    setStep(1);
  }

  function handleCommitted(res) {
    setResult(res);
    setStep(2);
  }

  function handleReset() {
    setSessionId(null);
    setResult(null);
    setStep(0);
  }

  return (
    <>
      <Navbar />
      <div className="page-wrapper">
        <div className="page-container">
          <div className="page-header">
            <h1 className="page-title">
              <span className="text-gradient">CSV Import</span>
            </h1>
            <p className="page-subtitle">Import expenses from a CSV file with automatic anomaly detection</p>
          </div>

          {/* Wizard Steps */}
          <div className="wizard-steps" style={{ marginBottom: '2.5rem' }}>
            {STEPS.map((s, i) => (
              <React.Fragment key={s.label}>
                <div className={`wizard-step${step === i ? ' active' : ''}${step > i ? ' completed' : ''}`}>
                  <div className="wizard-step-number">
                    {step > i ? '✓' : i + 1}
                  </div>
                  <span className="wizard-step-label">{s.label}</span>
                </div>
                {i < STEPS.length - 1 && (
                  <div className={`wizard-connector${step > i ? ' completed' : ''}`} />
                )}
              </React.Fragment>
            ))}
          </div>

          {/* Step Content */}
          <div style={{ animation: 'slideUp 0.35s ease' }}>
            {step === 0 && <UploadStep onUploaded={handleUploaded} />}
            {step === 1 && sessionId && <ReviewStep sessionId={sessionId} onCommitted={handleCommitted} />}
            {step === 2 && result && <ReportStep result={result} onReset={handleReset} />}
          </div>
        </div>
      </div>
    </>
  );
}
