import React from 'react';

const SEVERITY_CONFIG = {
  error: {
    label: 'Error',
    icon: '✕',
    className: 'badge-error',
  },
  warning: {
    label: 'Warning',
    icon: '⚠',
    className: 'badge-warning',
  },
  info: {
    label: 'Info',
    icon: 'ℹ',
    className: 'badge-info',
  },
};

/**
 * AnomalyBadge — Shows a colored severity badge for import anomalies.
 * @param {string} severity - 'error' | 'warning' | 'info'
 * @param {string} [label] - Optional custom label override
 */
export default function AnomalyBadge({ severity, label }) {
  const config = SEVERITY_CONFIG[severity?.toLowerCase()] || SEVERITY_CONFIG.info;

  return (
    <span className={`badge ${config.className}`}>
      <span style={{ fontSize: '0.65rem' }}>{config.icon}</span>
      {label || config.label}
    </span>
  );
}
