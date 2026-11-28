# LB-43 · Persistence UX: start screen, base-updated banner, Needs attention, status chips

**Wave 3 · Haiku · Depends on: LB-32**

## Goal

The screens and indicators around saving, restoring and upstream drift. All logic already exists in
the store; this task is presentation plus store calls.

## Read

- Spec: *UI spec → Top bar* (status chips bullet), *UI spec → Persistence*, *Data model → Ops* (stale bullet).
- Plan README: store contract (`init`, `startFromBase`, `importRecipe`, `acceptBaseUpdate`,
  `usePinnedBase`, `dropStaleOp`, `retargetStaleOp`).

## Owns

`src/ui/StartScreen.tsx`, `src/ui/StatusChips.tsx`, `src/ui/BaseUpdatedBanner.tsx`,
`src/ui/NeedsAttention.tsx`, `src/ui/persistence.itest.tsx`.

## Exact behavior

- **StartScreen** (shown by `App` when `recipe === null`):
  - While `status === "loading"`: "Loading…".
  - If `status === "error"`: the `error` text and a "Start over" button that calls `init({ search: "" })`.
  - Otherwise two cards: **Start from a base lineup** (a plain list of `listBaseLineups()` results; click →
    `startFromBase({ kind: "repo", repo: "PiratesIRC/Dispatcharr-Lineuparr-Plugin", path, ref: "main" })`)
    and **Import recipe** (file input → `importRecipe(text)`; show the error string if `ok: false`).
- **BaseUpdatedBanner:** visible when `latestSha && recipe.base.kind === "repo" && latestSha !== recipe.base.sha`.
  Text: `The base lineup changed upstream (<old7> → <new7>). Your edits were replayed on the new version.`
  plus `N edits need attention.` when `derived.stale.length > 0`. Buttons **Keep new version**
  (`acceptBaseUpdate`) and **Use my pinned version** (`usePinnedBase`).
- **NeedsAttention:** hidden when `derived.stale` is empty. Otherwise a panel titled
  `Needs attention (N)`; each item shows a one-line description of the op (e.g.
  `Move "ESPN" from Sports to Favorites`) and its `reason`, with **Delete** (`dropStaleOp(index)`) and
  **Retarget…** (a small form with selects for the category and, for channel ops, the channel, building a
  new op of the same type → `retargetStaleOp(index, op)`).
- **StatusChips:** up to three chips: `Base updated upstream` (when the banner condition holds),
  `N stale ops` (click scrolls to NeedsAttention), `iptv-org cache <age>` where age is `<1 h`, `N h`, or
  `N d` from `iptv.fetchedAt`, suffixed ` · offline` when `iptv.offline`.

## Tests (acceptance)

Render each component against a store seeded with `useStore.setState(...)`:
- StartScreen: loading, error, list click calls `startFromBase` with the right ref, import error text.
- Banner: hidden when shas equal; shows short shas and stale count; both buttons call the right action.
- NeedsAttention: description text for each op type; Delete and Retarget call the store with correct args.
- StatusChips: age formatting at 30 min, 3 h, 2 d; offline suffix.

## Out of scope

The store logic itself (LB-32). Top bar (LB-40).
