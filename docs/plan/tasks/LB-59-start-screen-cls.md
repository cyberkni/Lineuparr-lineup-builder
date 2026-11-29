# LB-59 · Start screen: no layout shift when the base list arrives

**Wave 6 · Haiku · Depends on: LB-52**

## Goal

Lighthouse (mobile, Pages, 2026-11-29) reports CLS 0.104. On narrow screens the start screen stacks
**Import recipe** under **Start from a base lineup**. The base card first shows a one-line
"Loading base lineups…", then grows to the full list (up to `60vh`), and that pushes the import card down.

## Owns

`src/ui/layout.css` (start-screen rules only) and the new `e2e/start-cls.spec.ts`. Change
`src/ui/StartScreen.tsx` only if a styling hook is missing, and report it if you do.

## Behavior

- The base card has a fixed height that does not depend on what it shows (loading, list, or listing
  error). Its list scrolls inside it. Height: `calc(60vh + 4rem)` on every width.
- Select the card with hook-contract selectors only, e.g.
  `[data-testid="StartScreen"] article[aria-labelledby="start-from-base"]`. No positional selectors.
- Use a flex column: the heading and any error stay at their natural size, and the list area takes the rest
  with `min-height: 0; overflow: auto`.

## Tests (acceptance)

- `e2e/start-cls.spec.ts`, at 375×812 and 1280×800:
  - Hold the GitHub contents listing with a `page.route` registered after `mockUpstream`. Release it from
    the test once `Loading base lineups…` is visible; no timers.
  - Sum `layout-shift` entries (with `hadRecentInput` false) through a `PerformanceObserver` installed by
    `addInitScript`, and assert the sum is **< 0.01** after the list renders.
  - The import card's top edge is the same before and after the list arrives.
- `e2e/layout.spec.ts` stays green, including the start screen at 375×812 with no horizontal scroll.

## Out of scope

Other screens' layout, and the base list's content.
