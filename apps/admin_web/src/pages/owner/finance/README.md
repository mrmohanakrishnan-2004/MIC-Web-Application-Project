# Owner finance module

The four HTML shells reproduce the user-supplied `stitch_laundry_p_l_statistics_module.zip` reference. Styling is compiled locally in `public/owner-finance/design.css`; the app does not execute the reference's Tailwind CDN or demo scripts. Google-hosted fonts preserve the reference typography. The sandboxed frame receives authorized finance data from `OwnerReportsPage.tsx` through a source-checked message bridge and never receives authentication tokens.

Only active Owners can use the new finance RPCs. The module never updates existing order or payment records. Operation Manager routes and screens remain unchanged.

## Accounting behavior

- Sales use fulfilled service-order final billed totals after discounts, grouped by corrected delivery date in India time. Unavailable delivery dates keep affected P&L pending.
- The current source schema does not itemize GST or revenue credit notes. The UI labels that limitation instead of inventing adjustments. Collections use non-voided transaction amounts and corrected India payment dates.
- Direct service receipts remain linked. Unallocated batch receipts are distributed to remaining billed balances by deterministic largest-remainder paise allocation. Outstanding is a single cutoff balance on completed orders, never a sum of daily balances.
- Shared expense paise are allocated to branches first, then spread across covered calendar days, including cross-month periods. All Branches sums those same daily allocations, so branch totals always reconcile.
- Approved piece wages accrue on work date and work branch at the historical rate snapshot. Edits return to pending approval. Payouts are a separate ledger and do not become a second expense.
- Missing work records are distinct from confirmed zero-piece days. Active ironing employees require work or explicit zero records for elapsed days since their account creation before monthly coverage can be confirmed. Scheduling is not available, so the reviewer explicitly accounts for non-work days.
- P&L stays blank until branch and shared coverage is confirmed, allocations are resolved, work entries exist, and wages are approved. Zero-expense coverage requires an explicit Owner confirmation.
- Closes lock these new registers and save an audit snapshot. They do not change existing operational editing permissions: source order/payment corrections can still change the live report, so those corrections require reopening and review. Snapshots are not returned recursively in regular report responses.

## Verification

Run from `apps/admin_web` using Node 26:

```text
npm run test:finance
npm run test:finance:ui
npm run build
```

The first command uses an isolated PostgreSQL-compatible test database and deterministic synthetic ledger fixtures. The browser suite starts its own Vite server on port 5189, intercepts only synthetic Supabase requests, checks all four screens and write submissions, and validates actual Excel import/export binaries. It never writes business data. Set `FINANCE_TEST_URL` and `FINANCE_SUPABASE_ORIGIN` to check a published build with the same intercepted fixture data.

The finance migration is additive. No expense or wage test data is seeded into staging. Import commits are atomic; idempotency payload mismatches, duplicate bill periods, stale wage versions, and edits to closed periods fail without partial writes.
