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

### Photos and making details

- Under **Website → Seasonal banners**, set an image, headline and inclusive India dates. The first enabled match takes priority on each homepage request. Move banners to change priority. Leave subtitle and introduction blank to reuse the normal homepage copy. Use Preview's date picker to check a future day. The regular homepage returns when no banner matches.
- Under **Website → Before and after**, add two matching photos and a caption per comparison. Landscape 4:3 crops work best. With no pairs, the section stays hidden.
- **Crop** works on existing photos, including new uploads. Choose a shape, zoom, then drag or use the position sliders. Applying creates a new upload. Undo or cancel before saving to keep the prior selection.
- Use the grip or arrows to arrange thumbnails in **Collections**, **Featured pieces**, individual product galleries, comparisons, process photos and testimonials. Featured pieces follow the featured slots in Products. Non-featured pieces stay in place.
- **Settings → Remember collection** is on by default. Visitors returning from a piece can resume their search, category, sort and scroll position in the same tab. This uses browser session storage and requires no visitor account.
- In **Products**, open a piece to edit yarn, hook size, dimensions and time spent. Include the units in each value. Empty fields stay hidden. The main photo opens a full-screen viewer with swipe, arrow keys, pinch, drag and zoom controls.
- In **Website → Behind the Stitches**, upload up to 12 process photos, add a caption for each, and use the arrows to arrange them. They appear on the homepage between featured pieces and testimonials. The section stays hidden until it has photos.
- **Preview** uses the current edits without publishing. Choose a page or a piece in the preview toolbar. Draft pieces with photos can be previewed individually. Uploads are stored immediately in the configured media bucket and can be accessed by URL even before the page is published.
- **Undo** and **Redo** cover up to 30 edits in the current session. Saving or reloading starts a fresh undo stack. **History** keeps the five previous portfolio versions from new saves. Restore loads a copy into the editor. Check it in Preview and save to publish. Photos used by retained versions are protected from deletion.

Successful public reads share a five-minute Next.js data cache. An admin save expires it for the next request and notifies open portfolio tabs in the same browser. Other visitors see changes on their next page load. Admin reads bypass this cache. The optional Worker uses direct reads.

## Hosting and data

- Configure [environment settings](.env.example) privately in Vercel. Use `LOCAL_DATABASE=0`, an exact HTTPS origin in `SITE_URL`, a strong admin password, the Supabase project URL and a server-only storage key. Set the database URI or the pooler hostname and database password. Never put a secret in a public environment variable.
- Run `npm run supabase:check` for read-only validation. For a new project only, verify the destination and back up existing data before running `npm run supabase:setup`. Setup creates the private content and session tables plus a public WebP bucket. It seeds an empty portfolio only. Keep the boutique schema out of exposed Data API schemas.
- Public content and admin forms use the portfolio schema. Other fields on existing records are preserved privately on save. No database cleanup is required for the application.
- The optional Worker build remains separate from Vercel. Use `npm run cf:build` to build locally. Configure Hyperdrive with the Supabase session pooler, port 5432, the public CA in `supabase/prod-ca-2021.crt`, verify-full, and query caching disabled. Bind it as `HYPERDRIVE`. Configure the same admin, site and storage credentials on the Worker. Use a separate development database for local Worker tests.

## Checks

Run `npm run check`, `npm test`, `npm run build` and `npm run check:browser-secrets`. After building, `node scripts/check-production.cjs --browser` checks the production build against bundled data in headless Chrome. With a local embedded development server on port 3100, `node scripts/smoke.cjs` tests admin login, image handling, edit conflicts and logout. `node scripts/compare.cjs` records responsive homepage screenshots under `.local`.

### Weekly spotlight and photo stories

- **Bloom of the Week** rotates published featured pieces on Mondays in India, falling back to all published pieces. Choose a piece and a start date for a seven-day override. An empty story uses the piece description. Use Preview to check any date or switch off the section.
- In **Products → Yarn to Bloom**, upload up to 12 steps for a piece. Caption and arrange them in order. Leave the section empty to hide it.
- **Colours** manages the swatches and their order. Assign colours in Products. Initial suggestions match colour words in titles. Only assigned colours on published pieces appear in search and the collection.
- **Settings** controls WhatsApp enquiries and copying links. Each draft includes the greeting, product name, link and any optional note from Products. Sharing is disabled in the admin preview.
- **Customer Diaries** accepts up to 12 photos with captions. Obtain permission before uploading because the media URL is accessible immediately. Approve each entry to display it. Replacing a photo clears approval.
