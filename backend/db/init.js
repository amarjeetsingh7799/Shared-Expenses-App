'use strict';
const Database = require('better-sqlite3');
const path = require('path');

const DB_PATH = process.env.DB_PATH || path.join(__dirname, 'expenses.db');

let db;

function getDB() {
  if (!db) {
    db = new Database(DB_PATH);
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = ON');
  }
  return db;
}

function initDB() {
  const database = getDB();

  database.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      avatar_color TEXT DEFAULT '#6366f1',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS groups_table (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      description TEXT,
      created_by INTEGER REFERENCES users(id),
      currency TEXT DEFAULT 'INR',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS group_members (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      group_id INTEGER REFERENCES groups_table(id),
      user_id INTEGER REFERENCES users(id),
      joined_at DATE NOT NULL,
      left_at DATE,
      added_by INTEGER REFERENCES users(id),
      CHECK (left_at IS NULL OR joined_at <= left_at)
    );

    CREATE TABLE IF NOT EXISTS expenses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      group_id INTEGER REFERENCES groups_table(id),
      description TEXT NOT NULL,
      amount_raw INTEGER NOT NULL,
      currency TEXT NOT NULL DEFAULT 'INR',
      fx_rate REAL DEFAULT 1.0,
      amount_inr INTEGER NOT NULL,
      paid_by INTEGER REFERENCES users(id),
      split_type TEXT NOT NULL DEFAULT 'equal',
      expense_date DATE NOT NULL,
      category TEXT,
      notes TEXT,
      is_settlement INTEGER DEFAULT 0,
      is_deleted INTEGER DEFAULT 0,
      created_by INTEGER REFERENCES users(id),
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      import_batch TEXT,
      source_row INTEGER,
      CHECK (amount_inr > 0 AND amount_raw > 0)
    );

    CREATE TABLE IF NOT EXISTS expense_splits (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      expense_id INTEGER REFERENCES expenses(id),
      user_id INTEGER REFERENCES users(id),
      owed_amount INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS settlements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      group_id INTEGER REFERENCES groups_table(id),
      paid_by INTEGER REFERENCES users(id),
      paid_to INTEGER REFERENCES users(id),
      amount INTEGER NOT NULL,
      settled_at DATE NOT NULL,
      notes TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      CHECK (amount > 0 AND paid_by != paid_to)
    );

    CREATE TABLE IF NOT EXISTS import_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      filename TEXT NOT NULL,
      imported_by INTEGER REFERENCES users(id),
      group_id INTEGER REFERENCES groups_table(id),
      started_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      completed_at DATETIME,
      total_rows INTEGER DEFAULT 0,
      imported_rows INTEGER DEFAULT 0,
      skipped_rows INTEGER DEFAULT 0,
      status TEXT DEFAULT 'pending',
      fx_rate_used REAL DEFAULT 83.5
    );

    CREATE TABLE IF NOT EXISTS import_anomalies (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id INTEGER REFERENCES import_sessions(id),
      row_number INTEGER NOT NULL,
      raw_data TEXT,
      anomaly_type TEXT NOT NULL,
      severity TEXT NOT NULL,
      description TEXT NOT NULL,
      suggested_action TEXT NOT NULL,
      resolution TEXT,
      user_decision TEXT DEFAULT 'pending',
      resolved_at DATETIME,
      resolved_by INTEGER REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS import_rows (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id INTEGER REFERENCES import_sessions(id),
      row_number INTEGER NOT NULL,
      raw_data TEXT NOT NULL,
      status TEXT DEFAULT 'pending',
      expense_id INTEGER REFERENCES expenses(id)
    );

    CREATE INDEX IF NOT EXISTS idx_expenses_group ON expenses(group_id);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_expenses_idempotency ON expenses(group_id, paid_by, expense_date, description, amount_inr);
    CREATE INDEX IF NOT EXISTS idx_expense_splits_expense ON expense_splits(expense_id);
    CREATE INDEX IF NOT EXISTS idx_expense_splits_user ON expense_splits(user_id);
    CREATE INDEX IF NOT EXISTS idx_settlements_group ON settlements(group_id);
    CREATE INDEX IF NOT EXISTS idx_group_members_group ON group_members(group_id);
    CREATE INDEX IF NOT EXISTS idx_group_members_user ON group_members(user_id);
    CREATE INDEX IF NOT EXISTS idx_import_anomalies_session ON import_anomalies(session_id);
    CREATE INDEX IF NOT EXISTS idx_import_rows_session ON import_rows(session_id);
  `);

  console.log('✅ Database initialized at:', DB_PATH);
  return database;
}

module.exports = { getDB, initDB };
