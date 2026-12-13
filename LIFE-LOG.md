# Life log: setup

## Google Sheets mode

Tick checkboxes in a Google Sheet and the page shows them. No Cloudflare needed.

**What the sheet looks like.** One tab:

- Row 1 is the header: `Date`, then one column per habit, titled with its short name from `HABITS` in `life.js`: `Up 5 am`, `Chia drink`, `Workout`, `To-do`, `Read`, `Meditate`, `Run`, `Breakfast`, `Deep work`, `Lunch`, `Chess`, `Tracked`, `Bed 10 pm`, `Photo log`. Case and extra spaces don't matter, the column order doesn't matter, and the habit's long label or id works as a title too. Other columns are ignored.
- Every row after that is one day. Column A is the date as `YYYY-MM-DD`, for example `2026-12-13`. Sheets turns typed dates into its own format, so select column A and pick Format > Number > Plain text (or Custom date and time > `yyyy-mm-dd`) before you type dates.
- The habit cells are checkboxes (Insert > Checkbox). A ticked box exports as `TRUE`. `1`, `x` and `✓` also count as ticked; anything else counts as not done.
- Rows with a bad date, a date after today (India time) or no ticks are skipped.

**Publish it.** File > Share > Publish to web. Under Link, pick the tab (not "Entire document") and "Comma-separated values (.csv)", then Publish. Copy the link. It looks like `https://docs.google.com/spreadsheets/d/e/<id>/pub?gid=0&single=true&output=csv`.

**Connect it.** In `life.html`, paste the link into `data-sheet` on `<body>`, for example `<body data-api="" data-sheet="https://docs.google.com/...&output=csv">`. Push the change.

Notes:

- Google refreshes published sheets on its own schedule. New ticks can take about 5 minutes to show on the page.
- In this mode the sheet is the only source. The page never calls the Cloudflare API, there is no edit mode (`?edit` does nothing), and the day log, photos and goals stay hidden.
- Anyone can open the published CSV link, so keep only the checklist on that tab.
- To go back to the Cloudflare log below, empty `data-sheet` again.

## Cloudflare mode

`life.html` is public. Anyone can read it. Only you can change it, with a secret token.

| Piece | Where it lives |
| --- | --- |
| Page | `life.html`, `life.js` |
| API | `functions/api/[[path]].js` (Cloudflare Pages Function) |
| Ticks, numbers, notes, goals | Cloudflare D1 database, bound as `DB` |
| Photos | Cloudflare R2 bucket, bound as `PHOTOS` |
| Edit token | Cloudflare secret `LOG_TOKEN` |

All of it fits in Cloudflare's free tier. R2 asks for a payment method before you can turn it on, even on the free tier.

## One-time setup (Cloudflare dashboard)

1. **Create the Pages project.** Workers & Pages > Create > Pages > Connect to Git > pick this repo. Framework preset: None. Build command: leave empty. Build output directory: `/`.
2. **Create the database.** Storage & Databases > D1 > Create > name it `life-log`. You don't need to create tables; the API does that on first use.
3. **Create the photo bucket.** R2 > Create bucket > name it `life-photos`.
4. **Bind them.** Pages project > Settings > Bindings > Add:
   - D1 database: variable name `DB`, database `life-log`
   - R2 bucket: variable name `PHOTOS`, bucket `life-photos`
5. **Add your token.** Pages project > Settings > Variables and Secrets > Add > Type: Secret, Name: `LOG_TOKEN`. Make the value long and random, for example from:
   ```
   node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"
   ```
   Keep it in your password manager. Don't reuse a real password.
6. **Redeploy** so the bindings apply: Deployments > latest > Retry deployment.
7. **Check it.** Open `https://<project>.pages.dev/api/log`. You should see `{"days":{},"goals":{},"updatedAt":null}`.

## Daily use

- On your phone, open `https://<your site>/life.html?edit`, paste the token, tap **Unlock**. The browser remembers it, so bookmark that page.
- Tick boxes, fill in the numbers, write a line, add a photo. Everything saves as you go.
- Photos are shrunk to 1600 px in your browser before upload, which also strips GPS location from them.
- **Lock** forgets the token on that device.
- The ‹ › arrows next to the date on the day log let you go back and fill in a missed day.

## Which domain serves it

The API only exists on Cloudflare. Pick one:

- **Move the site to Cloudflare Pages** (and add a custom domain there if you get one). Then `/api/log` works on the same site and nothing else changes.
- **Keep GitHub Pages for the site.** Then in `life.html`, set `<body data-api="https://<project>.pages.dev/api/log">` so the page on GitHub Pages reads from Cloudflare.

## Changing what you track

The lists are at the top of `life.js`:

- `HABITS`: the checklist rows. Keep each `id` once it's in use; past days are stored under it. Renaming the label is fine.
- `NUMS`: the numbers on the day log.
- `GOALS`: the "Will become" rings, with their targets.

The rules, schedule and money plan are plain HTML in `life.html`.
