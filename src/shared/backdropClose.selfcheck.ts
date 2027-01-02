/**
 * Pins click-outside-to-close (#backdrop-drag). Run:
 *   npx tsx src/shared/backdropClose.selfcheck.ts
 *
 * The bug this pins threw a director's work away in silence: drag-select text
 * inside a drawer, overshoot the panel edge, release, and the drawer closed
 * with everything typed into it. Neither the type-checker nor the build can
 * see it, because the broken version is valid code that does the wrong thing
 * for one gesture — which is exactly why it survived in 49 places.
 */
import { backdropClose } from './backdropClose.ts';

function assert(cond: unknown, msg: string): void {
  if (!cond) throw new Error(msg);
}

const BACKDROP = { id: 'backdrop' } as unknown as EventTarget;
const PANEL = { id: 'panel' } as unknown as EventTarget;
const TEXTAREA = { id: 'textarea' } as unknown as EventTarget;

/** One gesture: press on `from`, release reported as a click on `target`.
 *  The handlers are rebuilt in between on purpose — that is what React does
 *  when a controlled input re-renders mid-drag, and a closure would forget
 *  where the press landed. */
function gesture(from: EventTarget, target: EventTarget): number {
  let closed = 0;
  backdropClose(() => { closed++; }).onPointerDown({ target: from } as never);
  backdropClose(() => { closed++; }).onClick({ target, currentTarget: BACKDROP } as never);
  return closed;
}

// THE BUG. The press begins on the textarea and the release overshoots the
// panel, so the browser fires one click on their common ancestor — the
// backdrop. Must NOT close.
assert(gesture(TEXTAREA, BACKDROP) === 0, 'a drag out of the panel must not close the overlay');
assert(gesture(PANEL, BACKDROP) === 0, 'a press inside the panel is never a click outside');

// And the feature still works.
assert(gesture(BACKDROP, BACKDROP) === 1, 'a click that starts and ends on the backdrop closes');
assert(gesture(PANEL, PANEL) === 0, 'a click on something inside the panel does not close');

// A press is consumed by its click, and an abandoned one is overwritten
// rather than left to close the next overlay that opens.
let closed = 0;
const h = backdropClose(() => { closed++; });
h.onPointerDown({ target: TEXTAREA } as never);   // drag abandoned off-window
h.onPointerDown({ target: BACKDROP } as never);   // then a real click
h.onClick({ target: BACKDROP, currentTarget: BACKDROP } as never);
assert(closed === 1, 'a stale press is overwritten by the next one');
h.onClick({ target: BACKDROP, currentTarget: BACKDROP } as never);
assert(closed === 1, 'a click with no press before it must not close');

// "Discard changes?" (#office-guards, the school's forms since Dec 2026): the
// Event form and the announcement form close on Escape, Back, ×, a tap
// outside or Cancel only when nothing was typed, or the answer is yes.
{
  // A page with a history and one question box, enough for the real ask() and the real Back (#own-question).
  type Box = { returnValue: string; says: string; close: (v?: string) => void };
  let box: Box | null = null, asked = 0;
  let at = 1;
  const heard: (() => void)[] = [], entries: object[] = [{ idx: 0 }, { idx: 1 }];
  const go = (n: number) => { if (entries[at + n]) { at += n; [...heard].forEach(f => f()); } };
  const node = () => {
    const shuts: (() => void)[] = [];
    const me = { returnValue: '', says: '', append() {}, matches: () => false, querySelectorAll: () => [], setAttribute: (_: string, v: string) => { me.says = v; },
      addEventListener: (k: string, f: () => void) => { if (k === 'close') shuts.push(f); }, showModal: () => { asked++; box = me; }, remove: () => { box = null; },
      close: (v = '') => { me.returnValue = v; shuts.forEach(f => f()); } };
    return me;
  };
  Object.assign(globalThis, {
    window: { addEventListener: (_: string, f: () => void) => { heard.push(f); }, removeEventListener: (_: string, f: () => void) => { if (heard.includes(f)) heard.splice(heard.indexOf(f), 1); },
      history: { get state() { return entries[at]; }, pushState: (s: object) => { entries.splice(++at, entries.length, s); }, go, back: () => go(-1) } },
    document: { createElement: node, body: node(), querySelectorAll: () => [], querySelector: () => box },
  });
  const settle = () => new Promise(r => { setTimeout(r, 5); });
  const { askToClose, registerOverlayClose } = await import('./overlayBack.ts');
  let shut = 0;
  askToClose(false, () => { shut++; });
  assert(shut === 1 && asked === 0, 'an untouched form closes without a question');
  const off = registerOverlayClose(() => askToClose(true, () => { shut++; off(); })); await settle();
  assert(at === 2, 'an open form holds one history entry');
  window.history.back(); await settle();
  assert(asked === 1 && (box as Box | null)?.says === 'Discard changes?' && shut === 1 && at === 2, 'Back on a changed form asks, and its history entry is put back');
  askToClose(true, () => { shut++; }); await settle();
  assert(asked === 1 && shut === 1, 'one question at a time');
  window.history.back(); await settle();
  assert(!box && shut === 1 && at === 2, 'Back while it asks is no: the form stays open, and Back is armed again');
  window.history.back(); await settle(); (box as Box | null)?.close(); await settle();
  assert(asked === 2 && shut === 1 && at === 2, 'a changed form stays open when the answer is no');
  window.history.back(); await settle(); (box as Box | null)?.close('yes'); await settle();
  assert(asked === 3 && shut === 2 && at === 1, 'a changed form closes when the answer is yes, and history is as it found it');
  askToClose(true, () => { shut++; }); const plain = heard.length; window.history.back(); await settle();
  assert(!box && shut === 2 && heard.length === plain - 1, 'over a plain page Back answers no too, and nothing of the question is left behind');
  // A link inside an open window: the new page lies on the window's own entry, which Back and Forward then pass by.
  entries.length = 1; at = 0; const shutWindow = registerOverlayClose(() => {}); await settle();
  window.history.pushState({ idx: at + 1 }, ''); shutWindow(); await settle();
  window.history.back(); assert(at === 0, `Back from a page a window's link opened took another press to show anything (entry ${at})`);
  go(1); assert(at === 2, `and Forward returns to it in one (entry ${at})`);

  const { readFileSync } = await import('node:fs');
  const ev = readFileSync(new URL('../director/schedule/EventForm.tsx', import.meta.url), 'utf8');
  assert(ev.includes('useModalA11y<HTMLDivElement>(() => closeOrAsk(), true, { closeOnBack: true })')
    && ev.includes('{...backdropClose(closeOrAsk)}')
    && ev.includes('<button className="dir-drawer-close" onClick={closeOrAsk}>×</button>')
    && ev.includes('<button className="dir-btn dir-btn-ghost" onClick={closeOrAsk}>Cancel</button>')
    && !ev.includes('? closeOrAsk : onClose')
    && ev.includes('const changed = formChanged(form, formBase(event, pieces, defaultDate, initialDraft));')
    && ev.includes('function closeOrAsk() { askToClose(changed, onClose); }') && ev.includes("data-typed={changed ? '1' : undefined}"),
  'Edit Event asks on every way out, in every org');
  const ann = readFileSync(new URL('../director/announcements/AnnouncementManager.tsx', import.meta.url), 'utf8');
  const form = ann.slice(ann.indexOf('function AnnouncementForm('));
  assert(form.includes('useModalA11y<HTMLDivElement>(() => leave(onBack), !asTab, { closeOnBack: true })')
    && form.includes('{...backdropClose(() => leave(onClose))}')
    && form.includes('<button className="dir-drawer-close" onClick={() => leave(onClose)}>×</button>')
    && (form.match(/onClick=\{\(\) => leave\(onBack\)\}/g) ?? []).length === 3
    && !/onClick=\{on(Back|Close)\}/.test(form)
    && form.includes('const leave = (go: () => void) => (owner ? go() : askToClose(formChanged(fields, opened), go));')
    && form.includes('const [opened] = useState(fields);'),
  'every way out of the announcement form keeps its draft (#drafts), or asks when there is no address to keep it under');

  // AISO's other typed forms (Jan 2027, #hub-check): a player, a contract and a template lost what was typed on Back or a tap outside.
  const src = (p: string) => readFileSync(new URL(`../director/${p}`, import.meta.url), 'utf8');
  for (const [p, outs] of [['personnel/PersonnelForm.tsx', 4], ['personnel/ContractForm.tsx', 4]] as const) {
    const t = src(p);
    assert(/const typed = formChanged\(/.test(t) && t.includes('function leave() { askToClose(typed, onClose); }') && t.includes("data-typed={typed ? '1' : undefined}") && t.includes('useModalA11y<HTMLDivElement>(() => leave(), true, { closeOnBack: true })')
      && (t.match(/onClick=\{leave\}|backdropClose\(leave\)|\(\) => leave\(\)/g) ?? []).length === outs && !/onClick=\{onClose\}|backdropClose\(onClose\)/.test(t), `${p} asks on every way out`);
  }
  const tpl = src('personnel/ContractTemplatesView.tsx');
  assert((tpl.match(/leave\(onClose\)|leave\(\(\) => setEditing\(null\)\)/g) ?? []).length === 4 && tpl.includes('const typed = inEditor && formChanged(draft, opened);') && tpl.includes('askToClose(typed, go)') && tpl.includes("data-typed={typed ? '1' : undefined}"), 'the template editor asks on every way out');
  { // The school's piece form is a drawer and AISO's a page: each marks what is typed, and no way out of it skips the question.
    const f = src('repertoire/RepertoireManager.tsx'), form = f.slice(f.indexOf('const leave = '), f.indexOf('function inProgramOrder'));
    assert((form.match(/dataset\.typed = '1'/g) ?? []).length === 2 && form.includes('backdropClose(leave)') && !/(onClick=\{|backdropClose\()onBack/.test(form), 'the piece form asks on both sites');
  }
  for (const p of ['documents/DocumentsView.tsx', 'repertoire/RepertoireManager.tsx', 'signups/SignupsView.tsx']) assert(/const leave = \(\) => askToClose\(/.test(src(p)), `${p} asks before typed words go`);

  // The school's typed forms (Jan 2027, #both-sites): each says so on its root and asks on every way out. A screen with a text
  // box and no `data-typed` is one of these: a search, a part of a form above, a box that saves as it goes, or a form that
  // keeps a draft (the assignment editor, the announcement form).
  const noQuestion = ['ensembles/EnsembleRosterEditor', 'schedule/VenueAddressInput', 'schedule/ChangeNoteEsField', 'assignments/AssignmentsView',
    'assignments/RubricEditor', 'roster/RosterView', 'roster/RosterEmailBar', 'repertoire/RepertoireManager', 'repertoire/PiecePicker', 'announcements/AnnouncementManager',
    'components/LinkPicker', 'components/RichTextArea', 'requests/MemberRequestsView', 'signups/SignupRosterIntake', 'signups/SignupSlotBuilder', 'documents/DocumentsView'];
  const { readdirSync } = await import('node:fs');
  let forms = 0;
  for (const f of readdirSync(new URL('../director/', import.meta.url), { recursive: true }) as string[]) {
    if (!f.endsWith('.tsx') || /^(member|personnel|office|reader)\//.test(f)) continue;
    const t = src(f);
    if (!/<(GrowTextarea|LineBox)\b/.test(t)) continue;
    if (noQuestion.includes(f.slice(0, -4))) continue;
    forms++;
    assert(t.includes('data-typed=') && /useLeaveForm\(|askToClose\(|mayLeave\(/.test(t), `${f}: a form that holds typed words marks its root data-typed and asks before it goes (useLeaveForm)`);
  }
  assert(forms >= 18, `only ${forms} typed forms found`);
  const hook = src('useLeaveForm.ts');
  assert(hook.includes("return { typed: changed ? '1' : undefined, leave: (go: () => void) => askToClose(changed, go) };"), 'useLeaveForm asks only about a changed form');
  assert(src('components/AuthGate.tsx').includes('{children(user, () => mayLeave(() => void handleSignOut()))}'), 'Sign out asks about typed words first');
  // After one Back, iPhone Safari answers confirm() with no, unseen, for as long as the page lives.
  for (const f of ['../shared/overlayBack.ts', '../public/askBeforeLeaving.ts', '../public/components/PlannedAbsence.tsx']) assert(!src(f).includes('window.confirm('), `${f} asks with the Hub's own box`);

  // The public forms, through the one blocker in the layout.
  const pub = (p: string) => readFileSync(new URL(`../public/${p}`, import.meta.url), 'utf8');
  for (const p of ['PublicAbsence', 'PublicCopyRequest', 'PublicSignup', 'PublicContact', 'PublicCheckin', 'components/SubmissionForm'])
    assert(pub(`${p}.tsx`).includes('<div key="form" data-asks '), `${p}: the form's root has data-asks and its own key`);
  assert(/^ {2}useAskBeforeLeaving\(\);$/m.test(pub('PublicLayout.tsx')) && pub('components/PlannedAbsence.tsx').includes('backdropClose(leave)'), 'a public form asks before it goes');
}

console.log('backdropClose.selfcheck: all assertions passed');
