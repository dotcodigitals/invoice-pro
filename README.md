# Invoice Pro — Supabase Edition

A polished multi-business invoice and receipt app with private accounts and an owner-only analytics dashboard.

## Setup
1. In Supabase, open **SQL Editor** and run `supabase-schema.sql`.
2. Go to **Authentication → Providers → Email** and enable Email/Password.
3. For easiest testing, temporarily turn off **Confirm email**. Turn it back on before public launch.
4. Upload all files to regular hosting, Netlify, Vercel, GitHub Pages, or your LIW WORGS domain.
5. Create the owner account using `liwworgsinc@gmail.com`. That email is automatically assigned the `admin` role.

## Owner admin
The admin dashboard shows registered users, active users in the last 30 days, invoices created, total documents, and a per-business usage table. Admin access is protected in the database, not just hidden in the UI.

## GitHub note
The repository `dotcodigitals/invoice-pro` was empty when inspected. The currently connected GitHub identity had read-only permission, so these files could not be pushed automatically. Grant the connected account write access, or upload the contents manually.
