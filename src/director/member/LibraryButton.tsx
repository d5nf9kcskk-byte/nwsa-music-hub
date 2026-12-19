import { createPortal } from 'react-dom';
import { lazy, Suspense, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { Library as LibraryIcon } from 'lucide-react';
import { auth } from '../firebaseAuth';
import { clearParts } from './partStore';

/**
 * My library for the office (#reader-library, personnel orgs only): the menu
 * row an Owner, Admin, Personnel Manager or Librarian opens their own library
 * from, in the rail AND the phone drawer (#one-nav; Grant, 2026-12-14: a
 * header icon is one nobody opens). The same levels the `memberLibrary`
 * function lets in (`libraryStaff`); a player's is on their own page
 * (MemberApp), in its menu.
 *
 * The RAIL row owns the sheet: the rail stays mounted at every width (CSS
 * hides it below 1024px), while the drawer unmounts when it closes. So the
 * drawer row only asks the rail row to open (OPEN_EVENT).
 *
 * The library's code loads when it is opened. This row is all that loads
 * with the shell, and it is also what clears the copies kept on this device
 * when the office signs out, as a player's sign-out does (partStore).
 */
const LibrarySheet = lazy(() => import('./Library').then(m => ({ default: m.LibrarySheet })));

const LEVELS = ['owner', 'director', 'personnel', 'librarian'];
const OPEN_EVENT = 'hub:open-library';

export function LibraryButton({ user, roles, rail, onOpen }: { user: User; roles: readonly string[]; rail?: boolean; onOpen?: () => void }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!rail) return undefined;
    const show = () => setOpen(true);
    window.addEventListener(OPEN_EVENT, show);
    const off = auth ? onAuthStateChanged(auth, u => { if (!u) void clearParts(); }) : undefined;
    return () => { window.removeEventListener(OPEN_EVENT, show); off?.(); };
  }, [rail]);
  if (!roles.some(r => LEVELS.includes(r))) return null;
  return (
    <>
      <button
        className={rail ? 'dir-rail-item' : 'dir-menu-item'}
        onClick={() => { window.dispatchEvent(new Event(OPEN_EVENT)); onOpen?.(); }}
        title="Your own PDFs and setlists"
      >
        <LibraryIcon size={rail ? 18 : 19} /> Music Library
      </button>
      {/* Portalled: .dir-header's backdrop-filter makes it the containing block for position:fixed (as Player view). */}
      {open && createPortal(<Suspense fallback={null}><LibrarySheet uid={user.uid} onExit={() => setOpen(false)} /></Suspense>, document.body)}
    </>
  );
}
