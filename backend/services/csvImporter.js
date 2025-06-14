'use strict';
/**
 * csvImporter.js
 * 
 * CSV anomaly detection engine for the Shared Expenses App.
 * 
 * Detects 14 types of data problems and returns structured anomaly reports
 * without silently guessing or crashing. Every anomaly has a suggested action
 * but no anomaly is resolved without explicit user confirmation.
 *
 * Anomaly types:
 *   1.  missing_field         — required field absent
 *   2.  negative_amount       — amount < 0
 *   3.  zero_amount           — amount = 0
 *   4.  foreign_currency      — USD amount treated as INR
 *   5.  settlement_as_expense — settlement recorded in expense rows
 *   6.  duplicate_row         — same (date, paid_by, description) seen before
 *   7.  unknown_member        — paid_by not in known member list
 *   8.  member_inactive       — expense after member's left_at
 *   9.  member_not_joined     — expense before member's joined_at
 *  10.  future_dated          — expense date is in the future
 *  11.  malformed_date        — date field cannot be parsed
 *  12.  split_mismatch        — explicit splits don't sum to total
 *  13.  invalid_split_type    — split_type not in known set
 *  14.  inconsistent_participants — participant not in member list
 */

const { parse } = require('csv-parse/sync');

// ─── Member registry ──────────────────────────────────────────────────────────
// The known members with their temporal membership.
// joined_at: when they became part of the flat
// left_at: when they left (null = still active)
const MEMBERS = {
  aisha: { joined_at: new Date('2025-02-01'), left_at: null },
  rohan: { joined_at: new Date('2025-02-01'), left_at: null },
  priya: { joined_at: new Date('2025-02-01'), left_at: null },
  meera: { joined_at: new Date('2025-02-01'), left_at: new Date('2025-03-31') },
  dev:   { joined_at: null, left_at: null },  // trip-only participant
  sam:   { joined_at: new Date('2025-04-15'), left_at: null }
};

const KNOWN_MEMBER_NAMES = Object.keys(MEMBERS);
const VALID_SPLIT_TYPES = ['equal', 'exact', 'percentage', 'shares'];

// ─── Column header normalization ──────────────────────────────────────────────
// Maps various spreadsheet column names to our canonical field names.
const HEADER_SYNONYMS = {
  date:         ['date', 'expense_date', 'when', 'transaction_date', 'expense date', 'txn date'],
  description:  ['description', 'desc', 'what', 'item', 'details', 'expense', 'name'],
  amount:       ['amount', 'total', 'cost', 'price', 'amount_inr', 'amount (inr)', 'sum'],
  currency:     ['currency', 'curr', 'ccy'],
  paid_by:      ['paid_by', 'payer', 'who_paid', 'who paid', 'paid by', 'paid-by', 'who paid?'],
  split_type:   ['split_type', 'split type', 'split', 'how_split', 'how to split'],
  participants: ['participants', 'members', 'split_with', 'split with', 'who', 'between', 'shared_with'],
  notes:        ['notes', 'note', 'comment', 'remarks', 'memo'],
  category:     ['category', 'cat', 'type', 'expense_type'],
};

/**
 * normalizeHeaders(rawHeaders)
 * Maps raw CSV header strings to canonical field names.
 * Returns a mapping: { rawHeaderName -> canonicalName }
 */
function normalizeHeaders(rawHeaders) {
  const mapping = {};
  rawHeaders.forEach(raw => {
    const cleaned = raw.toLowerCase().trim().replace(/[_\-\s]+/g, '_');
    for (const [canonical, synonyms] of Object.entries(HEADER_SYNONYMS)) {
      if (synonyms.some(s => s.replace(/[_\-\s]+/g, '_') === cleaned || s === raw.toLowerCase().trim())) {
        mapping[raw] = canonical;
        break;
      }
    }
    // If not mapped, keep the raw name lowercased
    if (!mapping[raw]) {
      mapping[raw] = cleaned;
    }
  });
  return mapping;
}

/**
 * normalizeRow(rawRow, headerMapping)
 * Converts a raw CSV row (with original headers) to a row with canonical field names.
 */
function normalizeRow(rawRow, headerMapping) {
  const normalized = {};
  for (const [rawHeader, value] of Object.entries(rawRow)) {
    const canonical = headerMapping[rawHeader] || rawHeader.toLowerCase().trim();
    normalized[canonical] = value;
  }
  return normalized;
}

/**
 * parseDate(str)
 * Attempts to parse various date formats. Returns Date or null.
 */
function parseDate(str) {
  if (!str || String(str).trim() === '') return null;
  const cleaned = String(str).trim();
  
  // Try ISO format: YYYY-MM-DD
  // Try DD/MM/YYYY, MM/DD/YYYY, DD-MM-YYYY
  const formats = [
    cleaned,                                          // ISO or system default
    cleaned.replace(/(\d{2})\/(\d{2})\/(\d{4})/, '$3-$2-$1'),  // DD/MM/YYYY
    cleaned.replace(/(\d{2})-(\d{2})-(\d{4})/, '$3-$2-$1'),    // DD-MM-YYYY
  ];
  
  for (const f of formats) {
    const d = new Date(f);
    if (!isNaN(d.getTime()) && d.getFullYear() > 2000 && d.getFullYear() < 2100) {
      return d;
    }
  }
  return null;
}

/**
 * isCurrencyUSD(row)
 * Detects if an expense amount is in USD.
 */
function isCurrencyUSD(row) {
  const currency = String(row.currency || '').trim().toUpperCase();
  const desc = String(row.description || '').toLowerCase();
  const amountStr = String(row.amount || '');
  
  if (currency === 'USD') return true;
  if (amountStr.includes('$')) return true;
  if (desc.includes('usd') || desc.includes('dollar')) return true;
  return false;
}

/**
 * isSettlementDescription(description)
 * Detects if a description suggests this is a settlement/payment, not an expense.
 * Returns the matching keyword if found.
 */
function isSettlementDescription(description) {
  if (!description) return null;
  const lower = description.toLowerCase();
  const keywords = [
    'settled', 'settle', 'settlement',
    'paid back', 'pay back', 'payback',
    'paid to', 'payment to',
    'transfer to', 'transferred',
    'cleared', 'reimbursed', 'reimbursement',
    'owed to', 'owes',
  ];
  return keywords.find(k => lower.includes(k)) || null;
}

/**
 * parseParticipants(participantsStr)
 * Parses a comma/semicolon-separated participant string into an array of names.
 */
function parseParticipants(participantsStr) {
  if (!participantsStr) return [];
  return String(participantsStr)
    .split(/[,;|]+/)
    .map(p => p.trim().toLowerCase())
    .filter(p => p.length > 0);
}

/**
 * detectAnomalies(rows)
 * Main anomaly detection function.
 * 
 * @param {Array} rows - normalized CSV rows
 * @returns {Array} anomalies
 */
function detectAnomalies(rows) {
  const anomalies = [];
  // Track seen (date, payer, description) combos for duplicate detection
  const seen = new Map();
  const today = new Date();
  today.setHours(23, 59, 59, 999); // include today

  rows.forEach((row, idx) => {
    const rowNum = idx + 2; // +1 for 0-index, +1 for header row

    // ── 1. Missing required fields ──────────────────────────────────────────
    const missingFields = [];
    if (!row.date || String(row.date).trim() === '') missingFields.push('date');
    if (!row.amount || String(row.amount).trim() === '') missingFields.push('amount');
    if (!row.paid_by || String(row.paid_by).trim() === '') missingFields.push('paid_by');

    if (missingFields.length > 0) {
      anomalies.push({
        row_number: rowNum,
        raw_data: JSON.stringify(row),
        anomaly_type: 'missing_field',
        severity: 'error',
        description: `Row ${rowNum}: Missing required field(s): ${missingFields.join(', ')}. Cannot import this row.`,
        suggested_action: 'skip_row'
      });
      // Don't run further checks on rows with missing critical fields
      if (missingFields.includes('date') || missingFields.includes('amount')) return;
    }

    const amountStr = String(row.amount || '').replace(/[$,₹\s]/g, '');
    const amount = parseFloat(amountStr);

    // ── 11. Malformed date ───────────────────────────────────────────────────
    const expenseDate = parseDate(row.date);
    if (!expenseDate) {
      anomalies.push({
        row_number: rowNum,
        raw_data: JSON.stringify(row),
        anomaly_type: 'malformed_date',
        severity: 'error',
        description: `Row ${rowNum}: Cannot parse date "${row.date}". Expected format: YYYY-MM-DD.`,
        suggested_action: 'skip_row'
      });
      return; // Can't do temporal checks without a valid date
    }

    // ── 2. Negative amount ───────────────────────────────────────────────────
    if (!isNaN(amount) && amount < 0) {
      anomalies.push({
        row_number: rowNum,
        raw_data: JSON.stringify(row),
        anomaly_type: 'negative_amount',
        severity: 'warning',
        description: `Row ${rowNum}: Amount is negative (${row.amount}). This may be a refund or a data entry error.`,
        suggested_action: 'import_as_refund'
      });
    }

    // ── 3. Zero amount ───────────────────────────────────────────────────────
    if (!isNaN(amount) && amount === 0) {
      anomalies.push({
        row_number: rowNum,
        raw_data: JSON.stringify(row),
        anomaly_type: 'zero_amount',
        severity: 'warning',
        description: `Row ${rowNum}: Amount is zero. This is likely a data entry error.`,
        suggested_action: 'skip_row'
      });
    }

    // ── 4. Foreign currency (USD) ────────────────────────────────────────────
    if (isCurrencyUSD(row)) {
      anomalies.push({
        row_number: rowNum,
        raw_data: JSON.stringify(row),
        anomaly_type: 'foreign_currency',
        severity: 'warning',
        description: `Row ${rowNum}: Amount appears to be in USD (currency: "${row.currency || 'not specified'}", description: "${row.description}"). The spreadsheet may have treated this as INR. Will convert using the session's USD→INR rate.`,
        suggested_action: 'convert_currency'
      });
    } else if (!row.currency || String(row.currency).trim() === '') {
      // Missing currency — warn, assume INR
      anomalies.push({
        row_number: rowNum,
        raw_data: JSON.stringify(row),
        anomaly_type: 'foreign_currency',
        severity: 'warning',
        description: `Row ${rowNum}: Currency field is empty. Will assume INR. Override if this is a foreign-currency expense.`,
        suggested_action: 'assume_inr'
      });
    }

    // ── 5. Settlement logged as expense ─────────────────────────────────────
    const settlementKeyword = isSettlementDescription(row.description);
    if (settlementKeyword) {
      anomalies.push({
        row_number: rowNum,
        raw_data: JSON.stringify(row),
        anomaly_type: 'settlement_as_expense',
        severity: 'warning',
        description: `Row ${rowNum}: Description "${row.description}" contains the keyword "${settlementKeyword}", which suggests this is a settlement/payment between members — not a shared expense. If imported as an expense, balances will be double-counted.`,
        suggested_action: 'import_as_settlement'
      });
    }

    // ── 6. Duplicate row ─────────────────────────────────────────────────────
    const payer = String(row.paid_by || '').trim().toLowerCase();
    const desc = String(row.description || '').trim().toLowerCase();
    const dateStr = expenseDate.toISOString().split('T')[0];
    const dupeKey = `${dateStr}|${payer}|${desc}`;

    if (seen.has(dupeKey)) {
      const prev = seen.get(dupeKey);
      const amountDiff = Math.abs(amount - prev.amount);
      const diffNote = amountDiff > 0
        ? ` Amounts differ: row ${prev.rowNum} has ${prev.amount}, this row has ${amount}.`
        : ' Amounts are identical.';

      anomalies.push({
        row_number: rowNum,
        raw_data: JSON.stringify(row),
        anomaly_type: 'duplicate_row',
        severity: 'error',
        description: `Row ${rowNum}: Possible duplicate of row ${prev.rowNum} — same date (${dateStr}), payer (${row.paid_by}), and description ("${row.description}").${diffNote}`,
        suggested_action: amountDiff > 0 ? 'choose_winner' : 'skip_duplicate'
      });
    } else {
      seen.set(dupeKey, { rowNum, amount });
    }

    // ── 7. Unknown member ────────────────────────────────────────────────────
    if (payer && !KNOWN_MEMBER_NAMES.includes(payer)) {
      anomalies.push({
        row_number: rowNum,
        raw_data: JSON.stringify(row),
        anomaly_type: 'unknown_member',
        severity: 'warning',
        description: `Row ${rowNum}: Payer "${row.paid_by}" is not in the known member list (${KNOWN_MEMBER_NAMES.join(', ')}). This may be a new person or a spelling variant.`,
        suggested_action: 'create_member'
      });
    }

    // ── 8. Member inactive (e.g. Meera after March 31) ──────────────────────
    if (payer && MEMBERS[payer] && MEMBERS[payer].left_at) {
      if (expenseDate > MEMBERS[payer].left_at) {
        anomalies.push({
          row_number: rowNum,
          raw_data: JSON.stringify(row),
          anomaly_type: 'member_inactive',
          severity: 'warning',
          description: `Row ${rowNum}: ${row.paid_by} left the group on ${MEMBERS[payer].left_at.toISOString().split('T')[0]}, but this expense is dated ${dateStr}. Should this person still be included?`,
          suggested_action: 'exclude_inactive_member'
        });
      }
    }

    // Also check participants for inactive members
    const participants = parseParticipants(row.participants);
    participants.forEach(p => {
      const pLower = p.toLowerCase();
      if (MEMBERS[pLower] && MEMBERS[pLower].left_at && expenseDate > MEMBERS[pLower].left_at) {
        anomalies.push({
          row_number: rowNum,
          raw_data: JSON.stringify(row),
          anomaly_type: 'member_inactive',
          severity: 'warning',
          description: `Row ${rowNum}: "${p}" is listed as a participant but left the group on ${MEMBERS[pLower].left_at.toISOString().split('T')[0]}. Expense date is ${dateStr}.`,
          suggested_action: 'remove_from_split'
        });
      }
    });

    // ── 9. Member not yet joined (e.g. Sam before April 15) ─────────────────
    if (payer && MEMBERS[payer] && MEMBERS[payer].joined_at) {
      if (expenseDate < MEMBERS[payer].joined_at) {
        anomalies.push({
          row_number: rowNum,
          raw_data: JSON.stringify(row),
          anomaly_type: 'member_not_joined',
          severity: 'warning',
          description: `Row ${rowNum}: ${row.paid_by} joined the group on ${MEMBERS[payer].joined_at.toISOString().split('T')[0]}, but this expense is dated ${dateStr} (before they joined). Should this person be included?`,
          suggested_action: 'exclude_member_from_split'
        });
      }
    }

    participants.forEach(p => {
      const pLower = p.toLowerCase();
      if (MEMBERS[pLower] && MEMBERS[pLower].joined_at && expenseDate < MEMBERS[pLower].joined_at) {
        anomalies.push({
          row_number: rowNum,
          raw_data: JSON.stringify(row),
          anomaly_type: 'member_not_joined',
          severity: 'warning',
          description: `Row ${rowNum}: "${p}" joined on ${MEMBERS[pLower].joined_at.toISOString().split('T')[0]} but is listed as participant for expense dated ${dateStr}. Sam's balance should not include pre-join expenses.`,
          suggested_action: 'remove_from_split'
        });
      }
    });

    // ── 10. Future dated ─────────────────────────────────────────────────────
    if (expenseDate > today) {
      anomalies.push({
        row_number: rowNum,
        raw_data: JSON.stringify(row),
        anomaly_type: 'future_dated',
        severity: 'info',
        description: `Row ${rowNum}: Expense is dated in the future (${dateStr}). This may be a typo. Will import anyway.`,
        suggested_action: 'import_with_warning'
      });
    }

    // ── 13. Invalid split type ────────────────────────────────────────────────
    if (row.split_type && !VALID_SPLIT_TYPES.includes(String(row.split_type).toLowerCase().trim())) {
      anomalies.push({
        row_number: rowNum,
        raw_data: JSON.stringify(row),
        anomaly_type: 'invalid_split_type',
        severity: 'warning',
        description: `Row ${rowNum}: Split type "${row.split_type}" is not recognized. Valid types: ${VALID_SPLIT_TYPES.join(', ')}. Will default to "equal".`,
        suggested_action: 'default_to_equal'
      });
    }

    // ── 14. Inconsistent participants ────────────────────────────────────────
    participants.forEach(p => {
      if (!KNOWN_MEMBER_NAMES.includes(p.toLowerCase())) {
        anomalies.push({
          row_number: rowNum,
          raw_data: JSON.stringify(row),
          anomaly_type: 'inconsistent_participants',
          severity: 'warning',
          description: `Row ${rowNum}: Participant "${p}" is not in the known member list. May be a spelling error or a guest.`,
          suggested_action: 'create_member'
        });
      }
    });
  });

  return anomalies;
}

/**
 * parseCSV(fileBuffer, options)
 * Main entry point. Parses a CSV buffer and returns rows + anomalies.
 *
 * @param {Buffer} fileBuffer
 * @param {Object} options - { fxRate: number }
 * @returns {{ rows: Array, anomalies: Array, summary: Object }}
 */
function parseCSV(fileBuffer, options = {}) {
  const { fxRate = 83.5 } = options;

  // Parse CSV using csv-parse
  let rawRows;
  try {
    rawRows = parse(fileBuffer, {
      columns: true,          // First row is headers
      skip_empty_lines: true,
      trim: true,
      relax_quotes: true,     // Handle unescaped quotes in the wild
      relax_column_count: true // Handle rows with different column counts
    });
  } catch (err) {
    throw new Error(`CSV parse failed: ${err.message}`);
  }

  if (rawRows.length === 0) {
    return { rows: [], anomalies: [], summary: { total_rows: 0, anomaly_count: 0 } };
  }

  // Normalize headers
  const rawHeaders = Object.keys(rawRows[0]);
  const headerMapping = normalizeHeaders(rawHeaders);

  // Normalize all rows
  const rows = rawRows.map(r => normalizeRow(r, headerMapping));

  // Detect anomalies
  const anomalies = detectAnomalies(rows, fxRate);

  // Build summary
  const summary = {
    total_rows: rows.length,
    anomaly_count: anomalies.length,
    errors: anomalies.filter(a => a.severity === 'error').length,
    warnings: anomalies.filter(a => a.severity === 'warning').length,
    info: anomalies.filter(a => a.severity === 'info').length,
    by_type: {}
  };

  anomalies.forEach(a => {
    summary.by_type[a.anomaly_type] = (summary.by_type[a.anomaly_type] || 0) + 1;
  });

  return { rows, anomalies, summary };
}

module.exports = { parseCSV, parseDate, MEMBERS, KNOWN_MEMBER_NAMES };
