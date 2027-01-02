import '../signups/signups.css';
import { Pick } from '../../shared/Pick';
import { LineBox } from '../../shared/LineBox';
import { Fragment, useRef, useState, type ReactNode } from 'react';
import { NotesText } from '../../public/components/NotesText';
import { RichTextArea } from '../components/RichTextArea';
import { Pencil, Printer, Trash2, Send, ClipboardSignature, Ban, FileText, Wallet, CalendarDays } from 'lucide-react';
import type { CalendarEvent, Contract, ContractTemplate, Payment, PayMethod } from '../types';
import { PAY_METHODS, PAY_METHOD_LABEL } from '../types';
import { formatCents, basisSuffix, lineItemTotalCents, contractTotalCents, isFlatFee, markPaidQuestion, noPaymentNote, parseCentsInput, paidCents, paidOnOk, payableCents, payMethodChoices, removePaymentQuestion, startingPayMethod, takesPayment } from './contractMoney';
import { todayStr, formatDate, keepTimes } from '../utils';
import { contractQuestion, longDate, resolveContractTokens, signedAtText, termText } from './contractTerms';
import { contractCalls, contractReachNote, contractPill } from './concertRoster';
import { callLine } from '../member/playerPage';
import { displayName } from '../../shared/personName';
import { printViaPopup } from '../../shared/printPopup';
import { useModalA11y } from '../../shared/useModalA11y';
import { ORG } from '../../org';
import { backdropClose } from '../../shared/backdropClose';
// The typed signature's hand: one open-license script face, self-hosted, so a
// contract signs the same on every device (a system script font is on some and
// not others). Personnel builds only: this sheet is not in the school's bundle.
import '@fontsource/dancing-script/400.css';
import './personnel.css';

/**
 * One contract (#personnel): the rendered agreement, the lifecycle actions,
 * and print. The lifecycle here only OFFERS what firestore.rules would
 * accept (the useContracts doc): edit and delete exist for Draft/Sent only,
 * signing freezes the terms, countersign follows a signature, Void is
 * terminal, and the internal note is the one field alive in every state.
 *
 * The agreement text renders from the FROZEN `termsText` with {{tokens}}
 * resolved from the structured fields at display time (contractTerms.ts) —
 * the same fields the rules freeze at signing, so what a signed contract
 * shows can never drift from what was signed.
 *
 * Print reuses the sign-up module's path wholesale: a typed-name signature,
 * `printViaPopup` over an off-screen host, no PDF dependency. The host is
 * positioned off-screen rather than display:none ON PURPOSE — print engines
 * skip display:none, and printViaPopup serializes the node's markup (see
 * `.dir-signup-print-host` in signups.css, same comment).
 */

interface Props {
  contract: Contract;
  /** False for someone who only looks (#executive-view): the contract, its money and its print, with nothing that writes. */
  edits?: boolean;
  templates: ContractTemplate[];
  onEdit: () => void;
  onMarkSent: () => void;
  onSign: (signature: string) => Promise<void>;
  onCountersign: () => Promise<void>;
  onVoid: () => Promise<void>;
  onDeleteDraft: () => Promise<void>;
  onSaveNotes: (notes: string) => Promise<void>;
  /** Money paid against THIS contract, and the person's usual way of being paid. */
  payments: Payment[];
  defaultMethod?: PayMethod | '';
  onMarkPaid: (p: { amountCents: number; paidOn: string; method: PayMethod; reference: string }) => Promise<void>;
  onDeletePayment: (id: string) => Promise<void>;
  /** The calendar, once it has loaded: the calls this contract covers (#contract-calls). */
  events?: CalendarEvent[];
  /** Who changed what (#history), handed in so this sheet draws with no Firebase. */
  history?: ReactNode;
  onClose: () => void;
}

/** "Mark paid": one row of the ledger. Defaults to the balance still owed. */
export function PaymentsSection({ contract: c, payments, defaultMethod, edits = true, onMarkPaid, onDeletePayment }: Pick<Props, 'contract' | 'edits' | 'payments' | 'defaultMethod' | 'onMarkPaid' | 'onDeletePayment'>) {
  const total = contractTotalCents(c);
  const paid = paidCents(payments);
  const balance = total != null ? total - paid : null;
  const [amount, setAmount] = useState('');
  const [paidOn, setPaidOn] = useState(todayStr());
  const [method, setMethod] = useState<PayMethod>(startingPayMethod(PAY_METHODS, ORG.payMethods, defaultMethod));
  const [reference, setReference] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  /** The payment whose trash icon was tapped: it asks before it removes. */
  const [removing, setRemoving] = useState<string | null>(null);
  const typed = amount.trim() ? parseCentsInput(amount) : balance;
  const bad = !payableCents(typed) || !paidOnOk(paidOn);
  async function mark() {
    if (bad || !payableCents(typed)) return;
    setBusy(true);
    try {
      await onMarkPaid({ amountCents: typed, paidOn, method, reference: reference.trim() });
      setAmount(''); setReference('');
    } finally { setBusy(false); setConfirming(false); }
  }
  return (
    <div className="dir-detail-section">
      <div className="dir-detail-section-title"><Wallet size={13} /> Payments <span className="dir-detail-private">the office only</span></div>
      <p className="dir-field-hint">
        {total != null ? `Paid ${formatCents(paid)} of ${formatCents(total)}${balance != null && balance > 0 ? ` · ${formatCents(balance)} still owed` : balance != null && balance < 0 ? ' · overpaid' : ' · settled'}` : `Paid ${formatCents(paid)}`}
      </p>
      {payments.map(p => (
        <Fragment key={p.id}>
          <div className="dir-pay-row">
            <span>{formatCents(p.amountCents)} · {PAY_METHOD_LABEL[p.method]} · {formatDate(p.paidOn, { month: 'short', day: 'numeric' })}{p.reference ? ` · ${p.reference}` : ''}</span>
            {edits && removing !== p.id && <button className="dir-tool-btn" aria-label="Delete this payment" onClick={() => setRemoving(p.id)}><Trash2 size={13} /></button>}
          </div>
          {removing === p.id && (
            <div className="dir-signup-qedit-row">
              <span className="dir-field-hint">{removePaymentQuestion(p.amountCents, formatDate(p.paidOn, { month: 'long', day: 'numeric' }), displayName(c.personnelName))}</span>
              <button className="dir-btn dir-btn-primary" disabled={busy} onClick={async () => { setBusy(true); try { await onDeletePayment(p.id); } finally { setBusy(false); setRemoving(null); } }}>Remove it</button>
              <button className="dir-tool-btn" disabled={busy} onClick={() => setRemoving(null)}>Cancel</button>
            </div>
          )}
        </Fragment>
      ))}
      {noPaymentNote(c) && <p className="dir-field-hint">{noPaymentNote(c, edits)}</p>}
      {edits && takesPayment(c) && (
        <div className="dir-pay-form">
          <div className="dir-signup-qedit-row">
            <input className="dir-input" inputMode="decimal" aria-label="Amount paid" value={amount} onChange={e => setAmount(e.target.value)}
              placeholder={balance != null && balance > 0 ? `$ ${(balance / 100).toFixed(2)} (balance)` : '$ amount'} />
            <input className="dir-input" type="date" aria-label="Date paid" value={paidOn} onChange={e => setPaidOn(e.target.value)} />
          </div>
          <div className="dir-signup-qedit-row">
            <Pick className="dir-select" aria-label="Paid by" value={method} onChange={e => setMethod(e.target.value as PayMethod)}>
              {payMethodChoices(PAY_METHODS, ORG.payMethods, method).map(m => <option key={m} value={m}>{PAY_METHOD_LABEL[m]}</option>)}
            </Pick>
            <LineBox className="dir-input" aria-label="Check number or confirmation, optional (the player sees this)" maxLength={60} value={reference} onChange={e => setReference(e.target.value)} placeholder="Check # (optional)" />
          </div>
          <p className="dir-field-hint">The player sees the check number or confirmation with the payment.</p>
          {typed != null && !payableCents(typed) && <p className="dir-field-hint">A payment is more than $0. To take one back, remove it above.</p>}
          {!paidOnOk(paidOn) && <p className="dir-field-hint">{paidOn ? 'That date is not on the calendar. Pick the day it was paid.' : 'Pick the day it was paid.'}</p>}
          {confirming && typed != null ? (
            <div className="dir-signup-qedit-row">
              <span className="dir-field-hint">{markPaidQuestion(typed, displayName(c.personnelName), PAY_METHOD_LABEL[method], paidOn === todayStr() ? 'today' : `on ${formatDate(paidOn, { month: 'short', day: 'numeric' })}`)}</span>
              <button className="dir-btn dir-btn-primary" disabled={busy || bad} onClick={() => void mark()}>Record it</button>
              <button className="dir-tool-btn" disabled={busy} onClick={() => setConfirming(false)}>Cancel</button>
            </div>
          ) : (
            <button className="dir-btn dir-btn-primary" disabled={busy || bad} onClick={() => setConfirming(true)}>
              Mark paid{payableCents(typed) ? ` ${formatCents(typed)}` : ''}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** Base-plus-line-items breakdown — one source of arithmetic (contractMoney,
 *  integer cents) rendered identically on screen and on the printed page.
 *  The printed page is the signed agreement, so its words never change
 *  (pinned byte for byte in contractSheet.selfcheck.tsx).
 *
 *  `player`: the player's own contract card (MemberApp, from the
 *  `memberHome` projection: every field read here is in MEMBER_CONTRACT_KEYS
 *  and MEMBER_LINE_ITEM_KEYS). Same numbers, plainer words: colons, "Not
 *  set" for a count not set yet, and "Total" for an agreed flat sum
 *  (isFlatFee) where anything priced by the service, week or hour stays an
 *  "Estimated total". */
export function CompensationTable({ contract: c, player = false }: { contract: Contract; player?: boolean }) {
  const baseTotal = lineItemTotalCents({
    id: 'base', type: 'Base', amountCents: c.baseRateCents,
    basis: c.baseRateBasis, quantity: c.baseRateQuantity,
  });
  const total = contractTotalCents(c);
  const none = player ? 'Not set' : '—';
  return (
    <table className="contract-comp">
      <tbody>
        <tr>
          <td>{`Base${c.position ? `: ${c.position}` : ''}`}</td>
          <td>{formatCents(c.baseRateCents)}<wbr />{basisSuffix(c.baseRateBasis)}</td>
          <td>{c.baseRateQuantity != null ? `× ${c.baseRateQuantity}` : ''}</td>
          <td>{baseTotal != null ? formatCents(baseTotal) : none}</td>
        </tr>
        {(c.lineItems ?? []).map(li => {
          const t = lineItemTotalCents(li);
          return (
            <tr key={li.id}>
              <td>{li.type}{li.label ? `: ${li.label}` : ''}</td>
              <td>{formatCents(li.amountCents)}<wbr />{basisSuffix(li.basis)}</td>
              <td>{li.quantity != null ? `× ${li.quantity}` : ''}</td>
              <td>{t != null ? formatCents(t) : none}</td>
            </tr>
          );
        })}
      </tbody>
      <tfoot>
        <tr>
          <td colSpan={3}>{player && isFlatFee(c) ? 'Total' : 'Estimated total'}</td>
          <td>{total != null ? formatCents(total) : none}</td>
        </tr>
      </tfoot>
    </table>
  );
}

/** Beside the signature when the player accepted it themselves in the Hub
 *  (`acceptedBy`, #contract-accept). Their address is not shown. */
const ACCEPTED_IN_HUB = 'Accepted by the player in the Hub';
/** Beside a signature the office typed from a copy signed on paper or by email. */
const RECORDED_BY_OFFICE = 'Signature recorded by the office';
/** A signing time, written the one way, in the orchestra's time zone. */
const signedTime = (ms: number | undefined) => signedAtText(ms, ORG.timezone);

/** The printed agreement's own additions. Inline, because they travel with
 *  the sheet's markup into the print window (personnel.css holds the rest). */
const PRINT = {
  banner: { border: '2px solid #111', padding: '6px 10px', margin: '0 0 16px', fontWeight: 700, textAlign: 'center' as const },
  row: { display: 'flex', gap: 24 },
  blankLine: { minHeight: 56 },
  printedName: { marginTop: 8 },
  nameBlank: { display: 'inline-block', width: 220, maxWidth: '60%', borderBottom: '1px solid #111', verticalAlign: 'bottom' },
  footer: { marginTop: 24, fontSize: 10.5, color: '#444' },
};

/** One signature block: the line with its caption under it. An unsigned
 *  copy gets room to sign, a Date blank beside the line, and the printed
 *  name under it. */
function SignLine({ sig, caption, signed, printedName }: { sig: string; caption: string; signed: boolean; printedName: string }) {
  return (
    <div className="signup-sheet-sign">
      <div style={PRINT.row}>
        <div style={{ flex: 1 }}>
          <div className="signup-sheet-line" style={signed ? undefined : PRINT.blankLine}>
            <span className="signup-sheet-sig dir-contract-sig">{sig}</span>
          </div>
          <span className="signup-sheet-cap">{caption}</span>
        </div>
        {!signed && (
          <div style={{ flex: '0 0 150px' }}>
            <div className="signup-sheet-line" style={PRINT.blankLine} />
            <span className="signup-sheet-cap">Date</span>
          </div>
        )}
      </div>
      {!signed && <div style={PRINT.printedName}>Printed name: {printedName || <span style={PRINT.nameBlank}>{'\u00a0'}</span>}</div>}
    </div>
  );
}

/** The printable one-page agreement (the signup-sheet pattern). Exported
 *  so tooling can render it headlessly (react-dom/server) and check the
 *  arithmetic and token resolution on the printed page.
 *
 *  The player prints it too, from the projected contract `memberHome` sends
 *  (MEMBER_CONTRACT_KEYS): no `signature`, `acceptedBy` or `countersignedBy`
 *  there, only the two times. So a line counts as signed by its TIME, and the
 *  player's copy reads "Signed" with their contract's own name, which is what
 *  "I accept" stores as the signature (contractAccept.ts).
 *
 *  `calls`: the calls it covers print under the term (#contract-calls), one
 *  line each, never inside the agreement's own text, with `callsNote` (older
 *  calls not listed) after them. */
export function ContractPrintSheet({ contract: c, calls = [], callsNote = '' }: { contract: Contract; calls?: readonly CalendarEvent[]; callsNote?: string }) {
  const terms = c.termsText ? resolveContractTokens(c.termsText, c, ORG.orgFullName) : '';
  const signedHow = c.signature ? (c.acceptedBy ? ACCEPTED_IN_HUB : RECORDED_BY_OFFICE) : 'Signed';
  // First name first however it is stored: "I accept" stores the raw
  // personnelName ("Chen, Grace"). A typed "Grace Chen" prints as typed.
  const signerName = c.signature ? displayName(c.signature) : c.signedAt ? displayName(c.personnelName) : ' ';
  const signed = Boolean(c.signature || c.signedAt);
  const countersigned = Boolean(c.countersignedBy || c.countersignedAt);
  const mark = c.status === 'Void' ? ' (VOID)' : c.status === 'Draft' ? ' (DRAFT)' : '';
  return (
    <section className="contract-sheet">
      <header className="signup-sheet-head">
        <div className="signup-sheet-org">{ORG.orgFullName}</div>
        <h1>Agreement of Engagement{mark}</h1>
      </header>
      {c.status === 'Void' && <div style={PRINT.banner}>VOID. This contract was cancelled. Nothing more is owed on it.</div>}
      <dl className="signup-sheet-fields">
        <dt>{c.category === 'staff' ? 'Staff member' : 'Musician'}</dt><dd>{displayName(c.personnelName)}</dd>
        <dt>Position</dt>
        <dd>
          {c.position}
          {c.section ? `, ${c.section}` : ''}
          {c.seat != null ? `, seat ${c.seat}` : ''}
        </dd>
        {c.season && <><dt>Season</dt><dd>{c.season}</dd></>}
        {(c.startDate || c.endDate) && (
          <><dt>Term</dt><dd>{termText(c)}</dd></>
        )}
        {(calls.length > 0 || callsNote) && <><dt>Calls</dt><dd>{[...calls.map(callLine), callsNote].filter(Boolean).join('\n')}</dd></>}
      </dl>
      {terms && (
        <div className="contract-sheet-terms">
          <NotesText text={terms} />
        </div>
      )}
      <div className="contract-sheet-comp">
        <div className="contract-sheet-comp-title">Compensation</div>
        <CompensationTable contract={c} />
      </div>
      <SignLine sig={signerName} signed={signed} printedName={displayName(c.personnelName)}
        caption={signed ? `${signedHow} · ${signedTime(c.signedAt)}` : 'Signature'} />
      <SignLine sig={c.countersignedBy ?? ' '} signed={countersigned} printedName=""
        caption={countersigned ? `Countersigned for ${ORG.orgFullName} · ${signedTime(c.countersignedAt)}` : `Signature for ${ORG.orgFullName}`} />
      <div style={PRINT.footer}>Printed {longDate(todayStr())}</div>
    </section>
  );
}

export function ContractSheet({
  contract: c, templates, edits = true,
  onEdit, onMarkSent, onSign, onCountersign, onVoid, onDeleteDraft, onSaveNotes,
  payments, defaultMethod, onMarkPaid, onDeletePayment, events, history, onClose,
}: Props) {
  const panelRef = useModalA11y<HTMLDivElement>(onClose, true, { closeOnBack: true });
  const printRef = useRef<HTMLDivElement>(null);
  const [signature, setSignature] = useState('');
  const [notes, setNotes] = useState(c.notes ?? '');
  /** The step waiting on its question. Nothing in this list is written in one tap. */
  const [asking, setAsking] = useState<'sent' | 'countersign' | 'void' | 'delete' | null>(null);
  const [busy, setBusy] = useState(false);

  const editable = edits && (c.status === 'Draft' || c.status === 'Sent');
  const template = c.templateId ? templates.find(t => t.id === c.templateId) : undefined;
  const terms = c.termsText ? resolveContractTokens(c.termsText, c, ORG.orgFullName) : '';
  const name = displayName(c.personnelName);
  const question = asking && contractQuestion(asking, name, paidCents(payments), ORG.orgFullName);

  function printContract() {
    // White paper behind the sheet: the window copies the app's styles,
    // whose page is dark until the print dialog takes over.
    if (printRef.current) printViaPopup(`${ORG.brandName} contract, ${name}`, `<style>body{background:#fff;color:#111}</style>${printRef.current.outerHTML}`);
  }

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    try { await fn(); } finally { setBusy(false); }
  }

  async function answer() {
    if (asking === 'sent') onMarkSent();
    else if (asking === 'countersign') await run(onCountersign);
    else if (asking === 'void') await run(onVoid);
    else if (asking === 'delete') { await run(onDeleteDraft); onClose(); return; }
    setAsking(null);
  }

  return (
    <div className="dir-drawer-overlay" {...backdropClose(onClose)}>
      <div className="dir-drawer" ref={panelRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label={`Contract, ${name}`}>
        <div className="dir-drawer-handle" />
        <div className="dir-drawer-header">
          <div style={{ flex: 1, minWidth: 'min-content' }}>
            <div className="dir-drawer-title">{name}</div>
            <div style={{ fontSize: 12, color: 'var(--dir-text-muted)', marginTop: 2 }}>
              {[c.position, c.section, c.season].filter(Boolean).join('\u00a0· ')}
            </div>
            {/* Under the name, so a long name keeps the whole line and the × keeps its corner. */}
            <span className={`dir-contract-pill ${c.status}`} style={{ display: 'inline-block', marginTop: 6 }}>{contractPill(c.status)}</span>
          </div>
          <button className="dir-drawer-close" aria-label="Close" onClick={onClose}>×</button>
        </div>

        <div className="dir-drawer-body">
          {/* ── Actions for the current lifecycle state; each one asks first ── */}
          <div className="dir-contract-actions">
            {editable && (
              <button className="dir-tool-btn" onClick={onEdit}><Pencil size={14} /> Edit</button>
            )}
            {edits && c.status === 'Draft' && (
              <button className="dir-tool-btn" disabled={!c.termsText?.trim()} onClick={() => setAsking('sent')}><Send size={14} /> Mark as sent</button>
            )}
            {edits && c.status === 'Signed' && (
              <button className="dir-tool-btn" onClick={() => setAsking('countersign')}>
                <ClipboardSignature size={14} /> Countersign
              </button>
            )}
            <button className="dir-tool-btn" onClick={printContract}><Printer size={14} /> Print or save as PDF</button>
            {edits && c.status !== 'Void' && (
              <button className="dir-tool-btn" onClick={() => setAsking('void')}><Ban size={14} /> Void</button>
            )}
            {edits && c.status === 'Draft' && (
              <button className="dir-tool-btn" onClick={() => setAsking('delete')}><Trash2 size={14} /> Delete draft</button>
            )}
          </div>
          {question && (
            <div className="dir-signup-qedit-row">
              <span className="dir-field-hint">{question.text}</span>
              <button className={`dir-btn ${question.danger ? 'dir-btn-danger' : 'dir-btn-primary'}`} disabled={busy} onClick={() => void answer()}>{question.yes}</button>
              <button className="dir-tool-btn" disabled={busy} onClick={() => setAsking(null)}>Cancel</button>
            </div>
          )}
          {edits && c.status === 'Draft' && !c.termsText?.trim() && (
            <p className="dir-field-hint">Mark as sent needs the agreement text, so the player can read what they agree to. Choose Edit, then pick a template.</p>
          )}
          {c.status === 'Void' && (
            <p className="dir-field-hint">A void contract cannot be reopened. It stays in the season’s records.{edits ? ' Only the office note can change.' : ''}</p>
          )}

          {/* ── The calls it covers (#contract-calls), and a word when it covers none ── */}
          {events && (
            <div className="dir-detail-section">
              <div className="dir-detail-section-title"><CalendarDays size={13} /> Calls</div>
              {contractCalls(c, events).map(e => <div key={e.id} className="dir-contract-call">{keepTimes(callLine(e))}</div>)}
              {contractReachNote(c, events) && <p className="dir-field-hint">{contractReachNote(c, events)}</p>}
            </div>
          )}

          {/* ── Compensation ── */}
          <div className="dir-detail-section">
            <div className="dir-detail-section-title">Compensation</div>
            <CompensationTable contract={c} />
          </div>

          {/* ── Payments: the ledger and Mark paid ── */}
          <PaymentsSection contract={c} payments={payments} defaultMethod={defaultMethod} edits={edits} onMarkPaid={onMarkPaid} onDeletePayment={onDeletePayment} />

          {/* ── Agreement text ── */}
          <div className="dir-detail-section">
            <div className="dir-detail-section-title"><FileText size={13} /> Agreement</div>
            {terms ? (
              <div className="dir-contract-terms">
                <NotesText text={terms} />
              </div>
            ) : (
              <div style={{ fontSize: 13, color: 'var(--dir-text-muted)', marginTop: 6 }}>
                {editable ? 'This contract has no text yet. Choose Edit, then pick a template.' : 'This contract has no agreement text.'}
              </div>
            )}
            {c.templateId && (
              <p className="dir-field-hint">
                Made from the template “{template?.name ?? 'a deleted template'}”
                {c.templateVersion != null ? ` v${c.templateVersion}` : ''}. The text above belongs to this
                contract{c.status === 'Draft' || c.status === 'Sent' ? '' : c.status === 'Void' ? ' and cannot change now that it is void' : ' and cannot change now that it is signed'}.
              </p>
            )}
          </div>

          {/* ── Signatures ── */}
          <div className="dir-detail-section">
            <div className="dir-detail-section-title"><ClipboardSignature size={13} /> Signatures</div>
            {c.signature ? (
              <div className="dir-signup-answer">
                <div className="dir-signup-sig dir-contract-sig">{c.signature}</div>
                <div className="dir-field-hint">{c.acceptedBy ? ACCEPTED_IN_HUB : c.recordedBy ? `Signature recorded by ${c.recordedBy}` : RECORDED_BY_OFFICE}&nbsp;· {signedTime(c.signedAt)}</div>
              </div>
            ) : edits && c.status === 'Sent' ? (
              <>
                <p className="dir-field-hint">
                  For a contract the player signed on paper or by email. Type their name as signed
                  to record the signed copy the office holds. The date and time are saved with it,
                  and after that the terms cannot be edited.
                </p>
                <div className="dir-signup-qedit-row" style={{ marginTop: 6 }}>
                  <LineBox
                    className="dir-input"
                    aria-label="Name as signed"
                    value={signature}
                    onChange={e => setSignature(e.target.value)}
                    placeholder="Name as signed"
                  />
                  <button
                    className="dir-btn dir-btn-primary"
                    disabled={busy || !signature.trim()}
                    onClick={() => void run(() => onSign(signature.trim()))}
                  >
                    Record a signed copy
                  </button>
                </div>
              </>
            ) : (
              <div style={{ fontSize: 13, color: 'var(--dir-text-muted)', marginTop: 6 }}>
                {edits && c.status === 'Draft' ? 'Not signed. A signed copy can be recorded once it is marked as sent.' : 'Not signed.'}
              </div>
            )}
            {c.countersignedBy && (
              <div className="dir-signup-answer">
                <div className="dir-signup-sig dir-contract-sig">{c.countersignedBy}</div>
                <div className="dir-field-hint">Countersigned for {ORG.orgFullName}&nbsp;· {signedTime(c.countersignedAt)}</div>
              </div>
            )}
          </div>

          {/* ── Office note: editable in every state, Void included ── */}
          <div className="dir-detail-section">
            <div className="dir-detail-section-title">Office note <span className="dir-detail-private">players never see this</span></div>
            {edits ? <RichTextArea value={notes} onChange={setNotes} rows={2} placeholder="For example: replaced by the new contract" />
              : c.notes?.trim() ? <NotesText text={c.notes} /> : <p className="dir-field-hint">No note.</p>}
            {edits && notes !== (c.notes ?? '') && (
              <button className="dir-tool-btn" style={{ marginTop: 6 }} disabled={busy} onClick={() => void run(() => onSaveNotes(notes))}>
                Save note
              </button>
            )}
          </div>
          {history}
        </div>

        {/* Off-screen print host — position, not display:none, on purpose
            (the .dir-signup-print-host contract; print engines skip
            display:none and printViaPopup serializes this node). */}
        <div className="dir-signup-print-host" aria-hidden="true">
          <div ref={printRef}>
            <ContractPrintSheet contract={c} calls={events && contractCalls(c, events)} />
          </div>
        </div>
      </div>
    </div>
  );
}
