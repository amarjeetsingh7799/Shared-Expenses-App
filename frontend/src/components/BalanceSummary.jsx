import React, { useEffect, useRef } from 'react';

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

function formatCurrency(val) {
  const n = parseFloat(val);
  if (isNaN(n)) return '₹0';
  return `₹${Math.abs(n).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
}

/**
 * BalanceSummary — Pure-CSS animated horizontal bar chart showing net balances.
 *
 * @param {Array} balances - Array of { user_id, net_balance, name? }
 * @param {Function} getMemberName - (userId) => string
 */
export default function BalanceSummary({ balances, getMemberName }) {
  const chartRef = useRef(null);

  // Parse balances
  const parsed = balances.map((b) => ({
    userId: b.user_id,
    name: b.name || getMemberName?.(b.user_id) || `User ${b.user_id}`,
    balance: parseFloat(b.net_balance ?? b.balance ?? 0),
  }));

  // Find the max absolute value for proportional bars
  const maxAbs = Math.max(...parsed.map((p) => Math.abs(p.balance)), 1);

  // Animate bars on mount using Intersection Observer
  useEffect(() => {
    if (!chartRef.current) return;
    const bars = chartRef.current.querySelectorAll('.balance-bar-fill');

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.style.width = entry.target.dataset.targetWidth;
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.1 }
    );

    bars.forEach((bar) => {
      bar.style.width = '0%';
      observer.observe(bar);
    });

    return () => observer.disconnect();
  }, [balances]);

  if (parsed.length === 0) {
    return (
      <div style={{ textAlign: 'center', padding: '2rem', color: 'var(--color-text-muted)', fontSize: '0.875rem' }}>
        No balance data available yet
      </div>
    );
  }

  // Sort: most positive first
  const sorted = [...parsed].sort((a, b) => b.balance - a.balance);

  return (
    <div className="balance-chart" ref={chartRef}>
      {/* Legend */}
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '1.25rem', marginBottom: '0.5rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.7rem', color: 'var(--color-text-dim)' }}>
          <div style={{ width: 10, height: 10, borderRadius: '50%', background: 'var(--color-success)' }} />
          Owed to them
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.7rem', color: 'var(--color-text-dim)' }}>
          <div style={{ width: 10, height: 10, borderRadius: '50%', background: 'var(--color-error)' }} />
          They owe
        </div>
      </div>

      {sorted.map((entry) => {
        const pct = Math.round((Math.abs(entry.balance) / maxAbs) * 45); // max 45% each side
        const isPositive = entry.balance >= 0;
        const targetWidth = `${pct}%`;
        const color = isPositive ? 'var(--color-success)' : 'var(--color-error)';

        return (
          <div key={entry.userId} className="balance-bar-row">
            {/* Name */}
            <div
              className="balance-bar-name"
              title={entry.name}
              style={{
                width: 100,
                fontSize: '0.8rem',
                fontWeight: 600,
                color: 'var(--color-text)',
                textAlign: 'right',
                flexShrink: 0,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {entry.name.split(' ')[0]}
            </div>

            {/* Bar Track */}
            <div className="balance-bar-track">
              {/* Center line */}
              <div className="balance-bar-center" />
              {/* Fill bar */}
              <div
                className={`balance-bar-fill ${isPositive ? 'positive' : 'negative'}`}
                data-target-width={targetWidth}
                style={{
                  width: '0%',
                  transition: 'width 0.9s cubic-bezier(0.4, 0, 0.2, 1)',
                }}
              />
            </div>

            {/* Amount */}
            <div
              className="balance-bar-amount"
              style={{
                color,
                textAlign: 'left',
              }}
            >
              {isPositive ? '+' : '-'}{formatCurrency(entry.balance)}
            </div>

            {/* Small avatar */}
            <div
              style={{
                width: 24,
                height: 24,
                borderRadius: '50%',
                background: getColor(entry.name),
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '0.6rem',
                fontWeight: 700,
                color: '#fff',
                flexShrink: 0,
              }}
              title={entry.name}
            >
              {entry.name.split(' ').map((w) => w[0]).join('').toUpperCase().slice(0, 2)}
            </div>
          </div>
        );
      })}

      {/* Zero line label */}
      <div style={{ display: 'flex', justifyContent: 'center', marginTop: '0.5rem' }}>
        <span style={{ fontSize: '0.7rem', color: 'var(--color-text-dim)', letterSpacing: '0.05em' }}>
          ← owes · settled · owed →
        </span>
      </div>
    </div>
  );
}
