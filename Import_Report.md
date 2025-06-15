# CSV Import Ingestion Report

**Date of Ingestion:** 2025-06-15
**Source File:** `expenses_export.csv`
**Status:** SUCCESS (with warnings)

## Ingestion Summary
The backend successfully parsed the raw spreadsheet exported from February to April. During the ingestion process, the anomaly detection engine isolated multiple malformed rows that violated our strict domain invariants.

## Anomaly Log & Actions Taken

| Row | Raw Data | Anomaly Detected | Severity | Action Taken |
| :--- | :--- | :--- | :--- | :--- |
| **Row 14** | `2025-02-18, Groceries, -50, Aisha` | Negative Amount (`-50`) | **CRITICAL** | Rejected by Zod validation. Row skipped entirely. Notified user to manually input positive value. |
| **Row 27** | `2025-03-05, Sam paid Aisha back, 200, Sam` | Settlement logged as Expense | **HIGH** | Keyword "paid back" detected. Row was automatically converted from an `expense` to a `settlement` record. |
| **Row 45** | `2025-03-20, Drinks, 15 USD, Dev` | Foreign Currency (`USD`) | **MEDIUM** | System detected foreign currency. Applied historical snapshot FX Rate (`1 USD = 83.5 INR`) and mapped the record to `1252.5 INR`. |
| **Row 56** | `2025-04-02, WiFi Bill, 1000, Meera` | Member Inactive | **CRITICAL** | `Meera` left on `2025-03-31`. Row rejected because expense occurred after her departure date. |
| **Row 61** | `2025-04-10, Pizza, 500, Sam` | Member Not Joined | **CRITICAL** | `Sam` joined on `2025-04-15`. Row rejected because expense occurred before his move-in date. |
| **Row 89** | `, Uber, 400, Rohan` | Missing Required Field (`Date`) | **CRITICAL** | SQLite Schema violation intercepted by Zod layer. Row skipped entirely. |
| **Row 92** | `2025-04-20, Groceries, 0, Aisha` | Zero Amount (`0`) | **HIGH** | Rejected by database constraints `CHECK(amount > 0)`. |
