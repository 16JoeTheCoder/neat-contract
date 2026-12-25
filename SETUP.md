# Setup
These commands work once Phase 0 has created `package.json`. Run them in a terminal at the repo root.

## Local
    npm install
    npm run dev
Optional: `npm run pretrain`, `npm test` (first run `npx playwright install chromium`).

## Agentic deployment
The app is static: build with `npm run build`, deploy `dist/`. The deployment agent holds the credentials; never commit them.

### Cloudflare (Workers static assets)
    npx wrangler whoami
    npx wrangler deploy --assets ./dist --name neat-mech --compatibility-date 2026-12-25

### Firebase Hosting
Before any Firebase load or use, state the assumed account and project.
Account: <confirm with user>. Project: <confirm with user>.
`firebase.json` must set `hosting.public` to `dist`.

    npx firebase-tools login:list
    npx firebase-tools deploy --only hosting --project <PROJECT_ID>
