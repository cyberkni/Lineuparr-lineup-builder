# LB-53 · Dockerfile, GitHub Pages workflow, README

**Wave 4 · Haiku · Depends on: all of Wave 3**

## Goal

Ship the static build two ways and document the project.

## Read

- Spec: *Architecture → Runtime* (last bullet: deploy targets); *Staged build plan → Stage 6*.
- `vite.config.ts` (LB-01 made `base` read `process.env.BASE_PATH`, default `/`).

## Owns

`Dockerfile`, `.dockerignore`, `deploy/nginx.conf`, `.github/workflows/pages.yml`,
`.github/workflows/docker.yml`, `e2e/docker-smoke.spec.ts`, `README.md` (root; replace it).

## Exact requirements

- **Dockerfile**, multi-stage: `node:22-alpine` runs `npm ci && npm run build`; final stage
  `nginx:1.27-alpine` copies `dist/` to `/usr/share/nginx/html` and `deploy/nginx.conf`. Listens on **8080**,
  runs as non-root (`USER nginx`, pid file in `/tmp`).
- **nginx.conf:** `listen 8080;` SPA fallback `try_files $uri /index.html;`; gzip on for
  `application/json text/css application/javascript`; `Cache-Control: no-cache` for `index.html` and
  `/data/*.json`, `max-age=31536000, immutable` for `/assets/`.
- **pages.yml:** on push to `main` and `workflow_dispatch`: build with `BASE_PATH=/<repo name>/`, upload
  with `actions/upload-pages-artifact@v3`, deploy with `actions/deploy-pages@v4`
  (`permissions: pages: write, id-token: write`). Note in README that Pages must be enabled in repo settings
  and may not be available for private repos on the free plan; Docker is the fallback.
- **docker.yml:** on push/PR: build the image, run it on 8080, `curl -fsS localhost:8080/` and
  `/data/dmas.json`, then run `e2e/docker-smoke.spec.ts` with `BASE_URL=http://localhost:8080`.
- **docker-smoke.spec.ts:** self-contained (does not use LB-51's helper). A `page.route("**/*")` handler
  records every request host, lets localhost through, and aborts everything else; load the app, open the
  base picker, then assert the recorded non-localhost hosts ⊆ `api.github.com`, `raw.githubusercontent.com`,
  `iptv-org.github.io`.
- **README.md:** what the app does (3 lines), screenshot placeholder, quick start (`npm ci`, `npm run dev`),
  tests (all commands incl. `uv run --project tools pytest`), refresh market data
  (`uv run tools/build_markets.py …`), deploy (Docker build/run, Pages, `npx serve dist`), **how to add a
  correction** (short version + link to `docs/corrections.md`), links to the design spec and this plan.

## Tests (acceptance)

- `docker build -t lineup-builder . && docker run -d -p 8080:8080 lineup-builder` then
  `curl -fsS localhost:8080/` returns the index; `/data/zip-dma.json` has `Content-Type: application/json`.
- `actionlint` clean on both workflows (see LB-11 for the command).
- Lighthouse performance ≥ 90 against the container (record the score in your report):
  ```bash
  npx --yes lighthouse@12 http://localhost:8080 --only-categories=performance --chrome-flags="--headless --no-sandbox" --output=json --output-path=./lh.json
  ```

## Out of scope

App code. Perf budget test (LB-52).
