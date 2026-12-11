import { useRef } from 'react';
import { Download, Printer } from 'lucide-react';
import { downloadCsv } from '../attendance/attendanceCsv';
import { printViaPopup } from '../../shared/printPopup';
import { useModalA11y } from '../../shared/useModalA11y';
import { backdropClose } from '../../shared/backdropClose';
import { ORG } from '../../org';
import { formatDate, todayStr } from '../utils';
import { displayName } from '../../shared/personName';
import type { CalendarEvent, Contract, Payment, Personnel, PersonnelContact } from '../types';
import { byScoreSectionSeat, sectionIsInstrument, seatLabel } from './personnelOrder';
import { payrollCsv, rosterCsv } from './personnelCsv';

/**
 * What a personnel manager takes away (#personnel): the payroll sheet and the
 * roster as CSV, and two printable pages, the sign-in sheet and the seating
 * list. Printing is the contract sheet's path: an off-screen host (position,
 * not display:none, on purpose) and printViaPopup, no PDF dependency.
 */

/** A roster row as the concert seats it: `principal` is this concert's mark. */
type Row = Personnel & { principal?: true };
type Concert = Pick<CalendarEvent, 'title' | 'date'>;

interface Props {
  /** The people to print and list: the picked concert's players, or everyone active on the roster. */
  people: Row[];
  contacts: Record<string, PersonnelContact>;
  /** The picked concert's contracts, or every contract. */
  contracts: Contract[];
  payments: Payment[];
  /** Names the payroll's Concert column. */
  events: Pick<CalendarEvent, 'id' | 'title'>[];
  /** The picked concert; null on the whole roster. */
  concert: Concert | null;
  onClose: () => void;
}

const concertLine = (c: Concert) => `${c.title || 'Concert'}, ${formatDate(c.date, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}`;

/** Players grouped by section, in score order with seats inside. */
function bySection<P extends Personnel>(people: P[]) {
  const groups: { section: string; people: P[] }[] = [];
  for (const p of [...people].sort(byScoreSectionSeat)) {
    const section = p.section?.trim() || p.instrument?.trim() || 'Staff';
    const last = groups[groups.length - 1];
    if (last?.section === section) last.people.push(p);
    else groups.push({ section, people: [p] });
  }
  return groups;
}

/** One table, so its head (the concert, the line to fill in, the column
 *  headings) prints again at the top of every page. */
export function SignInSheet({ people, concert = null }: { people: Personnel[]; concert?: Concert | null }) {
  return (
    <section className="signup-sheet pers-print">
      <header className="signup-sheet-head">
        <div className="signup-sheet-org">{ORG.orgFullName}</div>
        <h1>Sign-in sheet{concert ? `: ${concertLine(concert)}` : ''}</h1>
      </header>
      <table className="pers-print-table">
        <thead>
          <tr><th colSpan={3} className="pers-print-line">{concert ? `${concertLine(concert)}. ` : ''}Rehearsal or concert: ______________________ &nbsp; Date: ______________</th></tr>
          <tr><th className="pers-print-name">Name</th><th className="pers-print-seat">Chair</th><th>Signature</th></tr>
        </thead>
        {bySection(people).map(g => (
          <tbody key={g.section}>
            <tr><th colSpan={3} className="pers-print-caption">{g.section}</th></tr>
            {g.people.map(p => (
              <tr key={p.id}>
                <td className="pers-print-name">{displayName(p.name)}{p.status === 'SubList' ? ' (sub)' : ''}</td>
                <td className="pers-print-seat">{seatLabel(p)}</td>
                <td className="pers-print-sign" />
              </tr>
            ))}
          </tbody>
        ))}
      </table>
    </section>
  );
}

/** Principal: this concert's mark where the section has one, else the roster's section leader. */
function principals(people: Row[]): (p: Row) => boolean {
  const key = (s?: string) => (s ?? '').trim().toLowerCase();
  const marked = new Set(people.filter(p => p.principal).map(p => key(p.section)));
  return p => Boolean(p.principal || (p.sectionLeader && !marked.has(key(p.section))));
}

export function SeatingList({ people, concert = null }: { people: Row[]; concert?: Concert | null }) {
  const isPrincipal = principals(people);
  return (
    <section className="signup-sheet pers-print">
      <header className="signup-sheet-head">
        <div className="signup-sheet-org">{ORG.orgFullName}</div>
        <h1>Seating{concert ? `: ${concertLine(concert)}` : ''}</h1>
      </header>
      {bySection(people).map(g => (
        <div key={g.section} className="pers-print-section">
          <h2>{g.section}</h2>
          <ol>
            {g.people.map(p => (
              <li key={p.id}>
                {seatLabel(p) && <span className="pers-print-seat">{seatLabel(p)}</span>}
                {displayName(p.name)}
                {isPrincipal(p) ? ' (principal)' : ''}
                {p.doubles?.length ? ` (also ${p.doubles.join(', ')})` : ''}
                {p.instrument && !sectionIsInstrument(p) && p.section ? ` · ${p.instrument}` : ''}
              </li>
            ))}
          </ol>
        </div>
      ))}
    </section>
  );
}

export function PersonnelReports({ people, contacts, contracts, payments, events, concert, onClose }: Props) {
  const panelRef = useModalA11y<HTMLDivElement>(onClose, true, { closeOnBack: true });
  const signInRef = useRef<HTMLDivElement>(null);
  const seatingRef = useRef<HTMLDivElement>(null);
  // Players only: anyone with a section or an instrument. Conductor and staff are not on a stand.
  const players = people.filter(p => p.section || p.instrument);

  return (
    <div className="dir-drawer-overlay" {...backdropClose(onClose)}>
      <div className="dir-drawer" ref={panelRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Reports">
        <div className="dir-drawer-handle" />
        <div className="dir-drawer-header">
          <span className="dir-drawer-title">Reports</span>
          <button className="dir-drawer-close" onClick={onClose}>×</button>
        </div>
        <div className="dir-drawer-body">
          <div className="dir-detail-section">
            <div className="dir-detail-section-title">Spreadsheets</div>
            <p className="dir-field-hint">
              Open in Excel or Sheets. The payroll sheet has what each contract is worth, what has been paid, and how to pay the rest. Admins and Personnel only, so keep the file private.
              {concert ? ` For ${concertLine(concert)} only: its players and the contracts that call them. Pick “Whole roster” on the screen for everyone.` : ' Everyone on the roster, and every contract.'}
            </p>
            <div className="dir-contract-actions">
              <button className="dir-tool-btn" onClick={() => downloadCsv(`payroll-${todayStr()}.csv`, payrollCsv(contracts, payments, contacts, events))}>
                <Download size={14} /> Payroll CSV
              </button>
              <button className="dir-tool-btn" onClick={() => downloadCsv(`roster-${todayStr()}.csv`, rosterCsv(people, contacts))}>
                <Download size={14} /> Roster CSV
              </button>
            </div>
          </div>
          <div className="dir-detail-section">
            <div className="dir-detail-section-title">Print or save as PDF</div>
            <p className="dir-field-hint">{players.length} {players.length === 1 ? 'player' : 'players'}{concert ? ` on ${concert.title || 'this concert'}` : ' on the roster'}, in score order.</p>
            <div className="dir-contract-actions">
              <button className="dir-tool-btn" onClick={() => signInRef.current && printViaPopup(`${ORG.brandName} sign-in sheet`, signInRef.current.outerHTML)}>
                <Printer size={14} /> Sign-in sheet
              </button>
              <button className="dir-tool-btn" onClick={() => seatingRef.current && printViaPopup(`${ORG.brandName} seating`, seatingRef.current.outerHTML)}>
                <Printer size={14} /> Seating list
              </button>
            </div>
          </div>
        </div>
        <div className="dir-signup-print-host" aria-hidden="true">
          <div ref={signInRef}><SignInSheet people={players} concert={concert} /></div>
          <div ref={seatingRef}><SeatingList people={players} concert={concert} /></div>
        </div>
      </div>
    </div>
  );
}
