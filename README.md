# AEO Brief

**AEO Brief** is an honest, evidence-backed Answer Engine Optimization (AEO) technical audit and monthly change-brief web app for small businesses and local or niche operators. It checks what a public website actually shows to Google, Bing, and AI search tools, then turns the findings into a short decision brief.

Every finding comes from live server-side fetches of the site itself. AEO Brief does not scrape consumer AI products, and it does not invent rankings, traffic, or mention counts. `llms.txt` is treated as an optional, unproven informational signal.

**Live demo:** [aeo-brief.apps.grok.bot](https://aeo-brief.apps.grok.bot)

## Features

- **Live technical audit of any public URL**
  - Page status and HTTPS
  - `robots.txt` crawler access, kept separate for search engines, AI retrieval (answer engines), and AI training
  - `sitemap.xml` and optional `llms.txt`
  - Structured data (JSON-LD) and entity clarity: business name, hours, phone, address, and pricing in visible page text
  - Business type tailored to the site: Local Service, Restaurant / Food, Blog / Publisher, E-commerce, or General
  - Optional crawl of up to 5 key subpages (for example menu, FAQ, contact, or about pages), flagging issues such as duplicate page titles
  - Server-side fetch protections (private and internal addresses are refused) and simple rate limiting
- **Snapshot history and change diffs.** Each audit is saved as a snapshot. Re-running a domain shows what changed since the last check, which makes a monthly change brief easy.
- **Buyer-question worksheet.** Record the questions real customers ask and mark how ready the site is to answer each one. Only checked questions appear in exports.
- **Plain English (Owner View) by default.** A jargon-free brief with a two-sentence bottom line, a five-item search readiness checklist, a plain key-pages table, and everyday-language fixes, with no crawler jargon.
- **Optional Technical (Web Developer) view.** The same findings with exact crawler names, structured-data types, and URL evidence for whoever maintains the site.
- **One-click exports.** A **Print / Save PDF** layout sized for one US Letter page, and **Copy Markdown**, both following whichever view is active.
- **No paid third-party APIs required.**

## Built with

Built and iterated using **Grok Bot** and **Grok Build**.

## Tech stack

- [Next.js](https://nextjs.org/) 15 (App Router) with React 19 and TypeScript
- [Cheerio](https://cheerio.js.org/) for HTML parsing
- Storage: embedded [PGlite](https://pglite.dev/) locally, or Postgres when `DATABASE_URL` is set

## Run locally

Requires Node.js 20 or newer.

```bash
git clone https://github.com/1leescott/aeo-brief.git
cd aeo-brief
npm install
npm run dev
```

Then open [http://localhost:3000](http://localhost:3000). Local snapshots are stored in `.pglite/`, which is git-ignored.

Other scripts:

```bash
npm run build   # production build (applies migrations when DATABASE_URL is set)
npm run start   # serve the production build
npm run lint    # ESLint
```

### Storage

| Setting | Behavior |
|---|---|
| No `DATABASE_URL` (default for local use) | Uses embedded PGlite stored in `.pglite/` |
| `DATABASE_URL` set | Uses Postgres; `npm run build` runs `scripts/migrate.mjs` against it (`DATABASE_URL_UNPOOLED` is used for migrations if set) |

No API keys or environment secrets are needed to run the app locally.

## What AEO Brief does not do

- It does not query ChatGPT, Perplexity, Google AI Overviews, or other AI products.
- It does not claim rankings, citations, or traffic.
- It only audits publicly reachable pages.
