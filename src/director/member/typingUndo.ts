import type { KeyboardEvent } from 'react';

/** Cmd/Ctrl+Z in a name box is the box's own: let through, the reader takes a pen stroke off the page for it. */
export const typingUndo = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && (e.target as Element).closest('input, textarea')) e.stopPropagation(); };
