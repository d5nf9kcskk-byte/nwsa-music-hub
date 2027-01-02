/**
 * One Escape closes one overlay: the top one.
 *
 *   npx tsx src/shared/useModalA11y.selfcheck.ts
 *
 * Every open overlay listens for keys on document, so one Escape used to
 * reach them all: closing the announcement preview also closed the
 * Announcements manager under it. Here two overlays are opened the way the
 * hook opens them and one key press is handed to both listeners, in either
 * order, including the case where closing the top one takes it off the list
 * before the other listener runs (React can unmount it in between).
 */
import { openOverlay, overlayKeys } from './useModalA11y.ts';

let failed = 0;
function check(ok: boolean, msg: string): void {
  if (!ok) { failed++; console.error(`FAIL: ${msg}`); }
}

const panel = {} as HTMLElement;
const escape = () => ({ key: 'Escape', stopPropagation() {}, preventDefault() { used++; } }) as unknown as KeyboardEvent;
let used = 0;

// The manager opens, then the preview over it.
const manager = {}, preview = {};
const closed: string[] = [];
const leaveManager = openOverlay(manager);
let leavePreview = openOverlay(preview);
const onManager = overlayKeys(manager, panel, () => { closed.push('manager'); leaveManager(); });
const onPreview = overlayKeys(preview, panel, () => { closed.push('preview'); leavePreview(); });

let e = escape();
onManager(e); onPreview(e);
check(closed.join() === 'preview', `listeners in open order: one Escape closed ${closed.join(' and ') || 'nothing'}, not the preview alone`);

// Opened again; this time the preview's listener runs first, and closing it
// takes it off the list before the manager's listener sees the same key.
closed.length = 0;
leavePreview = openOverlay(preview);
e = escape();
onPreview(e); onManager(e);
check(closed.join() === 'preview', `preview's listener first: one Escape closed ${closed.join(' and ') || 'nothing'}, not the preview alone`);

// With the preview gone, the next Escape is the manager's.
closed.length = 0;
e = escape();
onManager(e);
check(closed.join() === 'manager', 'once the preview is closed, Escape closes the manager');
check(used === 3, 'an Escape an overlay answered goes no further: the browser would close the question it opened with the same key');

if (failed) {
  console.error(`useModalA11y.selfcheck: ${failed} failure(s)`);
  process.exit(1);
}
console.log('useModalA11y.selfcheck: OK (only the top overlay answers Escape)');
