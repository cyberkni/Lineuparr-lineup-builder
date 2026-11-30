# Lighthouse results

Lighthouse 12.8.2, performance category, run from the agent sandbox with the pre-installed Chromium
(`/opt/pw-browsers/chromium`, `--headless=new --no-sandbox`).

## GitHub Pages (`https://cyberkni.github.io/Lineuparr-lineup-builder/`), 2026-11-30

| | Performance | LCP | CLS | FCP | TBT |
| --- | --- | --- | --- | --- | --- |
| Mobile (after LB-59) | 92 | 3.2 s | 0 | 1.9 s | 20 ms |
| Desktop (after LB-59) | 97 | 1.2 s | 0 | 0.7 s | 0 ms |
| Mobile (Wave 5) | 91 | 3.1 s | 0.104 | | |
| Desktop (Wave 5) | 98 | 1.2 s | 0 | | |

- Mobile CLS fell from 0.104 to 0, so the LB-59 layout-shift fix works on the live site (acceptance: < 0.1).
- Request hosts seen on mobile: `cyberkni.github.io`, `api.github.com`.
- Desktop (`--preset=desktop`, measured by the orchestrator on the owner's request): accessibility 100,
  best practices 100, SEO 100 (Wave 5: 100, 96, 90). The favicon and meta description fixed the last two.
  Request hosts: `cyberkni.github.io`, `api.github.com`.

## Docker image (CI)

The `image` job in `.github/workflows/docker.yml` runs Lighthouse 12.8.2 against `http://localhost:8080/`
in mobile and desktop presets, fails below 0.90 or on any request host outside `localhost`,
`api.github.com`, `raw.githubusercontent.com` and `iptv-org.github.io`, and uploads the `lighthouse`
artifact (`mobile.json`, `desktop.json`, `summary.json` with scores, LCP, CLS and hosts).

CI scores from [Docker run 46332635116](https://github.com/cyberkni/Lineuparr-lineup-builder/actions/runs/46332635116)
(`main` at `9d93cc1`, 2026-11-30):

| | Performance | LCP | CLS | Request hosts |
| --- | --- | --- | --- | --- |
| Mobile | 95 | 2.81 s | 0 | `localhost`, `api.github.com` |
| Desktop | 100 | 0.71 s | 0 | `localhost`, `api.github.com` |
