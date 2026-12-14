import { useRef, useState } from 'react';
import { auth } from '../firebaseAuth';
import { useCurrentDirector } from '../currentDirector';
import { runsTheOffice } from '../scopedRoles';
import { heavyLine, measurePart } from './partBudget';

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
  const [state, setState] = useState<{ busy?: true; note?: string }>({});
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
      const res = await fetch(`https://us-central1-${projectId}.cloudfunctions.net/replacePart`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${await user.getIdToken()}`, 'Content-Type': 'application/pdf', 'X-Part-Path': path },
        body: file,
      });
      const answer = await res.json().catch(() => null) as { ok?: boolean; message?: string } | null;
      setState({ note: res.ok ? `${label} replaced. Players with a saved copy will see "Updated".${heavy && ` ${heavy}`}` : answer?.message ?? 'That did not work. Try again in a moment.' });
    } catch {
      setState({ note: 'That did not reach the Hub. Check your connection and try again.' });
    }
  }

  return (
    <>
      <button type="button" className="dir-link-btn" disabled={state.busy} onClick={() => input.current?.click()} aria-label={`Replace ${label}`}>
        {state.busy ? '(replacing…)' : '(replace)'}
      </button>
      <input ref={input} type="file" accept="application/pdf,.pdf" hidden
        onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void send(f); }} />
      {state.note && <span className="dir-field-hint" role="status"> {state.note}</span>}
    </>
  );
}
