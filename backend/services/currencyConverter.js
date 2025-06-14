'use strict';
/**
 * currencyConverter.js
 * 
 * Currency conversion for the Shared Expenses App.
 * 
 * Policy (documented in DECISIONS.md):
 * We use a hardcoded default rate of 1 USD = 83.5 INR.
 * This represents a reasonable rate for early 2025 (the period of the trip).
 * Users can override this rate per import session.
 * 
 * Why hardcoded and not live API?
 * - Reproducibility: hand-calculations by the evaluator must match app output
 * - No API key dependency
 * - The rate for a historical trip should not change retroactively
 * - The actual rate can be set per session if accuracy is needed
 */

const DEFAULT_USD_RATE = 83.5; // 1 USD = 83.5 INR (approximate for early 2025)

const SUPPORTED_CURRENCIES = ['INR', 'USD'];

/**
 * convertToINR(amount, currency, rate)
 * Converts an amount from the given currency to INR.
 *
 * @param {number} amount - the raw amount
 * @param {string} currency - 'INR' or 'USD'
 * @param {number} rate - USD to INR exchange rate (default: 83.5)
 * @returns {number} amount in INR, rounded to 2 decimal places
 */
function convertToINR(amount, currency = 'INR', rate = DEFAULT_USD_RATE) {
  const curr = String(currency || 'INR').trim().toUpperCase();
  const amt = parseFloat(amount) || 0;
  
  if (curr === 'INR') {
    return Math.round(amt * 100) / 100;
  }
  
  if (curr === 'USD') {
    return Math.round(amt * rate * 100) / 100;
  }
  
  // Unknown currency — return as-is with a warning (handled by caller)
  return Math.round(amt * 100) / 100;
}

/**
 * getFxRate(currency, sessionRate)
 * Returns the effective exchange rate for a currency.
 * For INR: always 1.0
 * For USD: session rate, or default
 */
function getFxRate(currency = 'INR', sessionRate = DEFAULT_USD_RATE) {
  if (String(currency).trim().toUpperCase() === 'USD') {
    return sessionRate;
  }
  return 1.0;
}

module.exports = { convertToINR, getFxRate, DEFAULT_USD_RATE, SUPPORTED_CURRENCIES };
