# Expenses And Budgets

Expenses records care costs and category totals. Budgets compare those records with
user-set limits. Medication price monitoring compares explicitly linked expenses;
it does not fetch pharmacy prices or infer medications from expense descriptions.

## Budgets

Add budget sits beside Add expense on Expenses. A budget has a name, USD limit,
inclusive start/end dates, and one category or All categories. New budgets default
to the current month; dates can be changed. A zero limit is valid. Overlapping
budgets are checked independently. Editing/deleting uses shared dialogs, outline
edit controls, red outline delete controls, confirmation, pending-write dismissal
guards, and version checks. Deleting a budget retains expenses. A deleted budget ID cannot be reused by a delayed create retry; only its ID and family ID are retained to enforce this.

Totals include **all care profiles in the selected family**, through today, within
the budget's own dates/category. Person/period/category filters still filter the
expense list and its summary; they do not change a family's budget. Both views label
this scope. Home shows active budgets with the same progress rendering. Past/future
budgets remain visible on Expenses. Only active budgets with spending strictly
greater than their limit produce warnings; reaching the limit exactly is not an overrun.

## Medication Price History

In the shared Home/Expenses form, choose Medication as the category, select the
person's medication, and enter a refill size such as `30 tablets`. The link is
optional; unlinked expenses still count toward budgets. A linked expense requires a
refill size. Use consistent wording between records; comparisons ignore surrounding
spaces and capitalization.

The latest expense is compared with the preceding expense for the same person,
medication, currency, and refill size. Expense date determines order, with recording
time breaking same-day ties. Different refill sizes have separate histories. One
live warning per matching history shows previous/current amounts and dates. A later
equal/lower price clears it. Editing/deleting expenses recalculates warnings.
Automatic warnings do not insert duplicate manual assistance reports.

Medication deletion retains expense amounts and refill history but clears the live
link, ending automatic comparisons for those records. Renaming changes the displayed
medication name. Moving medication to another person does not transfer old expenses
or compare them against the new person's costs.

## Warnings And Resources

Home combines financial warnings with its existing Attention Needed categories.
Expenses and Patient Assistance use the same financial categories and capped detail
popups. Medications uses the same price-increase category. Price warnings follow the
shared person filter; budget warnings use family totals. Exceeded budgets precede
assistance/reminder warnings. Loading, empty, error, retry, colors, and popup dismissal
use shared components.

Medication warnings use the [Patient Assistance](patient-assistance.md) catalog.
Other budget warnings link to [USAGov financial-hardship resources](https://www.usa.gov/financial-hardship),
checked December 3, 2026. These are external directories, not eligibility decisions
or guarantees of aid. Resource URLs send no patient data. Applications/payments remain
external. Warnings are in-app; no new push/email service is introduced.

## Persistence And Concurrency

Demo mode uses the existing browser database and shared Web Lock without resetting
storage. Unchanged creation retries reuse a stable UUID; different payloads cannot
reuse it. Budget edits/deletions require the displayed version. Competing changes
return 409 and refresh data; reopen the editor to review the latest budget. Saves
preserve list filters. Family switches close editors. Expense edits and deletions
also require the version originally displayed. A stale write returns 409 without
changing data. Delete confirmations capture that original version; background
refreshes cannot silently approve deletion of a newer record. Close and reopen
after a conflict. Expense writes refresh all
financial summaries; existing storage/focus handling refreshes other demo tabs.

`nurture-api/src/shared/finance.mjs` calculates summaries in both API modes.
The module and its type declarations live under the API source tree so the existing
Dockerfile includes them; the client imports that same calculation without duplication.
PostgreSQL checks family
membership within each budget and expense write transaction, holding membership
until the write finishes. Summary reads use one repeatable-read
snapshot for budgets, expenses, and medications. Values are integer cents; totals
beyond safe integer precision fail instead of silently rounding.

## Real Backend Activation

The API is staged; no application database or environment is changed by this work.
Apply migrations including `1796256000000_financial-monitoring.sql` and
`1796342400000_finance-write-guards.sql`, then enable
`ENABLE_FINANCES_API=true`. This mounts expense CRUD and finance/budget routes.
Enable medication endpoints for medication selection and use the existing real
client API/authentication configuration. The old optional `circles.budget` value is
not assigned a guessed period/category; explicit budget records supply this flow.

## Verification

- `npm run typecheck --prefix client`
- `npm run lint --prefix client`
- `npm test --prefix client`
- `npm run build --prefix client`
- `npm run test:finances --prefix nurture-api`

Set `FINANCE_TEST_DATABASE_URL` to a separate local database with `test` in its name
for PostgreSQL tests. Tests create/drop an isolated schema and reject the application
database URL. Existing expense integration tests use `EXPENSE_TEST_DATABASE_URL` with
the local `nurture_expenses_test` database. No application data is used.
