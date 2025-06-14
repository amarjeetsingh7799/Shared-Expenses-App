# Decision Log

This document records the significant architectural and product decisions made during the transition from a messy spreadsheet prototype to a production-grade enterprise application.

## 1. Math and Precision: Integers vs Floating-Point
- **Options Considered:**
  1. Use standard floating-point numbers (`REAL` in SQLite, standard JS division).
  2. Use Decimal libraries (`decimal.js`).
  3. Store all amounts strictly as integers (Cents) multiplied by 100.
- **Decision:** **Option 3 (Integers/Cents)**
- **Why:** In early prototypes, splitting a $100 expense 3 ways resulted in `33.3333333`, permanently destroying `.01` of financial value. Standard JS floats are highly dangerous for financial systems. We strictly enforced storing all data as `amount_raw_cents` and computing division using `Math.floor()` with a greedy remainder algorithm (the first `n` people get `+1` cent) to ensure the books *always* balance precisely to 0.

## 2. Defensive Validation
- **Options Considered:**
  1. Manual `if/else` checks inside the Express routes.
  2. Mongoose schema validation.
  3. **Zod** schema validation middleware.
- **Decision:** **Option 3 (Zod)**
- **Why:** Manual `if` statements fail to scale and miss edge cases (like checking if an amount is negative). We chose Zod because it cleanly separates validation logic from business logic. Zod acts as an impenetrable shield intercepting malformed payloads before they ever touch our database, easily scaling to type-check `participants` arrays and specific enums.

## 3. Database Engine
- **Options Considered:**
  1. PostgreSQL.
  2. MongoDB.
  3. **SQLite**.
- **Decision:** **Option 3 (SQLite)**
- **Why:** Since the flatmates needed a "fast, proper app", SQLite offered zero-configuration deployment and lighting-fast read/write times without the overhead of spinning up a Dockerized Postgres container. By setting `journal_mode = WAL`, we achieved near-Postgres concurrency performance while retaining the simplicity of a single `.db` file.

## 4. Idempotency & Concurrency
- **Options Considered:**
  1. Caching headers in a Redis cluster.
  2. Ignoring idempotency.
  3. **Composite Unique Database Index**.
- **Decision:** **Option 3 (Database Index)**
- **Why:** We needed a way to prevent users from accidentally double-clicking the "Submit Expense" button. Instead of setting up an expensive Redis cache, we enforced a `UNIQUE INDEX` on `(group_id, paid_by, expense_date, description, amount_inr)`. If two identical requests hit the server, SQLite violently rejects the second one, enforcing idempotency at the lowest possible level.
