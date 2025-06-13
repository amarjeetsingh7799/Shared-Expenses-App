# SCOPE & Anomaly Log

## Data Anomalies Handled
When ingesting the chaotic historical CSV spreadsheet, the following anomalies were identified and mitigated by the system architecture:

1. **Foreign Currencies (USD vs INR)**
   - *Problem:* Half the trip was recorded in USD, but the sheet treated it as a 1:1 ratio with INR (e.g. 50 USD = 50 INR).
   - *Handling:* The database schema now features `currency` and `fx_rate` columns. The ingestion pipeline detects `USD` and automatically applies a historical exchange rate (e.g., 1 USD = 83.5 INR) to normalize the `amount_inr` value.

2. **Settlements Logged as Expenses**
   - *Problem:* Entries like "Sam paid Aisha back" were recorded as generic group expenses, inflating the total group spend.
   - *Handling:* A regex-based detection system flags words like "paid back", "settle", or "transfer". These rows are categorized explicitly as `is_settlement = 1` or mapped to the `settlements` table to prevent them from affecting the net group spending.

3. **Inconsistent Membership Dates**
   - *Problem:* Meera left at the end of March, and Sam joined mid-April. Some expenses were logged for the entire group when members were not actually present.
   - *Handling:* The `group_members` table now tracks `joined_at` and `left_at` dates. Expenses occurring outside a member's residency period bypass them when performing 'equal' splits.

4. **Negative or Zero Amounts**
   - *Problem:* Inconsistent manual formatting led to `< 0` and `= 0` values.
   - *Handling:* Strict Zod schema validation and database-level `CHECK (amount_raw > 0)` constraints absolutely reject non-positive expenses.

5. **External/Guest Members**
   - *Problem:* 'Dev' was present for the trip but is not a persistent flatmate.
   - *Handling:* Dev is modeled as an inactive user who can be tied to specific expense splits without being a permanent member of the `group_members` table.

## Database Schema
The system runs on **SQLite** to maximize portability and I/O performance.

- **`users`**: `id`, `name`, `email`, `password_hash`, `avatar_color`, `created_at`
- **`groups_table`**: `id`, `name`, `description`, `created_by`, `currency`
- **`group_members`**: `id`, `group_id`, `user_id`, `joined_at`, `left_at` (Enforces temporal membership)
- **`expenses`**: `id`, `group_id`, `description`, `amount_raw` (Integer cents), `currency`, `fx_rate`, `amount_inr` (Integer cents), `paid_by`, `split_type`, `expense_date`, `is_settlement`, `is_deleted`
- **`expense_splits`**: `id`, `expense_id`, `user_id`, `owed_amount` (Integer cents - precisely handles remainder cents)
- **`settlements`**: `id`, `group_id`, `paid_by`, `paid_to`, `amount` (Integer cents)
