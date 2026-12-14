import { createPortal } from 'react-dom';
import { lazy, Suspense, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { Library as LibraryIcon } from 'lucide-react';
import { auth } from '../firebaseAuth';
import { clearParts } from './partStore';

/**
 * My library for the office (#reader-library, personnel orgs only): the
 * header button an Owner, Admin, Personnel Manager or Librarian opens their
 * own library from. The same levels the `memberLibrary` function lets in
 * (`libraryStaff`); a player's is on their own page (MemberApp).
 *
 * The library's code loads when it is opened. This button is all that loads
 * with the shell, and it is also what clears the copies kept on this device
 * when the office signs out, as a player's sign-out does (partStore).
 */
const LibrarySheet = lazy(() => import('./Library').then(m => ({ default: m.LibrarySheet })));

const LEVELS = ['owner', 'director', 'personnel', 'librarian'];

export function LibraryButton({ user, roles, className }: { user: User; roles: readonly string[]; className?: string }) {
  const [open, setOpen] = useState(false);
  useEffect(() => (auth ? onAuthStateChanged(auth, u => { if (!u) void clearParts(); }) : undefined), []);
  if (!roles.some(r => LEVELS.includes(r))) return null;
  return (
    <>
      <button className={className} onClick={() => setOpen(true)} aria-label="My library" title="My library: your own PDFs and setlists">
        <LibraryIcon size={20} />
      </button>
      {/* Portalled: .dir-header's backdrop-filter makes it the containing block for position:fixed (as Player view). */}
      {open && createPortal(<Suspense fallback={null}><LibrarySheet uid={user.uid} onExit={() => setOpen(false)} /></Suspense>, document.body)}
    </>
  );
}
