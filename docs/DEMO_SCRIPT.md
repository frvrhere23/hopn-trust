# Screen recording script (about 2:30)

Use the live URL. Keep two browser windows (or a normal and a private window) ready.

1. **0:00 Login and roles (40 s).** Log in as `admin@acme-demo.example`; point at the nav (Users, Audit, Settings are visible). Log out, log in as `viewer@acme-demo.example`: only Suppliers is visible. Say the server enforces this too, not only the UI.
2. **0:40 Data separation (20 s).** As Acme, open Suppliers: no `GLOBEX ONLY` rows. Mention that Globex has its own data and that ids from another organisation return 404.
3. **1:00 Upload and quarantine (60 s).** As Admin, Settings: show Pass 80 / Quarantine 50. Upload `sample-data/suppliers_sample.csv`. Show the counts, then hover a few reason codes (`INVALID_EMAIL`, `DUPLICATE_IN_FILE`, `VERY_STALE_DATE`). Open Quarantine: approve one row, reject another. Show the Suppliers page now includes the approved row with its source file and upload time.
4. **2:00 Audit log (30 s).** Open Audit log: login, upload, settings change, quarantine decisions. Optionally change a role in Users first so it shows up.
5. **2:30 Close.** One sentence on what is still open (see the README security note).

Before recording: change nothing in the sample file; upload it once on a fresh organisation, so every row is new (a second upload would flag everything as `DUPLICATE_EXISTING`).
