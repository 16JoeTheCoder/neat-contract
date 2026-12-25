# Setup
Run these in a terminal at the repo root. Node 22 or newer.

## Local
    npm install
    npm run dev
Optional (each needs `npx playwright install chromium` once, except pretrain):
- `npm run pretrain`: retrains the shipped brains in `public/genomes/`.
- `npm run bake`: re-renders the mech sprites in `public/atlas/` from `art3d/`.
- `npm test`: browser and animation checks.
- `/?mock=1` runs the UI on fake data; `/gallery.html` (dev only) shows every module and animation.

## Agentic deployment
The app is static: `npm ci && npm run build`, then deploy `dist/`. The deployment agent holds the credentials; never commit them.

### Cloudflare (Workers static assets)
    npx wrangler whoami
    npx wrangler deploy --assets ./dist --name neat-mech --compatibility-date 2026-12-25

### Firebase Hosting
Before any Firebase load or use, state the assumed account and project.
Account: <confirm with user>. Project: <confirm with user>.
`firebase.json` must set `hosting.public` to `dist`.

    npx firebase-tools login:list
    npx firebase-tools deploy --only hosting --project <PROJECT_ID>
