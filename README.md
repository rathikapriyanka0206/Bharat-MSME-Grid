# Bharat MSME Financial Early-Warning Grid

A static, browser-only student FinTech prototype that analyses an MSME's receivables, payables, ageing, and projected 90-day cash flow — flagging early-warning signals and stress-testing decisions with What-If scenarios.

**Author:** Designed & Developed by Rathika Priyanka S A

---

## Honesty & Prototype Notice

Please read these notes carefully — they are part of the project by design:

- **Prototype only:** This app is a browser-based student prototype, not a production financial platform.
- **No real database:** Data is saved only in your browser's `localStorage`. Clearing browser data removes it, and browser storage is **not** a real database or multi-device backend.
- **Not a credit score:** The 0–100 Financial Health Score is a rule-based analytical estimate built for learning and demonstration.
- **Not guaranteed predictions:** 30/60/90-day cash-flow forecasts are rule-based estimates using age-weighted collection factors and run-rate assumptions.
- **Assumptions clearly labelled:** Opening cash defaults to ₹5.0 L as an assumption unless you enter your real balance. When a file has no supplier or expense rows, monthly costs are estimated at 75% of expected 90-day collections ÷ 3 solely so What-If cost sliders can operate.
- **Not financial advice:** Report output and recommendations are analytical suggestions for educational review only.
- **No false claims:** This project makes no claim of certification, bank partnerships, legal compliance verification, or government approval.
- **Demo owner account:** `owner@grid.demo` / `Owner@123` is included purely to test the Owner Console in this prototype and must never be used in a real deployment.

---

## Project Structure

```text
bharat-msme-grid/
├── index.html          # Page shell linking local CSS, JS modules, and SheetJS (cdnjs)
├── css/
│   └── style.css       # Full design system (all colours defined as CSS variables in :root)
├── js/
│   ├── app.js          # Boot, state, localStorage helpers, SHA-256 helper, navigation
│   ├── data.js         # Demo dataset, CSV/TSV/XLSX parsing, mapping preview, validation, recovery
│   ├── analytics.js    # Health score, ageing, 90-day forecast, centralised thresholds, What-If, Q&A
│   ├── auth.js         # Sign up, login, workspaces, multi-company views, owner console
│   ├── audit.js        # Audit trail logging, security events, owner in-app alert popup
│   └── report.js       # Financial health report screen, close-to-dashboard, copy, download, print
├── assets/
│   └── sample/         # Synthetic CSV and XLSX test files (no real people's data)
├── docs/
│   └── screenshots/    # Folder for project screenshots
├── README.md
├── CHANGELOG.md
├── .gitignore
└── LICENSE
```

---

## Features Implemented

1. **Flexible Column Mapping on Upload**
   - Supports `.csv`, `.tsv`, `.txt`, `.xls`, `.xlsx`, and pasted comma-/tab-separated text.
   - Auto-detects likely headers case-insensitively, ignoring spaces and underscores (while keeping digits so headers like `Amount_30` and `Amount_60` do not collide).
   - Separate mapping dropdowns for Invoice ID, Client/Customer, Supplier/Vendor, Invoice Date, Due Date, Amount, Paid Date, Type, Status, and Description.
   - Displays a **preview of the first 5 data rows** before importing and rejects imports with a clear message if required fields are unmapped or duplicated across dropdowns.
   - Handles both ISO (`YYYY-MM-DD`) and Indian (`DD/MM/YYYY`) date formats.

2. **Add More Data, Duplicate Detection & Data Quality**
   - Three entry methods: upload a file, paste spreadsheet/CSV rows, or enter one transaction manually.
   - Exact duplicate rule: matches `(customer, date, amount, type, description)` regardless of Invoice ID.
   - Row-level validation rejects missing customer/party, zero or negative amounts, and invalid dates — shown in a filterable **Data Quality Issues** table (All / Validation / Duplicates).
   - Every import or manual entry creates a **Dataset Version** (`V1`, `V2`, ...) recording source, date, total records, added count, duplicates skipped, validation errors, and status (`Active` / `Superseded` / `Deleted`).

3. **What-If Scenario Simulator**
   - Interactive sliders for customer payment improvement %, supplier cost increase %, operating expense increase %, and major customer delay in days.
   - All `NORMAL` / `ATTENTION` / `WEAK` thresholds live in one documented `THRESHOLDS` object at the top of `js/analytics.js`.
   - Displays Baseline vs Scenario side by side with exact cash deltas, individual factor impact, and sensitivity table.

4. **Dedicated Financial Health Report**
   - Working **Close Report** button that returns directly to the Dashboard without reloading.
   - **Download Report (.txt)** with proper cleanup and blocked-download feedback.
   - **Copy Report** with fallback copy mechanism when `navigator.clipboard` is restricted.
   - Clean print stylesheet (**Print / Save PDF**) and explicit non-financial-advice footer.

5. **Sign Up, Login & Isolated Workspaces**
   - Sign up with name, company name, validated email, and password (minimum 6 characters).
   - Stores only a random salt + SHA-256 hash (with a pure-JS SHA-256 fallback so it still works on `file://`).
   - Supports multiple companies per user with side-by-side company comparison.

6. **Owner Console (Demo Admin Only)**
   - Restricted to the owner role (`owner@grid.demo` / `Owner@123`).
   - Shows aggregated metrics across all users' companies, without exposing raw transaction lines.
   - Supports suspending/restoring users, reviewing activity, and acknowledging or restricting security alerts — every action is written to the audit trail.

7. **Audit Trail & Security Alert Popups**
   - Logs logins, logouts, uploads, duplicate detections, dataset edits, deletions, restores, workspace resets, report generation, suspensions, and alert actions.
   - Raises an **in-app popup for the owner** on repeated failed logins, repeated failed uploads, high-duplicate uploads, or the simulated test event (clearly labelled `(simulated)`).

8. **Delete & Recover Dataset**
   - Deleting a dataset moves a recoverable snapshot to **Recently Deleted** for the current session instead of immediately erasing it.
   - **Reset to Demo Data** asks for confirmation first and logs `WORKSPACE_RESET`.

---

## Sample Test Data (`assets/sample/`)

All sample files contain 100% synthetic data (no real people or real businesses):

- `sample_msme_ledger.csv` — 12 clean synthetic rows across invoices, supplier payables, and expenses, including an extra unmapped column (`Branch_Code`) to verify extra-column preservation.
- `sample_msme_ledger.xlsx` — Excel workbook version of the same clean ledger for testing SheetJS `.xlsx` parsing.
- `sample_duplicates_and_errors.csv` — Contains an exact duplicate with a different Invoice ID, a missing customer row, zero amount, negative amount, invalid text date (`not-a-date`), and valid `DD/MM/YYYY` Indian dates.
- `sample_invalid_missing_amount.csv` — Missing the required Amount column to verify mapping validation blocks import.

---

## How to Run Locally

1. **Direct open:** Double-click `index.html` in a modern browser. (Internet access is only needed once if you want `.xlsx` parsing via cdnjs SheetJS; CSV/TSV/paste/demo work completely offline.)
2. **Simple local server (recommended):**
   ```bash
   python3 -m http.server 8000
   ```
   Then open `http://localhost:8000`.

---

## How to Deploy on GitHub Pages

1. Create a GitHub repository and push the contents of `bharat-msme-grid/` to the `main` branch.
2. Open **Settings → Pages**.
3. Under **Build and deployment**, select **Deploy from a branch** → Branch: `main` → Folder: `/ (root)` → **Save**.
4. Wait ~1 minute and open the generated `https://<username>.github.io/<repo>/` URL.

No build step, backend, API key, or environment variable is required.

---

## Known Limitations & Next Steps (Interview Talking Points)

- **Backend & Real Database:** Replace `localStorage` with PostgreSQL or Firestore behind a REST/GraphQL API so data persists across devices with real tenant isolation.
- **Real Authentication & RBAC:** Move login/sessions server-side using bcrypt/Argon2 password hashing, HTTP-only Secure cookies, MFA, and rate limiting.
- **Bank & Accounting Integrations:** Connect Account Aggregator (AA) / GSTN / Tally / Zoho Books exports with explicit user consent instead of manual file uploads.
- **Forecast Calibration:** Replace rule-based age weights with historical customer-level payment distributions once multi-year real datasets are available.
- **Automated Testing:** Add Playwright E2E checks covering mobile width (`375px`), CSV/XLSX imports, error cases, and owner alert popups.
- **Privacy & Legal Review:** Conduct formal DPDP Act / legal compliance review before accepting real customer financial data.
