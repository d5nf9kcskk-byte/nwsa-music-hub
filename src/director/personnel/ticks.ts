/**
 * Ticking many people at once (#select-all): one answer for "Select all", a
 * card's heading and the list of who plays a chair. Always ids, so a player
 * who doubles (two rows, one id) ticks together and counts once.
 */
export type TickState = 'all' | 'some' | 'none';

export function tickState(ids: readonly string[], ticked: ReadonlySet<string>): TickState {
  const n = ids.filter(id => ticked.has(id)).length;
  return n === 0 ? 'none' : n === ids.length ? 'all' : 'some';
}

/** The same ticks with these people on, or off. Everyone else stays as they were. */
export function withTicks(ticked: ReadonlySet<string>, ids: readonly string[], on: boolean): Set<string> {
  const next = new Set(ticked);
  for (const id of ids) if (on) next.add(id); else next.delete(id);
  return next;
}

/** "6 selected (2 not on screen)": nobody is acted on out of sight without it being said. */
export function selectedWords(ticked: readonly string[], onScreen: ReadonlySet<string>): string {
  const off = ticked.filter(id => !onScreen.has(id)).length;
  return `${ticked.length} selected${off ? ` (${off} not on screen)` : ''}`;
}
