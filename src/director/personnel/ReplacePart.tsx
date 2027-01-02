import { Pick } from '../../shared/Pick';
import { LineBox } from '../../shared/LineBox';
import { useEffect, useRef, useState } from 'react';
import { auth } from '../firebaseAuth';
import { orLost } from '../../shared/orLost';
import { useCurrentDirector } from '../currentDirector';
import { runsTheOffice, writesOrchestraLayer } from '../scopedRoles';
import { heavyLine, measurePart } from './partBudget';
import { ORG } from '../../org';
import { orgClock } from '../../shared/memberView';
import { rightsRefusal, type RightsClass } from '../../shared/partRights';

/** The replacePart function refuses a file over this (functions/src/memberPart.ts MAX_PART_BYTES). */
const MAX_BYTES = 9 * 1024 * 1024;

/**
 * "Replace" beside a posted part (#part-replace, personnel orgs): an Owner or
 * Admin picks a new PDF, and the replacePart function writes it over the
 * posted file and sets its sha256 on the piece, so each player's saved copy
 * says "Updated". Storage takes no client writes for parts; this never
 * uploads from the browser.
 */
export function ReplacePart({ path, label }: { path: string; label: string }) {
  const office = runsTheOffice(useCurrentDirector());
  const input = useRef<HTMLInputElement>(null);
  /** `again`: the file that did not reach the Hub, kept so Try again needs no second pick. */
  const [state, setState] = useState<{ busy?: true; note?: string; again?: File }>({});
  if (!office) return null;

  async function send(file: File) {
    if (file.size > MAX_BYTES) { setState({ note: 'That file is over 9 MB, too large for players to open. Make it smaller and try again.' }); return; }
    const projectId = import.meta.env.VITE_FIREBASE_PROJECT_ID;
    const user = auth?.currentUser;
    if (!projectId || !user) { setState({ note: 'Sign in again, then try.' }); return; }
    setState({ busy: true });
    // The size budget (#part-budget): a heavy scan is said, and sent as it is.
    let heavy = '';
    try { heavy = heavyLine(label, await measurePart(new Uint8Array(await file.arrayBuffer()))); } catch { /* not a PDF this browser can read: the Hub's own check answers */ }
    try {
      const res = await orLost(fetch(`https://us-central1-${projectId}.cloudfunctions.net/replacePart`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${await user.getIdToken()}`, 'Content-Type': 'application/pdf', 'X-Part-Path': path },
        body: file,
      }));
      const answer = await res.json().catch(() => null) as { ok?: boolean; message?: string } | null;
      setState({ note: res.ok ? `${label} replaced. Players with a saved copy will see "Updated".${heavy && ` ${heavy}`}` : answer?.message ?? 'That did not work. Try again in a moment.' });
    } catch {
      setState({ note: 'That did not reach the Hub. Check your connection and try again.', again: file });
    }
  }

  return (
    <>
      <button type="button" className="dir-btn dir-posted-part-replace" disabled={state.busy} onClick={() => input.current?.click()} aria-label={`Replace ${label}`}>
        {state.busy ? 'Replacing…' : 'Replace'}
      </button>
      <input ref={input} type="file" accept="application/pdf,.pdf" hidden
        onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void send(f); }} />
      {state.note && <span className="dir-field-hint" role="status"> {state.note}</span>}
      {state.again && <button type="button" className="dir-btn dir-posted-part-replace" onClick={() => void send(state.again!)}>Try again</button>}
    </>
  );
}

/**
 * "Rename" beside a posted part (#part-rename): in Repertoire, and in My parts
 * in Player view. An Owner, Admin or Librarian types the right name and the
 * replacePart function (X-Part-Rename) changes it everywhere the Hub keeps it;
 * the file, and everyone's marks on it, stay. The name says whose part it is,
 * so "Trumpet 2 & 3" reaches both chairs. Both lists are live: the new name
 * comes back by itself.
 */
export function RenamePart({ path, label }: { path: string; label: string }) {
  const may = writesOrchestraLayer(useCurrentDirector());
  const [name, setName] = useState<string | null>(null);
  const [state, setState] = useState<{ busy?: true; note?: string }>({});
  const open = name !== null;
  // The keys go back to Rename once the box is shut.
  const opener = useRef<HTMLButtonElement>(null);
  const opened = useRef(false);
  useEffect(() => { if (!open && opened.current) opener.current?.focus(); opened.current = open; }, [open]);
  if (!may) return null;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const to = name?.trim() ?? '';
    if (!to) { setState({ note: 'Give the part a name.' }); return; }
    if (to === label) { setState({}); setName(null); return; }
    const projectId = import.meta.env.VITE_FIREBASE_PROJECT_ID;
    const user = auth?.currentUser;
    if (!projectId || !user) { setState({ note: 'Sign in again, then try.' }); return; }
    setState({ busy: true });
    try {
      const res = await fetch(`https://us-central1-${projectId}.cloudfunctions.net/replacePart`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${await user.getIdToken()}`, 'X-Part-Rename': encodeURIComponent(JSON.stringify({ path, was: label, label: to })) },
      });
      const answer = await res.json().catch(() => null) as { message?: string } | null;
      setState({ note: res.ok ? `Renamed ${to}.` : answer?.message ?? 'That did not work. Try again in a moment.' });
      if (res.ok) setName(null);
    } catch {
      setState({ note: 'That did not reach the Hub. Check your connection and try again.' });
    }
  }

  return (
    <>
      {!open
        ? <button ref={opener} type="button" className="dir-btn dir-posted-part-replace" style={{ minWidth: 0 }} onClick={() => { setState({}); setName(label); }} aria-label={`Rename ${label}`}>Rename</button>
        : (
          <form className="dir-posted-part-name" onSubmit={e => { void save(e); }} onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); setState({}); setName(null); } }}>
            <LineBox className="dir-input" aria-label={`New name for ${label}`} autoFocus value={name} onChange={e => setName(e.target.value)} maxLength={80} />
            <button type="submit" className="dir-btn dir-posted-part-replace" disabled={state.busy}>{state.busy ? 'Saving…' : 'Save'}</button>
            <button type="button" className="dir-btn dir-posted-part-replace" disabled={state.busy} onClick={() => { setState({}); setName(null); }}>Cancel</button>
          </form>
        )}
      {state.note && <span className="dir-field-hint" role="status"> {state.note}</span>}
    </>
  );
}

/**
 * "Add a part" on a Library piece (#reader-addon, docs/reader-addon.md §3):
 * an Owner, Admin or Librarian picks a PDF, names the part and records its
 * rights class, and the replacePart function (X-Part-Add) stores it and puts
 * it on the piece. Hire material needs the publisher's permission and the
 * date it ends. The size budget is said, never refused. Loaded only while
 * the reader add-on is on (RepertoireManager).
 */
export function AddPart({ pieceId }: { pieceId: string }) {
  const may = writesOrchestraLayer(useCurrentDirector());
  const [label, setLabel] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [c, setC] = useState<RightsClass | ''>('');
  const [holder, setHolder] = useState('');
  const [permit, setPermit] = useState('');
  const [until, setUntil] = useState('');
  const [state, setState] = useState<{ busy?: true; note?: string }>({});
  const input = useRef<HTMLInputElement>(null);
  if (!may) return null;

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const rights = { c, holder, ...(c === 'hire' ? { permit, until } : {}) };
    const why = !label.trim() ? 'Give the part a name.' : !file ? 'Choose the PDF.' : rightsRefusal(rights, orgClock(ORG.timezone).today);
    if (why || !file) { setState({ note: why ?? 'Choose the PDF.' }); return; }
    if (file.size > MAX_BYTES) { setState({ note: 'That file is over 9 MB, too large for players to open. Make it smaller and try again.' }); return; }
    const projectId = import.meta.env.VITE_FIREBASE_PROJECT_ID;
    const user = auth?.currentUser;
    if (!projectId || !user) { setState({ note: 'Sign in again, then try.' }); return; }
    setState({ busy: true });
    let heavy = '';
    try { heavy = heavyLine(label.trim(), await measurePart(new Uint8Array(await file.arrayBuffer()))); } catch { /* the Hub's own check answers */ }
    try {
      const res = await orLost(fetch(`https://us-central1-${projectId}.cloudfunctions.net/replacePart`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${await user.getIdToken()}`, 'Content-Type': 'application/pdf',
          'X-Part-Add': encodeURIComponent(JSON.stringify({ pieceId, label: label.trim(), rights })),
        },
        body: file,
      }));
      const answer = await res.json().catch(() => null) as { ok?: boolean; message?: string } | null;
      if (res.ok) {
        setState({ note: `${label.trim()} posted.${heavy && ` ${heavy}`}` });
        setLabel(''); setFile(null); setC(''); setHolder(''); setPermit(''); setUntil('');
        if (input.current) input.current.value = '';
      } else setState({ note: answer?.message ?? 'That did not work. Try again in a moment.' });
    } catch {
      setState({ note: 'That did not reach the Hub. Check your connection and try again.' });
    }
  }

  return (
    <form className="dir-field" onSubmit={e => { void send(e); }}>
      <label className="dir-label">Add a part <span className="dir-label-hint">players only</span></label>
      <LineBox className="dir-input" aria-label="Part name" placeholder="Part name, as players know it (Flute 1)" value={label} onChange={e => setLabel(e.target.value)} maxLength={80} />
      <input ref={input} className="dir-input" aria-label="Part PDF" type="file" accept="application/pdf,.pdf" onChange={e => setFile(e.target.files?.[0] ?? null)} />
      <Pick className="dir-input" aria-label="Rights" value={c} onChange={e => setC(e.target.value as RightsClass | '')}>
        <option value="">Rights: choose one</option>
        <option value="pd">Public domain</option>
        <option value="owned">An edition we own</option>
        <option value="hire">Hire or rental material</option>
      </Pick>
      {c && c !== 'pd' && <LineBox className="dir-input" aria-label="Rights holder" placeholder="Who holds the rights (publisher)" value={holder} onChange={e => setHolder(e.target.value)} maxLength={200} />}
      {c === 'hire' && <>
        <LineBox className="dir-input" aria-label="Publisher permission" placeholder="The publisher's permission (who, when, reference)" value={permit} onChange={e => setPermit(e.target.value)} maxLength={500} />
        <label className="dir-field-hint">Permission ends <input className="dir-input" aria-label="Permission ends" type="date" value={until} onChange={e => setUntil(e.target.value)} /></label>
        <span className="dir-field-hint">Players can open hire material only through this date.</span>
      </>}
      <button type="submit" className="dir-tool-btn" disabled={state.busy}>{state.busy ? 'Posting…' : 'Post part'}</button>
      {state.note && <span className="dir-field-hint" role="status"> {state.note}</span>}
    </form>
  );
}
