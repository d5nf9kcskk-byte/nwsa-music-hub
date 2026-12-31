import './personnelLists.css';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Copy, FileText, Printer, Share2, Sheet } from 'lucide-react';
import { asFile, downloadPart, isTouch, sharePart } from '../member/partHandOver';
import { printViaPopup } from '../../shared/printPopup';
import { leaveOverlays, registerOverlayClose } from '../../shared/overlayBack';
import { ORG } from '../../org';
import { formatDate, todayStr } from '../utils';
import { paymentYears } from './personnelCsv';
import { ORDER_LABEL, PRIVATE_LINE, buildList, cellText, listCopy, listCsv, listFileName, listPrint, listWords, listsFor, isMoney, pageCols, type ListData, type Money, type Order } from './personnelLists';

/**
 * Lists and export (#personnel-lists), in the place of the player cards: pick
 * a list, pick an order, see it, send it. What a list holds is one entry in
 * personnelLists.ts; this page draws whichever is picked, and hands it on.
 * Nothing leaves the device but by the person's own press.
 */
type Props = Omit<ListData, 'today' | 'year' | 'dayOfPhone'> & { onClose: () => void };

/** The page dissolve hides the page for a moment, and a hidden thing takes no focus: ask until it does, and stop if the
 *  person has moved on by themselves. */
function focusSoon(find: () => HTMLElement | null) {
  let tries = 0;
  const id = setInterval(() => {
    const el = find();
    const now = document.activeElement;
    if (now && now !== document.body && now !== el) { clearInterval(id); return; }
    el?.focus();
    if ((el && document.activeElement === el) || ++tries > 40) clearInterval(id);
  }, 100);
  return () => clearInterval(id);
}

/** Back to the button that opened it, or to Tools, which holds it on a phone. */
const opener = () => {
  const el = document.querySelector<HTMLElement>('[data-opens="lists"]');
  return el?.getClientRects().length ? el : document.querySelector<HTMLElement>('.pm-tools-toggle');
};

/** Can this phone hand such a file on? A computer downloads it. */
const canHand = (type: string, name: string) => !isTouch() || !!navigator.canShare?.({ files: [new File(['%'], name, { type })] });

export function PersonnelReports({ onClose, ...given }: Props) {
  const today = todayStr();
  const years = useMemo(() => paymentYears(given.payments), [given.payments]);
  const lastYear = String(Number(today.slice(0, 4)) - 1);
  const [pickedYear, setYear] = useState('');
  const year = years.includes(pickedYear) ? pickedYear : years.includes(lastYear) ? lastYear : years[0] ?? lastYear;
  const data: ListData = { ...given, today, year, dayOfPhone: ORG.dayOfPhone };
  const lists = listsFor(data);
  const [id, setId] = useState('');
  const [wanted, setWanted] = useState<Order | ''>('');
  const def = lists.find(l => l.id === id) ?? lists[0];
  const order = def.orders.find(o => o === wanted) ?? def.orders[0];
  const list = buildList(def, data, order);
  const cols = pageCols(list);

  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.closest('.dir-content')?.scrollTo(0, 0);
    const stop = focusSoon(() => heading.current);
    return () => { stop(); focusSoon(opener); };
  }, []);
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; });
  useEffect(() => {
    const here = window.location.pathname;
    const drop = registerOverlayClose(() => close.current());
    // Left by the menu, not closed: the new page is already on top, and taking Back's entry away would pop that page.
    return () => { if (window.location.pathname === here) drop(); else leaveOverlays(); };
  }, []);

  // What the last press did. It goes when another list or order is picked.
  const [said, setSaid] = useState('');
  /** A file the phone said came too late for its tap: kept, so the next tap hands it on at once. */
  const kept = useRef<{ key: string; file: File } | null>(null);
  const picks = useRef(0);
  const pick = (then: () => void) => { picks.current++; setSaid(''); kept.current = null; then(); };
  // The PDF maker is not on the page until it is wanted; a phone fetches it now, so the first tap is quick enough to share.
  useEffect(() => { if (isTouch()) void import('./listPdf').catch(() => {}); }, []);

  async function hand(kind: 'pdf' | 'csv') {
    const name = listFileName(list, data, kind);
    // The words are the key: a payment that lands between two taps makes a new file.
    const key = `${kind}|${order}|${listCsv(list)}`;
    const asked = picks.current;
    try {
      let file = kept.current?.key === key ? kept.current.file : null;
      if (!file) {
        file = kind === 'csv' ? new File(['\uFEFF' + listCsv(list)], name, { type: 'text/csv' }) // the mark tells Excel it is UTF-8
          : asFile(await (await import('./listPdf')).listPdf(list, ORG.orgFullName, formatDate(today, { month: 'long', day: 'numeric', year: 'numeric' })), name);
      }
      if (!isTouch()) { downloadPart(file); setSaid(`Saved ${name} to your downloads.`); return; }
      const did = await sharePart(file);
      if (asked !== picks.current) return; // another list is on the page now
      kept.current = did === 'again' ? { key, file } : null;
      setSaid(did === 'again' ? `The ${kind.toUpperCase()} is ready. Tap ${kind.toUpperCase()} once more.` : did ? '' : 'This phone would not take the file. Use Share or Copy.');
    } catch { setSaid(`The ${kind.toUpperCase()} could not be made. Check the connection and try again.`); }
  }
  async function share() {
    setSaid('');
    try { await navigator.share({ text: listWords(list) }); }
    catch (e) { if ((e as { name?: string } | null)?.name !== 'AbortError') setSaid('This device would not share it. Use Copy.'); }
  }
  async function copy() {
    const { text, html } = listCopy(list);
    try {
      if (typeof ClipboardItem === 'undefined') await navigator.clipboard.writeText(text);
      else await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([text], { type: 'text/plain' }) })]);
      setSaid('Copied. Paste it into an email or a spreadsheet.');
    } catch { setSaid('This browser would not copy it. Use CSV or PDF.'); }
  }

  const groups = [...new Set(lists.map(l => l.group))];
  const empty = !list.rows.length;
  return (
    <section className="pl" aria-labelledby="pl-title">
      <button className="dir-tool-btn pl-back" onClick={onClose}><ArrowLeft size={16} aria-hidden /> Personnel</button>
      <div className="pl-card">
        <h2 id="pl-title" ref={heading} tabIndex={-1}>Lists and export</h2>
        <div className="pl-picks">
          <label>
            <span>List</span>
            <select className="dir-select" value={def.id} onChange={e => pick(() => setId(e.target.value))}>
              {groups.map(g => <optgroup key={g} label={g}>{lists.filter(l => l.group === g).map(l => <option key={l.id} value={l.id}>{l.name}</option>)}</optgroup>)}
            </select>
          </label>
          <label>
            <span>Order</span>
            <select className="dir-select" value={order} onChange={e => pick(() => setWanted(e.target.value as Order))}>
              {def.orders.map(o => <option key={o} value={o}>{ORDER_LABEL[o]}</option>)}
            </select>
          </label>
          {def.id === '1099' && years.length > 0 && (
            <label>
              <span>Year</span>
              <select className="dir-select" value={year} onChange={e => pick(() => setYear(e.target.value))}>
                {years.map(y => <option key={y} value={y}>{y}</option>)}
              </select>
            </label>
          )}
        </div>
        <div className="pl-about">
          <p><b>{list.who}</b></p>
          {list.notes.map(n => <p key={n}>{n}</p>)}
          {list.private && <p><b>{PRIVATE_LINE}</b></p>}
        </div>
        <div className="pl-ways" role="group" aria-label="Send this list">
          {!def.noShare && typeof navigator.share === 'function' && <button className="dir-tool-btn pl-main" disabled={empty} onClick={() => void share()}><Share2 size={16} aria-hidden /> Share</button>}
          {canHand('application/pdf', 'list.pdf') && <button className="dir-tool-btn" disabled={empty} onClick={() => void hand('pdf')}><FileText size={16} aria-hidden /> PDF</button>}
          {canHand('text/csv', 'list.csv') && <button className="dir-tool-btn" disabled={empty} onClick={() => void hand('csv')}><Sheet size={16} aria-hidden /> CSV</button>}
          <button className="dir-tool-btn" disabled={empty} onClick={() => void copy()}><Copy size={16} aria-hidden /> Copy</button>
          <button className="dir-tool-btn" disabled={empty} onClick={() => printViaPopup(`${ORG.brandName} ${list.title}`, listPrint(list, ORG.orgFullName))}><Printer size={16} aria-hidden /> Print</button>
        </div>
        <p className="pl-said" role="status">{said}</p>
        {empty ? <p className="pl-none">{list.none}</p> : (
          <div className="pl-scroll" tabIndex={0} role="region" aria-label={list.title}>
            <table className="pl-table">
              <thead><tr>{cols.map(({ col, i }) => <th key={i} scope="col" className={`${col.right ? 'pl-r' : ''}${col.under ? ' pl-wide' : ''}`}>{col.h}</th>)}</tr></thead>
              <tbody>
                {list.rows.map((r, n) => {
                  const head = r.group && r.group !== list.rows[n - 1]?.group ? r.group : '';
                  // On a phone these stand under the name, so the money is never cut off.
                  const under = cols.filter(({ col, i }) => col.under && r.cells[i] && !(isMoney(r.cells[i]) && !(r.cells[i] as Money).cents)).map(({ col, i }) => `${col.say ? `${col.say} ` : ''}${cellText(r.cells[i], col)}`);
                  return [
                    head && <tr key={`g${n}`} className="pl-group"><th colSpan={cols.length} scope="rowgroup">{head}</th></tr>,
                    <tr key={n}>
                      {cols.map(({ col, i }, j) => j === 0
                        ? <th key={i} scope="row">{cellText(r.cells[i])}{under.length > 0 && <span className="pl-under">{under.map((u, m) => <span key={m}>{u}</span>)}</span>}</th>
                        : <td key={i} className={`${col.right ? 'pl-r' : ''}${col.under ? ' pl-wide' : ''}`}>{cellText(r.cells[i], col)}</td>)}
                    </tr>,
                  ];
                })}
              </tbody>
              {list.totals.length > 0 && (
                <tfoot>
                  {list.totals.map(t => (
                    <tr key={t.label}>
                      <th scope="row">{t.label}</th>
                      {cols.slice(1).map(({ col, i }) => <td key={i} className={`${col.right ? 'pl-r' : ''}${col.under ? ' pl-wide' : ''}`}>{cellText(t.cells[i], col)}</td>)}
                    </tr>
                  ))}
                </tfoot>
              )}
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
