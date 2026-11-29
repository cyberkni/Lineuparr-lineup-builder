import fc from "fast-check";
import type { ChannelRef, Op, WorkingLineup } from "../types.ts";

/** Names that stress unicode handling and collisions between random ops (en dash, accents, repeats). */
const RANDOM_NAMES = [
  "Local – New York",
  "Local - New York",
  "Café Été",
  "Ünïcode",
  "Zz",
  "News",
  "Sports",
  "ESPN",
  "2024",
  "",
];

/** Weights: about 80 % of generated references point at something that exists in the base. */
const EXISTING = 8;
const RANDOM = 2;

const randomName: fc.Arbitrary<string> = fc.oneof(
  { weight: 3, arbitrary: fc.constantFrom(...RANDOM_NAMES) },
  { weight: 1, arbitrary: fc.string({ maxLength: 8 }) },
);

function categoryName(base: WorkingLineup): fc.Arbitrary<string> {
  const names = base.categories.map((c) => c.name);
  if (names.length === 0) return randomName;
  return fc.oneof(
    { weight: EXISTING, arbitrary: fc.constantFrom(...names) },
    { weight: RANDOM, arbitrary: randomName },
  );
}

function channelRef(base: WorkingLineup): fc.Arbitrary<ChannelRef> {
  const refs = base.categories.flatMap((c) =>
    c.channels.map((ch) => ({ cat: c.name, name: ch.name, number: ch.number })),
  );
  const random = fc
    .tuple(categoryName(base), randomName)
    .map(([cat, name]): ChannelRef => ({ cat, name }));
  if (refs.length === 0) return random;
  const existing = fc
    .tuple(fc.constantFrom(...refs), fc.boolean())
    .map(([r, withNumber]): ChannelRef => (withNumber ? r : { cat: r.cat, name: r.name }));
  return fc.oneof(
    { weight: EXISTING, arbitrary: existing },
    { weight: RANDOM, arbitrary: random },
  );
}

const index = fc.integer({ min: -2, max: 90 });
const maybeIndex = fc.option(index, { nil: undefined });

/** One op, mostly referencing existing categories and channels of `base`. */
export function opArb(base: WorkingLineup): fc.Arbitrary<Op> {
  const cat = categoryName(base);
  const ref = channelRef(base);
  const channels = fc.oneof(
    fc.constant("delete" as const),
    cat.map((moveTo) => ({ moveTo })),
  );
  const withIndex = <T extends Op>(op: T, i: number | undefined): T =>
    i === undefined ? op : { ...op, index: i };
  return fc.oneof(
    fc
      .tuple(randomName, maybeIndex)
      .map(([name, i]) => withIndex<Op>({ op: "addCategory", name }, i)),
    fc
      .tuple(cat, fc.oneof(cat, randomName))
      .map(([from, to]): Op => ({ op: "renameCategory", from, to })),
    fc.tuple(cat, channels).map(([name, ch]): Op => ({ op: "removeCategory", name, channels: ch })),
    fc.tuple(cat, index).map(([name, i]): Op => ({ op: "moveCategory", name, index: i })),
    fc
      .tuple(ref, cat, maybeIndex)
      .map(([ch, to, i]) => withIndex<Op>({ op: "moveChannel", ch, to }, i)),
    fc
      .tuple(ref, cat, maybeIndex)
      .map(([ch, to, i]) => withIndex<Op>({ op: "copyChannel", ch, to }, i)),
    ref.map((ch): Op => ({ op: "removeChannel", ch })),
    fc.tuple(ref, index).map(([ch, i]): Op => ({ op: "reorderChannel", ch, index: i })),
  );
}

/** A recipe's ops: 0 to 40 of them. */
export function opsArb(base: WorkingLineup): fc.Arbitrary<Op[]> {
  return fc.array(opArb(base), { minLength: 0, maxLength: 40 });
}
