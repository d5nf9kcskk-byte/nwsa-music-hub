/**
 * A row swiped to the left shows its Delete, and what was deleted can be had
 * back (#reader-swipe), in the reader's Bookmarks and Layers cards. The swipe is
 * the browser's own sideways scroll (swipeDelete.css), so it takes no touches of
 * its own. Edit does the same with a keyboard.
 */
import './swipeDelete.css';

/** The row's last child: the row takes `rd-swipe`, and its others fill its width. */
export const SwipeDelete = ({ name, onDelete }: { name: string; onDelete: (el: HTMLButtonElement) => void }) =>
  <button type="button" className="rd-swipe-del" tabIndex={-1} aria-label={`Swiped: delete ${name}`} onClick={e => onDelete(e.currentTarget)}>Delete</button>;

/** What was just deleted, with the way back. Always drawn, so that a screen reader says what comes into it. */
export const UndoLine = ({ said, onUndo }: { said: string | null; onUndo: () => void }) => (
  <div className="rd-undo" role="status">
    {said && <><span>{said}</span><button type="button" onClick={onUndo}>Undo</button></>}
  </div>
);
