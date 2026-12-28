# Kusuma — Bloomed with Love

A non-commercial crochet portfolio built with the Next.js App Router. The collection keeps its existing `/shop` address for bookmarks. Each published piece has a `/product/[id]` page with its description, alternate photos and links to other work. The site has one mode. WhatsApp, email and phone links open general conversations.

## Run locally

Use Node.js 24 and npm. On Windows, use `npm.cmd` if PowerShell blocks `npm.ps1`.

1. Run `npm ci`.
2. If the workspace does not already have `.env.local`, copy [the example](.env.example) to that filename. Set `ADMIN_PASSWORD` to a unique random value of at least 16 characters. For a new secret run `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. Store it privately.
3. Set `LOCAL_DATABASE=1` and leave all hosted database credentials and `SITE_URL` blank. Start with `npm run dev -- --hostname 127.0.0.1 --port 3100`. Open [the portfolio](http://127.0.0.1:3100) or [admin](http://127.0.0.1:3100/admin). Run one dev server per workspace.

The embedded PostgreSQL database lives in `.local/postgres` and uploads in `.local/uploads`. Edits stay local. Without a database the public pages can still show the [bundled collection](data/store.json), but the admin needs a working database.

## Portfolio management

Sign in at `/admin`. Use Products for names, descriptions, images, featured status and publication. Collections manages categories. Renaming a category updates its pieces. Use Homepage for copy and artwork, Testimonials for quotes and Settings for contacts. The first photo appears in the gallery. Keep at least one image per piece. Save changes before switching devices. If another editor saved first, reload and reapply your changes.

Use only approved images and quotes. The bundled testimonials carry sample labels and disappear once a different quote is added. See [artwork notes](ARTWORK.md).

## Hosting and data

- Configure [environment settings](.env.example) privately in Vercel. Use `LOCAL_DATABASE=0`, an exact HTTPS origin in `SITE_URL`, a strong admin password, the Supabase project URL and a server-only storage key. Set the database URI or the pooler hostname and database password. Never put a secret in a public environment variable.
- Run `npm run supabase:check` for read-only validation. For a new project only, verify the destination and back up existing data before running `npm run supabase:setup`. Setup creates the private content and session tables plus a public WebP bucket. It seeds an empty portfolio only. Keep the boutique schema out of exposed Data API schemas.
- Public content and admin forms use the portfolio schema. Other fields on existing records are preserved privately on save. No database cleanup is required for the application.
- The optional Worker build remains separate from Vercel. Use `npm run cf:build` to build locally. Configure Hyperdrive with the Supabase session pooler, port 5432, the public CA in `supabase/prod-ca-2021.crt`, verify-full, and query caching disabled. Bind it as `HYPERDRIVE`. Configure the same admin, site and storage credentials on the Worker. Use a separate development database for local Worker tests.

## Checks

Run `npm run check`, `npm test`, `npm run build` and `npm run check:browser-secrets`. After building, `node scripts/check-production.cjs --browser` checks the production build against bundled data in headless Chrome. With a local embedded development server on port 3100, `node scripts/smoke.cjs` tests admin login, image handling, edit conflicts and logout. `node scripts/compare.cjs` records responsive homepage screenshots under `.local`.
