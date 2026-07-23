INVOICE PRO PREMIUM UPGRADE

WHAT THIS ADDS
- Business logo upload, drag-and-drop, preview, compression, removal, and Supabase saving
- Logo shown in the business workspace and on document previews
- Branded PDF invoice and receipt downloads
- View, PDF, and Mark Paid document controls
- Better invoice builder with reusable catalog selection
- Fixed or percentage discounts
- Tax, shipping, notes, terms, payment method, and payment reference
- Expanded business and client address fields
- Invoice and receipt prefixes
- Currency selection
- Client and catalog deletion
- Cleaner loading flow to prevent the login and dashboard from overlapping
- Improved owner analytics table

INSTALLATION
1. Open https://github.com/dotcodigitals/invoice-pro
2. Replace the repository's index.html with the index.html in this package.
3. Open the js folder and replace js/app.js with the app.js in this package.
4. Leave js/config.js unchanged.
5. Commit both files to the main branch.
6. Wait 1–3 minutes for GitHub Pages to update.
7. Open:
   https://dotcodigitals.github.io/invoice-pro/?upgrade=premium
8. Press Ctrl + Shift + R once.

DATABASE
The existing Supabase businesses table already contains logo_data_url and the other fields used by this upgrade. No new SQL should be required.

LOGO STORAGE
Logos are resized and compressed in the browser, then stored privately in the signed-in business row. This avoids requiring a paid storage service for the first version.
