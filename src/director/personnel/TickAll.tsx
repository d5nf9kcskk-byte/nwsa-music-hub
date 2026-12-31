import { tickState } from './ticks';

/** One tick for many people (#select-all): a dash when only some are ticked. Pressed, it ticks them all; pressed again, it clears them. */
export function TickAll({ ids, ticked, onChange, label, id }: {
  ids: string[]; ticked: ReadonlySet<string>; onChange: (on: boolean) => void;
  /** Its name, where no words stand beside it in the same label. */
  label?: string;
  id?: string;
}) {
  const state = tickState(ids, ticked);
  return (
    <input
      type="checkbox" className="tick" id={id} aria-label={label} checked={state === 'all'}
      ref={el => { if (el) el.indeterminate = state === 'some'; }}
      onChange={e => onChange(e.target.checked)}
    />
  );
}
