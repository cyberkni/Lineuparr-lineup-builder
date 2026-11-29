/** "1 channel", "2 channels". Irregular plurals pass their own form. */
export function plural(n: number, one: string, many: string = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Human age for the offline notice: `<1 h`, `N h` under a day, then `N d`. */
export function formatAge(fetchedAt: number, now: number): string {
  const ms = Math.max(0, now - fetchedAt);
  if (ms < HOUR) return "<1 h";
  if (ms < DAY) return `${Math.floor(ms / HOUR)} h`;
  return `${Math.floor(ms / DAY)} d`;
}
