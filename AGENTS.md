# AGENTS.md

## Cursor Cloud specific instructions

### Project overview

Static portfolio website (HTML/CSS/JS). No build tools, no package manager. Served directly as static files.

One small backend: `functions/api/[[path]].js` is a Cloudflare Pages Function behind `life.html` (the public life log). It stores the log in a D1 database (`DB` binding) and photos in an R2 bucket (`PHOTOS` binding), and only accepts writes that carry the `LOG_TOKEN` secret. Setup steps are in `LIFE-LOG.md`. It does nothing on GitHub Pages.

### Running locally

Serve the site using any static HTTP server from the repo root:

```
python3 -m http.server 8080
```

Then open `http://localhost:8080` in a browser.

### Key pages

- `index.html` — Homepage: hero (email, social icons, and a random picture from `assets/collection/NNN.jpg` with a Change button; the picture count is `data-count` on `.collection`), selected work (Recl, Freya Trades, Dupgs, Centrol Matrix), "Who I am" (six `<li>` lines that `script.js` turns into a die: one line per roll, in order; the pips match the line number, so keep it at six), receipts with the GitHub graph, what I do + stack, now building, latest writing, "Around here" tiles, contact
- `work.html` — The four case studies. Smaller projects live in blog posts, not here
- `about.html` — About page, contact links, inspiration credit
- `blog.html` + `blog/*.html` — Blog index and posts (one shared post template). `blog-about.html` is the long personal story. `builds.html` redirects to `blog/everything-ive-built.html`
- `books.html`, `movies.html`, `paintings.html` — Cover shelf, poster grid (hotlinked Wikipedia / Open Library images) and painting gallery
- `pnl.html` — Trading PnL dashboard (loads Chart.js from CDN; charts require Google Sheets API data to populate)
- `life.html` + `life.js` — Life log. Visitors see the year scale, the checklist sheet with its score curve and the year grid; the day log with photos, goals, rules, schedule and money plan (`.owner-only`) show only in edit mode. The habit, number and goal lists are arrays at the top of `life.js`. Open with `?edit` to unlock editing with the token. If `data-sheet` on `<body>` holds a published Google Sheet CSV URL, the ticks come from that sheet instead (Cloudflare API not used) and the page has no edit mode; see `LIFE-LOG.md`.
- `404.html` — Not-found page. `resume.html`, `previewresume.html`, `certificate.html`, `theme-test.html` are kept but not linked
- `styles.css` — All styles
- `script.js` — Theme toggle (circle reveal), clock, copy email, image viewer, hero picture shuffle, Instagram "I don't use it" note, the Who I am die, and the site footer. The footer (line, links and the big "asutoosh." drawn as pixels that scatter from the pointer) is built in `script.js` and added to every page in `.frame` except `life.html` and the unlinked pages, so edit its text there, not in the HTML

### Notes

- No lint, test, or build commands exist — this is plain HTML/CSS/JS with no tooling.
- The PnL page fetches data from a Google Sheets endpoint; charts will appear empty without that external data (this is expected locally).
- Theme preference is persisted in `localStorage`.
- With a plain static server, `life.html` shows "The live log isn't connected yet" and empty boxes. That's expected; the API only runs on Cloudflare Pages.
