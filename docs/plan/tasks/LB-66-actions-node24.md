# LB-66 · Move GitHub Actions off the deprecated Node 20 runtime

**Wave 7b · Haiku · Depends on: LB-65 (merge after it; both edit `docker.yml`)**

## Goal

Every CI run warns: "Node.js 20 is deprecated. The following actions target Node.js 20 but are being
forced to run on Node.js 24: actions/checkout@v4, actions/setup-node@v4, astral-sh/setup-uv@v5". Bump each
action to its first major version that targets Node 24, before GitHub removes the fallback.

## Owns

`.github/workflows/*.yml` (`uses:` lines only, plus any input renamed by a new major version).

## Behavior

- For each `uses:` in `ci.yml`, `docker.yml`, `pages.yml`, `canary.yml` and `markets.yml`, look up the
  action's releases. Pick the lowest major version whose `action.yml` declares `runs.using: node24`, or
  the current major if it already does. Candidates: `actions/checkout`, `actions/setup-node`,
  `actions/cache`, `actions/upload-artifact`, `actions/github-script`, `actions/configure-pages`,
  `actions/upload-pages-artifact`, `actions/deploy-pages`, `astral-sh/setup-uv`,
  `peter-evans/create-pull-request`.
- Read each bumped action's release notes for breaking changes to inputs or defaults, and adapt. One
  example: a newer `setup-uv` may change cache defaults.
- Pin by major tag (`@v5`), as the repo does today. Don't pin SHAs.

## Tests (acceptance)

- `uvx --from actionlint-py actionlint .github/workflows/*.yml` clean.
- After the merge, CI, Docker and Pages are green on GitHub, and their logs no longer show the Node 20
  warning. Trigger `canary.yml` and `markets.yml` once by `workflow_dispatch`, and report their results
  (a canary failure caused by upstream drift isn't this card's problem; a workflow-syntax or action error
  is).
- The report lists every action, with old version → new version and any changed input.

## Out of scope

Job logic, schedules and permissions.
