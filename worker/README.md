# LinguaLens Worker

Cloudflare Worker that powers the hover-to-translate feature.

## Endpoints

- `GET /health` — liveness check.
- `POST /translate` — translation endpoint. See `../docs/superpowers/specs/2026-04-20-hover-to-translate-design.md` for the contract.

## Development

```bash
npm install
npm test           # Vitest + Miniflare
npm run dev        # Local Worker at http://127.0.0.1:8787
```

## Deployment

Requires `wrangler login` first.

```bash
npm run deploy:staging
npm run deploy     # production
```

## Config

Set `ALLOWED_ORIGINS` per environment to the extension's origin, e.g.:
`chrome-extension://<your-extension-id>`.

## Golden-set quality

Last run: 2026-04-21 → 10/10 passed. See `test/golden/translations.json`.
Target: ≥90% before production deploy. Populate more cases (target: 30+) as usage reveals weaknesses.
