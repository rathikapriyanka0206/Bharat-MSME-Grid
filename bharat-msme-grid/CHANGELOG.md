# Changelog

All notable changes to the **Bharat MSME Financial Early-Warning Grid** are recorded below.

## [1.0.0] - Modular Refactor & Full Feature Pass

### Structure & Design
- Split monolithic `grid_fixed.html` into modular files: `index.html`, `css/style.css`, and six plain JavaScript modules (`app.js`, `audit.js`, `data.js`, `analytics.js`, `report.js`, `auth.js`).
- Added short purpose headers to every source file and readable formatting throughout.
- Moved **all** colours (including print colours) into `:root` CSS variables in `css/style.css`; zero hard-coded colours in JavaScript.
- Fixed dark-theme styling for `<textarea>` elements, added keyboard `:focus-visible` outlines, accessible menu `aria-label`, outside-tap mobile drawer backdrop, and clean single-elevation cards (removed nested double borders).
- Preserved `prefers-reduced-motion` (including `::after`) and safe-area insets for mobile viewports.

### Features & Bug Fixes
1. **Flexible column mapping on upload**
   - Added separate auto-detection for Invoice Date vs Due Date and Client vs Supplier.
   - Kept digits in header normalisation so numbered headers never collide.
   - Added a **preview of the first 5 data rows** on the mapping screen.
   - Blocked imports with a clear inline error whenever required fields are unmapped or mapped twice.
   - Added Indian `DD/MM/YYYY` date parsing and quote-aware tab/comma delimiter detection.
2. **Add More Data, Validation & Duplicates**
   - Enforced exact duplicate detection on `(customer, date, amount, type, description)` regardless of Invoice ID.
   - Rejected missing customer/party rows with row-level reasons (`q.miss` fixed).
   - Fixed rejected-count mismatch between mapping summary and Data Quality card, and added category filters (`All` / `Validation` / `Duplicates`).
   - Updated manual single-transaction entry to validate customer name, paid date, duplicate rule, org source label, and version tracking.
   - Fixed Dataset Versions table to read actual `v.st` (`Active` / `Superseded` / `Deleted`) instead of hard-coding status.
3. **What-If Scenarios**
   - Centralised all `HEALTH`, `COLLECTION_WEIGHTS`, `FORECAST`, `WARNINGS`, and `SCENARIO` (`NORMAL` / `ATTENTION` / `WEAK`) thresholds in one documented `THRESHOLDS` object in `js/analytics.js`.
   - Removed duplicate customer filter/sort logic and duplicate baseline scenario calls.
   - Added strict validation for Opening Cash and Assumed Monthly Cost inputs (empty string no longer coerces to `0`).
4. **Close Report**
   - Converted Report into a dedicated page with a working **Close Report** button returning straight to Dashboard without reloading.
   - Improved Download cleanup (`URL.revokeObjectURL`) and blocked-download error feedback.
   - Added clipboard fallback (`execCommand('copy')`) for restricted contexts.
   - Added clean print stylesheet and explicit non-financial-advice footer.
5. **Sign Up & Workspaces**
   - Added email format validation and pure-JS SHA-256 fallback so login/sign-up works even when `crypto.subtle` is unavailable on `file://`.
   - Added explicit prototype notice on the home screen, login/sign-up views, and privacy consent screen.
   - Fixed HTML escaping (`esc`) to also escape single quotes `'`.
6. **Owner Console**
   - Aggregated company count, uploads, and record counts across *all* companies per user in the Users table.
   - Logged every owner action (`ALERT_REVIEWED`, `ALERT_ACKNOWLEDGED`, `USER_SUSPENDED`, `USER_RESTORED`).
   - Added null-safety if an alert references a deleted/missing user.
7. **Audit Trail & Security Alerts**
   - Added real **in-app owner security popup** on unreviewed alerts (persisted across user -> owner logins).
   - Persisted failed login and failed upload counters inside `DB.fails`.
   - Labelled simulated test events clearly as `(simulated)`.
   - Fixed audit search to include Org ID with field separators and added truncation note above 200 rows.
8. **Delete & Recover Dataset**
   - Replaced permanent delete with a session-scoped **Recently Deleted** recovery list and **Restore** / **Discard** buttons.
   - Kept confirmation dialog for **Reset to Demo Data** and logged dedicated `DATASET_DELETED`, `DATASET_RESTORED`, and `WORKSPACE_RESET` audit events.

### Deliverables
- Added synthetic sample files under `assets/sample/` (`.csv` and `.xlsx`), `README.md`, `CHANGELOG.md`, `LICENSE`, and `docs/screenshots/`.
