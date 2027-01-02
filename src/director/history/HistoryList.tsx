import { sentence, fieldWord, whoWords, type HistoryChange } from '../../shared/history';
import { EmailText } from '../../shared/EmailText';
import { ORG } from '../../org';
import { PAY_METHOD_LABEL, type PayMethod } from '../types';
import { keepTimes } from '../utils';
import type { Shown } from './useHistory';

declare const __ORG_PERSONNEL__: boolean;
// Not a plain import: the school's stylesheet would carry it.
if (__ORG_PERSONNEL__) void import('./history.css');
const dayOf = (ms: number) => new Date(ms).toLocaleDateString('en-US', { timeZone: ORG.timezone, weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
const timeOf = (ms: number) => new Date(ms).toLocaleTimeString('en-US', { timeZone: ORG.timezone, hour: 'numeric', minute: '2-digit' });
/** How many changes a row shows before the rest fold. */
const SHOWN = 4;

/** A payment's method is kept as the card's own key ("zelle"). */
const word = (f: string, v: string) => (f === 'method' ? PAY_METHOD_LABEL[v as PayMethod] : undefined) ?? v;

function Change({ c: { now, was, ...c }, act }: { c: HistoryChange; act: Shown['act'] }) {
  now = word(c.f, now);
  was = word(c.f, was);
  return (
    <li>
      <b>{fieldWord(c.f)}</b>{' '}
      {c.hushed ? 'changed. What it says is not kept here.'
        : act === 'create' || act === 'did' ? <EmailText>{now}</EmailText>
          : act === 'delete' ? <>was <EmailText>{was}</EmailText></>
            : <><EmailText>{now || 'nothing'}</EmailText> <span>(was: <EmailText>{was || 'nothing'}</EmailText>)</span></>}
    </li>
  );
}

/** What a row's sentence does not already say. */
const rest = (r: Shown) => (r.col === 'serviceAttendance' ? r.changes?.filter(c => c.f !== 'status' && c.f !== 'personnelId' && c.f !== 'eventId') : r.changes) ?? [];

export function HistoryList({ rows, onOnly }: { rows: Shown[]; onOnly?: (r: Shown) => void }) {
  const days: [string, Shown[]][] = [];
  for (const r of rows) {
    const d = dayOf(r.at);
    if (days.at(-1)?.[0] === d) days.at(-1)![1].push(r); else days.push([d, [r]]);
  }
  return days.map(([d, list]) => (
    <section key={d} className="hist-day">
      <h3>{d}</h3>
      <ul>
        {list.map(r => {
          const cs = rest(r);
          return (
            <li key={r.id} className="hist-row">
              <p><time dateTime={new Date(r.at).toISOString()}>{timeOf(r.at)}</time> <strong><EmailText>{whoWords(r)}</EmailText></strong>{r.by === 'person' ? ' ' : ': '}<EmailText>{keepTimes(sentence(r))}</EmailText>.</p>
              {r.col === 'serviceAttendance' && r.act === 'create' && <p className="hist-was">was: no mark</p>}
              {r.claim && <p className="hist-was">The record itself names <EmailText>{r.claim}</EmailText>. That is not proven.</p>}
              {r.tappedAt && <p className="hist-was">Done {dayOf(r.tappedAt)}, {timeOf(r.tappedAt)}, with no signal. It reached the Hub at the time above.</p>}
              {cs.length > 0 && <ul className="hist-changes">{cs.slice(0, SHOWN).map(c => <Change key={c.f} c={c} act={r.act} />)}</ul>}
              {(cs.length > SHOWN || !!r.more) && (
                <details>
                  <summary>{cs.length - SHOWN + (r.more ?? 0)} more</summary>
                  <ul className="hist-changes">{cs.slice(SHOWN).map(c => <Change key={c.f} c={c} act={r.act} />)}</ul>
                  {r.more ? <p className="hist-was">And {r.more} more that are not kept.</p> : null}
                </details>
              )}
              {onOnly && r.act !== 'did' && r.doc !== 'passwordSetup' && <button type="button" className="hist-only" onClick={() => onOnly(r)}>Only this record</button>}
            </li>
          );
        })}
      </ul>
    </section>
  ));
}
