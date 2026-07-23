INVOICE PRO LOGIN FIX

The login itself was succeeding in Supabase, but app.js crashed immediately after login
because it called .catch() on a Supabase query builder.

Replace only:
js/app.js

GitHub steps:
1. Open dotcodigitals/invoice-pro.
2. Open the js folder.
3. Open app.js.
4. Click Edit.
5. Replace all contents with this corrected app.js.
6. Commit to main.
7. Wait 1–3 minutes.
8. Open:
   https://dotcodigitals.github.io/invoice-pro/?loginfix=1
9. Press Ctrl + Shift + R once.

Do not replace index.html or config.js for this fix.
