import { Pick } from '../../shared/Pick';
import { useMemo, useRef, useState } from 'react';
import { ArrowDownWideNarrow, ChevronLeft, ChevronRight, GripVertical, Plus, Sparkles, Trash2 } from 'lucide-react';
import { fmtMonthYear, weekdayInitials } from '../../shared/dates';
import { parseSignupSlotText, mergeSlotDefs, slotsForDates } from '../../shared/signupSlotParse';
import { parseDate, todayStr, toDateStr } from '../utils';
import {
  defaultSlotTimes, formatClockMin, formatSignupSlotLabel, formatSlotDuration,
  minutesToParts, moveItem, partsToMinutes, snapMinute, sortSlotDefs,
  SLOT_AMPM, SLOT_HOURS_12, SLOT_MINUTE_STEPS,
} from '../../shared/signupSlotTimes';
import { FilterMenu } from '../../shared/FilterMenu';
import { SIGNUP_SLOT_GRADES, canRemoveSlot, compactOptionGrades, trimOptionGrades } from '../../shared/signupSlots';
import { isMdcpsSchoolDay } from '../../shared/academicCalendars.ts';

declare const __ORG_PERSONNEL__: boolean;
/** A personnel org has no school calendar: every day is open. */
const isOpenDay = (d: string) => __ORG_PERSONNEL__ || isMdcpsSchoolDay(d);
import type { SignupSlotDef } from '../types';
import { GrowTextarea } from '../../shared/GrowTextarea';

type Ampm = (typeof SLOT_AMPM)[number];

const NL_EXAMPLE = `March 3 and 4, 3-5pm every 15 minutes
March 10, 2pm-2:30pm`;

const SPLIT_OPTIONS = [0, 15, 20, 30, 45, 60] as const;

const GRADE_FILTER_OPTS = SIGNUP_SLOT_GRADES.map(g => ({ value: g, label: g }));

/** "Mon, Sep 7" — how a closure is named in a warning, short enough to list
 *  several of them in one sentence. */
function fmtClosure(date: string): string {
  return parseDate(date).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

/** Build / edit bookable time slots: describe many at once, multi-day calendar,
 *  or line-by-line manual fallback. Optional per-slot grade limits (e.g. 12th
 *  only) for lesson-time sign-ups. New slots land in time order; drag the grip
 *  (or arrow-key it) to override. */
export function SignupSlotBuilder({ slotDefs, manualDraft, optionGrades, bookedIndices, onChange }: {
  slotDefs: SignupSlotDef[];
  manualDraft: string;
  /** Parallel to manual lines when not using calendar defs. */
  optionGrades?: Record<string, string[]>;
  /**
   * Slot positions a student has already booked.
   *
   * A booking points at its slot POSITION (`slotBookingId` is
   * `formId__questionId__slotIndex`), never at the time itself — so ANY edit
   * that shifts positions hands someone else's time to a student who already
   * booked. Reordering was blocked from the start; deleting was not, and
   * `slotDefs.filter()` silently pulled every later slot down one. Slot 2's
   * booking then pointed at what used to be slot 3, on the roll sheet, in the
   * director's calendar, and in the subscribed ICS feed — with nothing
   * anywhere saying it had moved.
   */
  bookedIndices?: Set<number>;
  onChange: (patch: {
    slotDefs?: SignupSlotDef[];
    slotManualDraft?: string;
    optionGrades?: Record<string, string[]>;
  }) => void;
}) {
  const locked = (bookedIndices?.size ?? 0) > 0;
  const today = todayStr();
  const [cursor, setCursor] = useState(() => parseDate(today));
  const [pickedDates, setPickedDates] = useState<Set<string>>(() => new Set([today]));
  const [rangeAnchor, setRangeAnchor] = useState<string | null>(null);
  const [start, setStart] = useState(defaultSlotTimes().startMin);
  const [end, setEnd] = useState(defaultSlotTimes().endMin);
  const [splitMin, setSplitMin] = useState<number>(0);
  const [nlText, setNlText] = useState('');
  const [manualOpen, setManualOpen] = useState(!!manualDraft && slotDefs.length === 0);
  const [bulkGrades, setBulkGrades] = useState<string[]>([]);
  const [drag, setDrag] = useState<{ from: number; to: number } | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const y = cursor.getFullYear();
  const mo = cursor.getMonth();
  const cells = useMemo(() => {
    const firstWd = new Date(y, mo, 1).getDay();
    const days = new Date(y, mo + 1, 0).getDate();
    const out: (string | null)[] = [];
    for (let i = 0; i < firstWd; i++) out.push(null);
    for (let d = 1; d <= days; d++) out.push(toDateStr(new Date(y, mo, d)));
    while (out.length % 7 !== 0) out.push(null);
    return out;
  }, [y, mo]);

  const nlPreview = useMemo(() => (nlText.trim() ? parseSignupSlotText(nlText) : null), [nlText]);

  const pickedList = useMemo(() => [...pickedDates].sort(), [pickedDates]);
  /** Days picked in the calendar that MDCPS is closed for. */
  const pickedClosures = useMemo(() => pickedList.filter(d => !isOpenDay(d)), [pickedList]);
  /** Slots ALREADY on the form that sit on a closure — the ones that are
   *  wrong right now, as opposed to about to be. Without this the warning
   *  only ever catches the next mistake, never the one already saved. */
  const savedClosures = useMemo(
    () => [...new Set(slotDefs.map(d => d.date).filter(d => d && !isOpenDay(d)))].sort(),
    [slotDefs],
  );
  const duration = formatSlotDuration(start, end);
  const blockValid = end > start;
  const pendingCalendar = useMemo(
    () => (blockValid && pickedList.length > 0
      ? slotsForDates(pickedList, start, end, splitMin || null)
      : []),
    [pickedList, start, end, splitMin, blockValid],
  );

  function withBulkGrades(defs: SignupSlotDef[]): SignupSlotDef[] {
    if (!bulkGrades.length) return defs;
    return defs.map(d => ({ ...d, grades: [...bulkGrades] }));
  }

  function commitSlots(next: SignupSlotDef[]) {
    onChange({
      slotDefs: locked ? next : sortSlotDefs(next),
      slotManualDraft: '',
      optionGrades: undefined,
    });
  }

  /** Row order on screen: the saved order with any in-flight drag applied. */
  const rowOrder = useMemo(() => {
    const base = slotDefs.map((_, i) => i);
    return drag ? moveItem(base, drag.from, drag.to) : base;
  }, [slotDefs, drag]);

  function onGripDown(e: React.PointerEvent<HTMLButtonElement>, displayIndex: number) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    // preventDefault stops the text selection a drag would otherwise start —
    // and also stops the browser focusing the button, which left the arrow-key
    // reorder promised in this grip's own aria-label unreachable by mouse.
    e.preventDefault();
    e.currentTarget.focus();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({ from: displayIndex, to: displayIndex });
  }

  function onGripMove(e: React.PointerEvent<HTMLButtonElement>) {
    if (!drag) return;
    const rows = Array.from(listRef.current?.querySelectorAll<HTMLElement>('[data-slot-row]') ?? []);
    // Rows render in pending order; drop before the first row whose midpoint is
    // below the pointer (else at the end).
    let to = rows.length - 1;
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i].getBoundingClientRect();
      if (e.clientY < r.top + r.height / 2) { to = i; break; }
    }
    if (to !== drag.to) setDrag(d => (d ? { ...d, to } : d));
  }

  function onGripUp() {
    if (!drag) return;
    if (drag.from !== drag.to) onChange({ slotDefs: rowOrder.map(src => slotDefs[src]) });
    setDrag(null);
  }

  function moveSlot(from: number, dir: -1 | 1) {
    onChange({ slotDefs: moveItem(slotDefs, from, from + dir) });
  }

  function addFromNaturalLanguage() {
    if (!nlPreview?.slots.length) return;
    commitSlots(mergeSlotDefs(slotDefs, withBulkGrades(nlPreview.slots)));
    setNlText('');
  }

  function addFromCalendar() {
    if (!pendingCalendar.length) return;
    commitSlots(mergeSlotDefs(slotDefs, withBulkGrades(pendingCalendar)));
  }

  /** Positional, not per-row — see canRemoveSlot() in signupSlots.ts. */
  const removable = (index: number) => canRemoveSlot(index, bookedIndices ?? []);

  function removeSlot(index: number) {
    if (!removable(index)) return;
    onChange({ slotDefs: slotDefs.filter((_, i) => i !== index) });
  }

  function setSlotGrades(index: number, grades: string[]) {
    onChange({
      slotDefs: slotDefs.map((d, i) => {
        if (i !== index) return d;
        if (!grades.length) {
          const { grades: _g, ...rest } = d;
          void _g;
          return rest;
        }
        return { ...d, grades };
      }),
    });
  }

  function setManualLines(raw: string) {
    const nonEmpty = raw.split('\n').map(s => s.trim()).filter(Boolean);
    onChange({
      slotManualDraft: raw,
      slotDefs: [],
      optionGrades: trimOptionGrades(optionGrades, nonEmpty.length),
    });
  }

  function setManualLineGrades(index: number, grades: string[]) {
    const manualLines = manualDraft.split('\n').map(s => s.trim()).filter(Boolean);
    const next = manualLines.map((_, i) => (i === index ? grades : optionGrades?.[i] ?? null));
    onChange({
      optionGrades: compactOptionGrades(next, manualLines.length),
      slotDefs: [],
    });
  }

  function toggleDate(date: string, shiftKey: boolean) {
    setPickedDates(prev => {
      const next = new Set(prev);
      if (shiftKey && rangeAnchor && cells.includes(rangeAnchor)) {
        const datesInMonth = cells.filter((d): d is string => d !== null);
        const a = datesInMonth.indexOf(rangeAnchor);
        const b = datesInMonth.indexOf(date);
        if (a >= 0 && b >= 0) {
          const lo = Math.min(a, b);
          const hi = Math.max(a, b);
          for (let i = lo; i <= hi; i++) next.add(datesInMonth[i]);
          return next;
        }
      }
      if (next.has(date)) next.delete(date);
      else next.add(date);
      return next;
    });
    setRangeAnchor(date);
  }

  return (
    <div className="dir-signup-slot-builder">
      <div className="dir-signup-help">
        Describe many slots at once, or select several days on the calendar and add the same window to all of them.
        Shift-click a second day to select a range. New slots sort themselves into time order — drag a slot by its grip to override.
        Once students start booking, the order is locked so their time stays theirs.
        Example: open times for all violinists; mark two slots as 12th only.
      </div>

      {/* ── Natural language bulk ── */}
      <div className="dir-signup-slot-nl">
        <div className="dir-signup-slot-nl-label"><Sparkles size={14} /> Describe slots</div>
        <GrowTextarea
          className="dir-input dir-signup-slot-nl-input"
          spellCheck={false}
          rows={3}
          value={nlText}
          placeholder={NL_EXAMPLE}
          onChange={e => setNlText(e.target.value)}
        />
        <div className="dir-signup-help">
          One line can become many slots — e.g. &quot;March 3-5, 3-5pm every 15 minutes&quot; or separate lines for different days.
          Parsed on your device (no AI call).
        </div>
        {nlPreview && nlText.trim() && (
          <div className="dir-signup-slot-nl-preview">
            {nlPreview.slots.length > 0 ? (
              <>
                <div className="dir-signup-slot-nl-count">{nlPreview.slots.length} slot{nlPreview.slots.length === 1 ? '' : 's'} ready</div>
                <ul className="dir-signup-slot-nl-list">
                  {nlPreview.slots.slice(0, 6).map(s => (
                    <li key={`${s.date}-${s.startMin}`}>{formatSignupSlotLabel(s)}</li>
                  ))}
                  {nlPreview.slots.length > 6 && (
                    <li className="dir-signup-slot-nl-more">…and {nlPreview.slots.length - 6} more</li>
                  )}
                </ul>
              </>
            ) : (
              <div className="dir-signup-slot-nl-warn">Couldn&apos;t parse that yet — try a date, a time range, and optionally &quot;every 15 minutes&quot;.</div>
            )}
            {nlPreview.unparsed.map(line => (
              <div key={line} className="dir-signup-slot-nl-warn">Skipped: {line}</div>
            ))}
            <button type="button" className="dir-btn dir-btn-ghost dir-signup-slot-add"
              disabled={!nlPreview.slots.length}
              onClick={addFromNaturalLanguage}>
              <Plus size={15} /> Add {nlPreview.slots.length || ''} slot{nlPreview.slots.length === 1 ? '' : 's'}
            </button>
          </div>
        )}
      </div>

      {__ORG_PERSONNEL__ ? null : (
      <div className="dir-field dir-signup-audience-fm">
        <label className="dir-label">Limit new slots to</label>
        <FilterMenu
          prefix="dir"
          allLabel="Anyone (no grade limit)"
          options={GRADE_FILTER_OPTS}
          selected={bulkGrades}
          onChange={setBulkGrades}
          ariaLabel="Grade limit for newly added slots"
        />
        <div className="dir-signup-help">
          Applied when you add slots below. You can change any row afterward.
        </div>
      </div>
      )}

      {/* ── Multi-day calendar ── */}
      <div className="dir-signup-slot-builder-cal">
        <div className="dir-cal-nav">
          <button type="button" className="dir-date-nav-btn" aria-label="Previous month"
            onClick={() => setCursor(c => new Date(c.getFullYear(), c.getMonth() - 1, 1))}>
            <ChevronLeft size={18} />
          </button>
          <span className="dir-cal-month">{fmtMonthYear(cursor)}</span>
          <button type="button" className="dir-date-nav-btn" aria-label="Next month"
            onClick={() => setCursor(c => new Date(c.getFullYear(), c.getMonth() + 1, 1))}>
            <ChevronRight size={18} />
          </button>
        </div>
        <div className="dir-signup-slot-cal-meta">
          {pickedList.length} day{pickedList.length === 1 ? '' : 's'} selected
          {pickedList.length > 0 && (
            <button type="button" className="dir-signup-slot-clear-days" onClick={() => setPickedDates(new Set())}>
              Clear
            </button>
          )}
        </div>
        {/* Warn, never block. Offering a time on a day off is usually a slip —
            a bookable slot on Labor Day is how an appointment ends up on a
            calendar nobody is at school for — but a director may genuinely
            hold auditions on a teacher planning day, and this screen does not
            get to overrule them. Same posture as a lesson conflict: say it
            plainly, let them decide. */}
        {!__ORG_PERSONNEL__ && pickedClosures.length > 0 && (
          <div className="dir-signup-slot-nl-warn">
            {pickedClosures.length === 1
              ? `${fmtClosure(pickedClosures[0])} is an MDCPS no-school day.`
              : `${pickedClosures.length} of the days you picked are MDCPS no-school days (${pickedClosures.map(fmtClosure).join(', ')}).`}
            {' '}Students are not in the building. Offer times there only if you mean to.
          </div>
        )}
        <div className="dir-cal-weekdays">
          {weekdayInitials().map((d, i) => <div key={i} className="dir-cal-weekday">{d}</div>)}
        </div>
        <div className="dir-cal-grid">
          {cells.map((d, i) => d === null ? (
            <div key={i} className="dir-cal-cell empty" />
          ) : (
            <button
              key={i}
              type="button"
              className={`dir-cal-cell ${pickedDates.has(d) ? 'selected' : ''} ${d === today ? 'today' : ''} ${isOpenDay(d) ? '' : 'no-school'}`}
              onClick={e => toggleDate(d, e.shiftKey)}
              // Named on the button itself, not just coloured: the whole point
              // is that a closure is invisible on a bare grid of numbers, and
              // colour alone reaches neither a screen reader nor a phone in
              // sunlight.
              title={__ORG_PERSONNEL__ || isOpenDay(d) ? undefined : 'MDCPS no-school day'}
              aria-label={__ORG_PERSONNEL__ || isOpenDay(d) ? undefined : `${fmtClosure(d)} — MDCPS no-school day`}
            >
              <span className="dir-cal-day">{parseDate(d).getDate()}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="dir-signup-slot-builder-times">
        <TimePick label="Starts" min={start} onChange={setStart} />
        <TimePick label="Ends" min={end} onChange={setEnd} />
        <div className="dir-signup-slot-builder-dur">
          <span className="dir-signup-slot-builder-dur-label">Block</span>
          <span className={`dir-signup-slot-builder-dur-val ${blockValid ? '' : 'invalid'}`}>{duration}</span>
        </div>
      </div>

      <div className="dir-signup-slot-split">
        <label className="dir-signup-slot-split-label" htmlFor="slot-split">Split each day into</label>
        <Pick id="slot-split" className="dir-select dir-signup-slot-split-select"
          value={splitMin} onChange={e => setSplitMin(Number(e.target.value))}>
          {SPLIT_OPTIONS.map(n => (
            <option key={n} value={n}>{n === 0 ? 'One slot per day (whole block)' : `${n}-minute slots`}</option>
          ))}
        </Pick>
      </div>

      <button type="button" className="dir-btn dir-btn-ghost dir-signup-slot-add"
        disabled={!pendingCalendar.length}
        onClick={addFromCalendar}>
        <Plus size={15} />
        Add {pendingCalendar.length || ''} slot{pendingCalendar.length === 1 ? '' : 's'}
        {pickedList.length > 1 ? ` across ${pickedList.length} days` : ''}
      </button>

      {slotDefs.length > 0 && (
        <>
          {/* The slots already saved that fall on a closure. The calendar
              warning above only catches the NEXT mistake; this catches the one
              a form is carrying right now, which is the one students book. */}
          {!__ORG_PERSONNEL__ && savedClosures.length > 0 && (
            <div className="dir-signup-slot-nl-warn">
              This form already offers times on {savedClosures.length === 1 ? 'an' : ''} MDCPS
              no-school {savedClosures.length === 1 ? 'day' : 'days'}:{' '}
              {savedClosures.map(fmtClosure).join(', ')}. Remove those slots unless you mean to
              meet on {savedClosures.length === 1 ? 'it' : 'them'} — a time booked there puts an
              appointment on a day nobody is at school.
            </div>
          )}
          <div className="dir-signup-slot-list-head">
            <span>{slotDefs.length} slot{slotDefs.length === 1 ? '' : 's'}</span>
            {locked ? (
              <span className="dir-signup-slot-locked">
                Students have booked — order is fixed, and booked times can&rsquo;t be removed
              </span>
            ) : slotDefs.length > 1 && (
              <button type="button" className="dir-signup-slot-sort"
                onClick={() => onChange({ slotDefs: sortSlotDefs(slotDefs) })}>
                <ArrowDownWideNarrow size={13} /> Sort by time
              </button>
            )}
          </div>
          <div className="dir-signup-slot-builder-list" ref={listRef}>
            {rowOrder.map((src, i) => {
              const def = slotDefs[src];
              return (
                <div
                  key={`${def.date}-${def.startMin}-${src}`}
                  data-slot-row
                  className={`dir-signup-slot-builder-row dir-signup-slot-builder-row-grades${drag && drag.to === i ? ' dragging' : ''}`}
                >
                  {!locked && slotDefs.length > 1 && (
                    <button
                      type="button"
                      className="dir-piece-grip"
                      aria-label={`Reorder ${formatSignupSlotLabel(def)} — drag, or use arrow keys`}
                      onPointerDown={e => onGripDown(e, i)}
                      onPointerMove={onGripMove}
                      onPointerUp={onGripUp}
                      onPointerCancel={() => setDrag(null)}
                      onKeyDown={e => {
                        if (e.key === 'ArrowUp') { e.preventDefault(); moveSlot(src, -1); }
                        if (e.key === 'ArrowDown') { e.preventDefault(); moveSlot(src, 1); }
                      }}
                    >
                      <GripVertical size={16} />
                    </button>
                  )}
                  <span>{formatSignupSlotLabel(def)}</span>
                  {!__ORG_PERSONNEL__ && (
<div className="dir-signup-audience-fm dir-signup-slot-grade-pick">
                    <FilterMenu
                      prefix="dir"
                      allLabel="Anyone"
                      options={GRADE_FILTER_OPTS}
                      selected={def.grades ?? []}
                      onChange={g => setSlotGrades(src, g)}
                      ariaLabel="Who can pick this time"
                    />
                  </div>
)}
                  <button
                    type="button"
                    className="dir-tool-btn dir-btn-danger"
                    aria-label={removable(src) ? 'Remove slot' : 'Booked — free it on the form first'}
                    disabled={!removable(src)}
                    title={removable(src)
                      ? undefined
                      : bookedIndices?.has(src)
                        ? 'Someone booked this time. Free it on the form first.'
                        : 'A later time is booked, and removing this one would move it. Free that booking first.'}
                    onClick={() => removeSlot(src)}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* Manual lines REPLACE slotDefs outright, which would leave every
          existing booking pointing at a slot that no longer exists. Not
          offered once anyone has booked. */}
      {!locked && (
      <button type="button" className="dir-signup-slot-manual-toggle"
        onClick={() => setManualOpen(o => !o)}>
        {manualOpen ? 'Hide manual entry' : 'Type finished labels manually instead'}
      </button>
      )}
      {!locked && manualOpen && (
        <>
          <GrowTextarea
            className="dir-input dir-signup-slot-manual"
            spellCheck={false}
            rows={5}
            value={manualDraft}
            placeholder={'One slot per line, e.g.\nMon, Mar 3 · 3:00 PM – 3:30 PM (30 min)'}
            onChange={e => setManualLines(e.target.value)}
          />
          <div className="dir-signup-help">
            Manual lines replace calendar slots when you save. Press Enter for a new line.
            Set a grade limit on each line below if needed.
          </div>
          <div className="dir-signup-help dir-signup-slot-manual-warn">
            <strong>These won&rsquo;t reach anyone&rsquo;s calendar.</strong> A typed line is just
            text — the Hub can&rsquo;t tell what day or time it means, so booked slots won&rsquo;t
            appear on the owner&rsquo;s calendar or in a subscribed one. Build them on the
            calendar above if you want that.
          </div>
          {manualDraft.split('\n').map(s => s.trim()).filter(Boolean).length > 0 && (
            <div className="dir-signup-slot-builder-list">
              {manualDraft.split('\n').map(s => s.trim()).filter(Boolean).map((line, i) => (
                <div key={`${line}-${i}`} className="dir-signup-slot-builder-row dir-signup-slot-builder-row-grades">
                  <span>{line}</span>
                  {!__ORG_PERSONNEL__ && (
<div className="dir-signup-audience-fm dir-signup-slot-grade-pick">
                    <FilterMenu
                      prefix="dir"
                      allLabel="Anyone"
                      options={GRADE_FILTER_OPTS}
                      selected={optionGrades?.[i] ?? []}
                      onChange={g => setManualLineGrades(i, g)}
                      ariaLabel="Who can pick this time"
                    />
                  </div>
)}
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function TimePick({ label, min, onChange }: { label: string; min: number; onChange: (m: number) => void }) {
  const { hour12, minute, ampm } = minutesToParts(min);
  const setParts = (h: number, m: number, ap: Ampm) => onChange(partsToMinutes(h, snapMinute(m), ap));

  return (
    <div className="dir-signup-slot-timepick">
      <div className="dir-signup-slot-timepick-label">{label}</div>
      <div className="dir-signup-slot-wheels">
        <Wheel label="Hour" value={hour12} items={[...SLOT_HOURS_12]}
          format={v => String(v)} onChange={h => setParts(h, minute, ampm)} />
        <Wheel label="Min" value={snapMinute(minute)} items={[...SLOT_MINUTE_STEPS]}
          format={v => String(v).padStart(2, '0')} onChange={m => setParts(hour12, m, ampm)} />
        <Wheel label="" value={ampm} items={[...SLOT_AMPM]}
          format={v => v} onChange={ap => setParts(hour12, minute, ap)} />
      </div>
      <div className="dir-signup-slot-timepick-preview">{formatClockMin(min)}</div>
    </div>
  );
}

function Wheel<T extends string | number>({ label, value, items, format, onChange }: {
  label: string;
  value: T;
  items: T[];
  format: (v: T) => string;
  onChange: (v: T) => void;
}) {
  const listRef = useRef<HTMLDivElement>(null);
  const idx = Math.max(0, items.indexOf(value));

  function scrollTo(i: number) {
    const el = listRef.current?.children[i] as HTMLElement | undefined;
    el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }

  function step(delta: number) {
    const next = items[Math.max(0, Math.min(items.length - 1, idx + delta))];
    onChange(next);
    scrollTo(items.indexOf(next));
  }

  return (
    <div className="dir-slot-wheel-col">
      {label && <div className="dir-slot-wheel-label">{label}</div>}
      <button type="button" className="dir-slot-wheel-btn" aria-label={`Previous ${label}`}
        onClick={() => step(-1)}>▲</button>
      <div className="dir-slot-wheel" ref={listRef}>
        {items.map(item => (
          <button
            key={String(item)}
            type="button"
            className={`dir-slot-wheel-item ${item === value ? 'selected' : ''}`}
            onClick={() => { onChange(item); scrollTo(items.indexOf(item)); }}
          >
            {format(item)}
          </button>
        ))}
      </div>
      <button type="button" className="dir-slot-wheel-btn" aria-label={`Next ${label}`}
        onClick={() => step(1)}>▼</button>
    </div>
  );
}
