/**
 * Words typed on the page, broken into lines (#reader-page-text). Pure. `most` and `widthOf` are in one unit, whichever: the
 * box they are typed in breaks them on the screen (`white-space: pre-wrap; overflow-wrap: anywhere`), and this finds the same
 * breaks for the mark that is kept. A line goes on to the next at a space; a word longer than a whole line is cut.
 */
export function wrapWords(text: string, most: number, widthOf: (s: string) => number): string {
  const fits = (s: string) => widthOf(s) <= most, out: string[] = [];
  for (const line of text.split('\n')) {
    let now = '';
    for (const word of line.split(' ')) {
      const on = now ? `${now} ${word}` : word;
      if (fits(on)) { now = on; continue; }
      if (now) out.push(now);
      now = '';
      // By letter as it is read, an emoji never cut in half.
      for (const ch of word) { if (now && !fits(now + ch)) { out.push(now); now = ''; } now += ch; }
    }
    out.push(now);
  }
  return out.join('\n');
}
