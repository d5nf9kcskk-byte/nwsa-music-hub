/**
 * The parser behind the director's formatting toolbar — no JSX, no CSS, so
 * `npx tsx src/shared/richText.selfcheck.ts` can pin its behavior the same
 * way the calendar-view and sign-up-eligibility self-checks pin theirs.
 * `src/shared/richText.tsx` renders what this returns.
 *
 * Why it pairs delimiters across the WHOLE text before splitting lines: the
 * renderer this replaced matched emphasis within a single line, so a bold
 * span the director opened on one line and closed three lines later never
 * matched and students read the raw asterisks. Multi-line spans are how
 * people actually type, so they are the case that has to work.
 *
 *   **bold**   *italic*   __underline__   ~~strike~~   `code`
 *   # Big heading      ## Heading      ### Small heading
 *   -# small print
 *   - bullet       1. numbered       > quote
 *   [label](https://…)   [label](/event/abc)   [label](font:georgia)
 *
 * Anything that does not pair up stays the literal character that was typed.
 */

export type RichMark = 'bold' | 'italic' | 'underline' | 'strike' | 'code';
/** The faces the toolbar's font control offers. Deliberately a closed set —
 *  free-form font names in world-readable text would let one announcement
 *  make the public site look broken. */
export type RichFont = 'serif' | 'sans' | 'mono' | 'georgia';
export type RichBlockKind = 'p' | 'h1' | 'h2' | 'h3' | 'small' | 'quote' | 'bullet' | 'ol' | 'blank';

export interface RichSegment {
  text: string;
  marks: RichMark[];
  /** Set by `[label](url)`. Already vetted by safeHref() — the renderer may
   *  put this straight into an href. */
  href?: string;
  /** Set by `[label](font:georgia)`. */
  font?: RichFont;
}

export interface RichBlock {
  kind: RichBlockKind;
  /** The typed number on an `ol` line ("3" for "3. Tune"). */
  marker?: string;
  segments: RichSegment[];
}

/** Longest delimiters first — `**` must win over `*`. */
const DELIMS: { chars: string; mark: RichMark }[] = [
  { chars: '**', mark: 'bold' },
  { chars: '__', mark: 'underline' },
  { chars: '~~', mark: 'strike' },
  { chars: '`', mark: 'code' },
  { chars: '*', mark: 'italic' },
];

/** Line-leading shorthand. `-#` is checked before `-`, `###` before `#`. */
const BLOCK_PREFIXES: { re: RegExp; kind: RichBlockKind }[] = [
  { re: /^###[ \t]+/, kind: 'h3' },
  { re: /^##[ \t]+/, kind: 'h2' },
  { re: /^#[ \t]+/, kind: 'h1' },
  { re: /^-#[ \t]+/, kind: 'small' },
  { re: /^>[ \t]+/, kind: 'quote' },
  { re: /^[-•*][ \t]+/, kind: 'bullet' },
  { re: /^\d+[.)][ \t]+/, kind: 'ol' },
];

/**
 * The href allowlist for `[label](target)` and for every stored link the
 * public pages render (parts, documents, related links).
 *
 * Rich text is world-readable (announcements) and an assistant holding the
 * `announcements` capability can write it, so this is fail-closed: anything
 * not explicitly allowed is not a link at all. `javascript:`, `data:` and
 * `vbscript:` fall through every branch, and so does protocol-relative
 * `//evil.com` (the classic bypass of a naive "starts with a slash" check),
 * along with `/\evil.com`, which a browser reads the same way. A relative
 * address carries no whitespace or control character, since a browser drops
 * a tab or newline inside one and could join `/` and `/` into `//`.
 */
export function safeHref(raw: string): string | undefined {
  const t = raw.trim();
  if (!t) return undefined;
  if (/^(\/(?![/\\])|\.\/(?![/\\])|#)[^\s\\]*$/.test(t)) return t; // in-app: /x, ./x, #x
  if (/^https?:\/\//i.test(t)) return t;
  if (/^webcal:\/\/[^\s/]/i.test(t)) return t;
  if (/^mailto:[^\s@?]+@[^\s@?]+(\?\S*)?$/i.test(t)) return t;
  if (/^tel:\+?[\d().\- ]*\d[\d().\- ]*$/i.test(t) && (t.match(/\d/g) ?? []).length >= 3) return t;
  if (/^sms:(\+?[\d().-]*\d[\d().-]*)?(\?\S+)?$/i.test(t) && t.length > 4) return t;
  if (/^www\./i.test(t)) return `https://${t}`;
  return undefined;
}

/** Only a web address opens in a new tab; an in-app path, an anchor, a phone
 *  number, a text, an email or a calendar opens where it is. */
export function opensInNewTab(href: string): boolean {
  return /^https?:/i.test(href);
}

/** href, target and rel for a stored address (a part, a file, a form): vetted
 *  by safeHref, and only a web link opens a new tab. A call, a text, an
 *  email, a calendar subscription or an in-app link opens in place. */
export function linkAttrs(raw: string): { href?: string; target?: '_blank'; rel?: string } {
  const href = safeHref(raw);
  return href && opensInNewTab(href) ? { href, target: '_blank', rel: 'noopener noreferrer' } : { href };
}

export interface BracketSpan {
  start: number;
  end: number;
  label: string;
  href?: string;
  font?: RichFont;
}

/** Label: no `]` and no newline. Target: no whitespace and no `)`. Both must
 *  be non-empty, so "[see] (below)" written as prose is left alone. */
const BRACKET_RE = /\[([^\]\n]+)\]\(([^)\s]+)\)/g;
const FONT_TARGET = /^font:(serif|sans|mono|georgia)$/i;

/**
 * Find every `[label](target)` construct. A target that is neither a known
 * font nor an href safeHref() will vouch for produces NO span — the
 * characters stay literal rather than being silently swallowed, so nothing a
 * director typed can vanish from the screen.
 */
export function findBracketSpans(text: string): BracketSpan[] {
  const out: BracketSpan[] = [];
  BRACKET_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = BRACKET_RE.exec(text)) !== null) {
    const [whole, label, target] = m;
    const font = target.match(FONT_TARGET)?.[1].toLowerCase() as RichFont | undefined;
    const href = font ? undefined : safeHref(target);
    if (!font && !href) continue;
    out.push({
      start: m.index,
      end: m.index + whole.length,
      label,
      ...(href ? { href } : {}),
      ...(font ? { font } : {}),
    });
  }
  return out;
}

interface Pair { open: number; close: number; len: number; mark: RichMark }

const isSpace = (ch: string | undefined) => ch === undefined || /\s/.test(ch);

/** A link is opaque — see the URL skip in `pairDelimiters`. Kept in step with
 *  the pattern in components/Linkify.tsx, and sticky so it can only match at
 *  the position being scanned. */
const URL_AT = /(?:https?:\/\/|www\.|[a-z0-9-]+(?:\.[a-z0-9-]+)+\/)[^\s<>"']+/iy;

/**
 * Pair up emphasis delimiters across the whole text.
 *
 * A delimiter may OPEN only when the character after it is not a space. A
 * LONE `*` may close only when the character before it is not a space either
 * — that strict flanking rule is what keeps arithmetic ("2 * 3") from
 * turning into markup. A MULTI-character delimiter (`**`, `__`, `~~`) is
 * deliberate markup nobody types by accident, so it may also close after a
 * space: double-clicking a word in Firefox selects its trailing space, so the
 * toolbar writes "**black ** shoes", and refusing to close there put the raw
 * asterisks back on students' screens — the very thing this renderer exists
 * to prevent.
 */
function pairDelimiters(text: string, spans: BracketSpan[] = []): Pair[] {
  const pairs: Pair[] = [];
  const stack: { mark: RichMark; index: number }[] = [];
  const spanAt = new Map(spans.map(sp => [sp.start, sp]));
  let i = 0;
  while (i < text.length) {
    // A [label](target) construct is opaque for the same reason a bare URL
    // is: a Drive target is full of underscores, and reading those as
    // underline markup deletes them from the address. The cost is that
    // emphasis cannot nest INSIDE a label — **[label](/x)** works,
    // [**label**](/x) does not.
    const span = spanAt.get(i);
    if (span) { i = span.end; continue; }

    // URLs are opaque. A Drive link to the parts is full of underscores
    // ("/d/1a__b__c/view"); treating those as underline markup deleted them
    // from the address and handed students a broken link.
    // Cheap gate: only try the URL match where one could begin.
    if (/[a-z0-9]/i.test(text[i]) && (i === 0 || !/[a-z0-9-]/i.test(text[i - 1]))) {
      URL_AT.lastIndex = i;
      const url = URL_AT.exec(text);
      if (url) {
        // The URL pattern is greedy, so "**see https://…/view**" would eat the
        // closing delimiter along with the address. Hand back any trailing run
        // that closes a mark which is actually open right now.
        let end = i + url[0].length;
        for (let trimming = true; trimming && end > i + 1;) {
          trimming = false;
          for (const open of stack) {
            const dl = DELIMS.find(x => x.mark === open.mark);
            if (dl && end - dl.chars.length > i && text.startsWith(dl.chars, end - dl.chars.length)) {
              end -= dl.chars.length;
              trimming = true;
              break;
            }
          }
        }
        i = end;
        continue;
      }
    }

    const match = DELIMS.find(x => text.startsWith(x.chars, i));
    if (!match) { i++; continue; }
    // Close the INNERMOST open mark first, but ONLY where the run of
    // delimiter characters is longer than the one greedily matched — i.e.
    // the "***both***" case, where there are enough characters to close two
    // marks. Preferring the innermost mark unconditionally was worse than
    // the bug it fixed: in "*see **this** now*" it read the "**" as a
    // closing "*" for the italic and destroyed the nested bold.
    let run = 0;
    while (text[i + run] === text[i]) run++;
    const top = stack[stack.length - 1];
    const topDelim = top && top.mark !== match.mark && run > match.chars.length
      ? DELIMS.find(x => x.mark === top.mark && text.startsWith(x.chars, i))
      : undefined;
    const d = topDelim ?? match;
    const len = d.chars.length;

    // Code spans are opaque: whatever sits between the backticks is literal,
    // so scan straight to the closing tick instead of pairing inside it.
    if (d.mark === 'code') {
      const close = text.indexOf('`', i + 1);
      if (close > i + 1 && !isSpace(text[i + 1]) && !isSpace(text[close - 1])) {
        pairs.push({ open: i, close, len: 1, mark: 'code' });
        i = close + 1;
      } else {
        i += 1;
      }
      continue;
    }

    let matchIdx = -1;
    for (let k = stack.length - 1; k >= 0; k--) {
      if (stack[k].mark === d.mark) { matchIdx = k; break; }
    }
    // A lone `*` may close only when the character before it is not a space,
    // which keeps arithmetic ("2 * 3") out of the markup. A multi-character
    // delimiter may ALSO close after a space — the toolbar writes
    // "**black ** shoes" when a double-click takes the trailing space — but
    // only when it cannot be read as an opener instead, or a later opener
    // would reach back and close a mark that was never meant to end there.
    if (matchIdx >= 0 && (!isSpace(text[i - 1]) || (len > 1 && isSpace(text[i + len])))) {
      const open = stack[matchIdx];
      stack.length = matchIdx; // anything opened inside and left open is literal
      pairs.push({ open: open.index, close: i, len, mark: d.mark });
      i += len;
      continue;
    }
    if (!isSpace(text[i + len])) {
      stack.push({ mark: d.mark, index: i });
      i += len;
      continue;
    }
    i += len;
  }
  return pairs;
}

type Tok =
  | { index: number; len: number; kind: 'mark'; mark: RichMark; on: boolean }
  | { index: number; len: number; kind: 'span'; span: BracketSpan };

/** The text with delimiters removed, cut into runs that share a mark set.
 *  A `[label](target)` construct contributes ONE segment — its label,
 *  carrying whatever marks were open around it. */
function toSegments(text: string): RichSegment[] {
  const spans = findBracketSpans(text);
  const toks: Tok[] = [
    ...pairDelimiters(text, spans).flatMap((p): Tok[] => [
      { index: p.open, len: p.len, kind: 'mark', mark: p.mark, on: true },
      { index: p.close, len: p.len, kind: 'mark', mark: p.mark, on: false },
    ]),
    ...spans.map((sp): Tok => ({ index: sp.start, len: sp.end - sp.start, kind: 'span', span: sp })),
  ].sort((a, b) => a.index - b.index);

  const segs: RichSegment[] = [];
  const active: RichMark[] = [];
  let pos = 0;
  for (const tk of toks) {
    if (tk.index > pos) segs.push({ text: text.slice(pos, tk.index), marks: [...active] });
    if (tk.kind === 'span') {
      segs.push({
        text: tk.span.label,
        marks: [...active],
        ...(tk.span.href ? { href: tk.span.href } : {}),
        ...(tk.span.font ? { font: tk.span.font } : {}),
      });
    } else if (tk.on) active.push(tk.mark);
    else {
      const k = active.lastIndexOf(tk.mark);
      if (k >= 0) active.splice(k, 1);
    }
    pos = tk.index + tk.len;
  }
  if (pos < text.length) segs.push({ text: text.slice(pos), marks: [...active] });
  return segs;
}

/**
 * Blocks, one per typed line — including the empty ones, because a director
 * who left a blank line between two paragraphs meant it to be there.
 * A span that crosses a newline contributes a segment to each line it covers.
 */
export function parseRichText(text: string): RichBlock[] {
  const lines: RichSegment[][] = [[]];
  for (const s of toSegments(text)) {
    const parts = s.text.split('\n');
    parts.forEach((part, i) => {
      if (i > 0) lines.push([]);
      // Spread, don't rebuild: href/font must survive the line split or a
      // link silently degrades to plain text.
      if (part) lines[lines.length - 1].push({ ...s, text: part });
    });
  }

  return lines.map(line => {
    const head = line[0]?.text ?? '';
    // Shorthand is only shorthand in literal text. A link labelled "- parts"
    // is a link, not a bullet, and stripping its label would be silent.
    const literalHead = !line[0]?.href && !line[0]?.font;
    const hit = literalHead ? BLOCK_PREFIXES.find(b => b.re.test(head)) : undefined;
    if (!hit) {
      return line.length === 0 ? { kind: 'blank' as const, segments: [] } : { kind: 'p' as const, segments: line };
    }
    const segments = [{ ...line[0], text: head.replace(hit.re, '') }, ...line.slice(1)]
      .filter(s => s.text.length > 0);
    return {
      kind: hit.kind,
      marker: hit.kind === 'ol' ? head.match(/^(\d+)[.)]/)?.[1] : undefined,
      segments,
    };
  });
}

/**
 * Plain-text form — for ICS descriptions, previews, and anywhere markup
 * would be noise rather than formatting.
 *
 * A link becomes "label (url)": dropping the address is what makes a link
 * useless in a calendar description or a printed program. `origin`
 * absolutizes app-relative hrefs — a feed carrying a bare "/event/x" is a
 * broken link, and this module cannot import ORG without breaking the Node
 * self-check that pins it.
 */
export function richTextToPlain(text: string, origin = ''): string {
  const base = origin.replace(/\/$/, '');
  const flatten = (s: RichSegment) => {
    if (!s.href) return s.text;
    const url = s.href.startsWith('/') ? `${base}${s.href}` : s.href;
    return s.text === url ? url : `${s.text} (${url})`;
  };
  return parseRichText(text)
    .map(b => {
      const body = b.segments.map(flatten).join('');
      if (b.kind === 'bullet') return `• ${body}`;
      if (b.kind === 'ol') return `${b.marker}. ${body}`;
      return body;
    })
    .join('\n');
}
