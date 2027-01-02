/**
 * Your account, below the library (docs/fair-copy/reader-standalone.md):
 * Export everything, the privacy page, and Delete my account. Loaded with
 * the signed-in screen only.
 *
 * Export reads the whole account first (readerExport.ts) and plans ZIP
 * files a phone can hold; each is made by one tap and handed over by a
 * second, since a phone opens its share sheet only straight from a tap.
 * Delete asks first, says it cannot be undone, and the server refuses it
 * unless the sign-in is recent (readerDelete.ts). Once it is done, the
 * device is cleared as at sign-out (`onGone`).
 *
 * One made file is kept at a time: a phone holds it in memory, and a large
 * library's parts together would not fit. Making the next part lets go of
 * the last one.
 */
import { useState } from 'react';
import { Download, ShieldCheck, Trash2 } from 'lucide-react';
import { auth } from '../director/firebaseAuth';
import { call, LibraryRefused } from '../director/member/libraryStore';
import { downloadPart, isTouch, savePart } from '../director/member/partHandOver';
import { detectPlatform } from '../public/platform';
import { mb } from '../shared/library';
import type { Export } from './readerExport';
import { ask } from '../shared/overlayBack';

type Made = { file?: File; busy?: string; error?: string };
export const DELETE_QUESTION = 'Delete your account? Every piece, recording, mark and setlist in it is deleted, on every device, and cannot be brought back. Export everything first if you want a copy.';
const NO_ACCOUNT = 'This preview has no account to export or delete.';

export default function AccountPanel({ owner, email, preview, onGone }: { owner: string; email: string; preview: boolean; onGone: () => void }) {
  const [plan, setPlan] = useState<Export | null>(null);
  const [made, setMade] = useState<Made[]>([]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  async function startExport() {
    if (preview) { setNote(NO_ACCOUNT); return; }
    setBusy(true); setNote('Reading your library…');
    try {
      const { planExport } = await import('./readerExport');
      const p = await planExport(owner, email);
      setPlan(p); setMade(p.parts.map(() => ({})));
      setNote(p.pieces.length ? '' : 'Your library is empty. The export holds your settings and nothing else.');
    } catch {
      setNote('Your library could not be read. Check your internet, then try again.');
    } finally { setBusy(false); }
  }

  async function make(i: number) {
    if (!plan) return;
    const set = (m: Made) => setMade(all => all.map((x, n) => (n === i ? m : x)));
    set({ busy: 'Starting…' });
    try {
      const { buildPart } = await import('./readerExport');
      const file = await buildPart(owner, plan, i, (done, of) => set({ busy: `${done} of ${of}` }));
      // Only this part's file stays in memory; any other made part is let go.
      setMade(all => all.map((x, n) => (n === i ? { file } : x.file ? {} : x)));
    } catch (e) {
      set({ error: e instanceof Error && e.message.startsWith('“') ? e.message : 'That part could not be made. Check your internet, then try again.' });
    }
  }

  /** A ZIP to the share sheet, or saved: Android shares no ZIP, so there it downloads; an iPhone says to try again. */
  async function save(file: File) {
    const did = await savePart(file);
    if (did === true) return;
    if (isTouch() && detectPlatform() !== 'ios' && did === false) { downloadPart(file); return; }
    if (isTouch()) setNote(did === 'again' ? 'Tap Save again to hand the file over.' : 'This device would not take the file. Try again, or export from a computer.');
  }

  async function remove() {
    if (preview) { setNote(NO_ACCOUNT); return; }
    if (!(await ask(DELETE_QUESTION, 'Delete my account'))) return;
    setBusy(true); setNote('Deleting…');
    try {
      await call('deleteAccount', {});
      onGone();
    } catch (e) {
      // The answer may be lost after the account was deleted: ask the sign-in service whether it is still there.
      const gone = await auth?.currentUser?.reload().then(() => false, (err: { code?: string } | null) =>
        ['auth/user-not-found', 'auth/user-token-expired', 'auth/user-disabled'].includes(err?.code ?? ''));
      if (gone) { onGone(); return; }
      setNote(e instanceof LibraryRefused ? e.message : 'Your account was not fully deleted. Check your internet, then try again: what is left is deleted then.');
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="r-account" className="reader-account">
      <h2 id="r-account">Your account</h2>
      <div className="reader-account-actions">
        <button type="button" className="dir-btn dir-btn-ghost" onClick={() => { void startExport(); }} disabled={busy}>
          <Download size={16} aria-hidden /> Export everything
        </button>
        <a className="dir-btn dir-btn-ghost" href={`${import.meta.env.BASE_URL}privacy`}>
          <ShieldCheck size={16} aria-hidden /> What is kept, and where
        </a>
        <button type="button" className="dir-btn dir-btn-danger" onClick={() => { void remove(); }} disabled={busy}>
          <Trash2 size={16} aria-hidden /> Delete my account
        </button>
      </div>
      {note && <p role="status" className="reader-note">{note}</p>}
      {plan && plan.parts.length > 0 && (
        <ol className="reader-export">
          {plan.parts.map((part, i) => {
            const m = made[i] ?? {};
            const size = part.reduce((n, p) => n + p.size + (p.audio ?? 0), 0);
            const label = plan.parts.length > 1 ? `Part ${i + 1} of ${plan.parts.length}` : 'Your library';
            return (
              <li key={i}>
                <span>{label}: {part.length} {part.length === 1 ? 'piece' : 'pieces'}, {mb(size)}</span>
                {m.file ? (
                  <button type="button" className="dir-btn dir-btn-primary" onClick={() => { void save(m.file!); }}>Save {m.file.name}</button>
                ) : m.busy ? (
                  <span role="status">Making it: {m.busy}</span>
                ) : (
                  <button type="button" className="dir-btn dir-btn-ghost" onClick={() => { void make(i); }}>Make this file</button>
                )}
                {m.error && <p role="alert" className="reader-note">{m.error}</p>}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
