/**
 * The colours after the first eleven (#reader-more-colours): 37 ready ones in all, as Newzik has. A second page of the same
 * swatches, behind "More colours". One of these is any colour: kept as a custom one is, and among the recent ones once picked for a pen.
 * Apart from PALETTE, which the school's bundle reads through markings.ts. Literals only.
 */
import type { Color } from './markings.ts';

export const MORE_COLOURS: readonly { name: string; ink: Color }[] = [
  { name: 'Dark gray', ink: '#374151' }, { name: 'Light gray', ink: '#9ca3af' },
  { name: 'Dark red', ink: '#7f1d1d' }, { name: 'Bright red', ink: '#ff1f1f' }, { name: 'Light red', ink: '#fca5a5' },
  { name: 'Dark orange', ink: '#9a3412' }, { name: 'Bright orange', ink: '#ff8a00' }, { name: 'Peach', ink: '#fdba74' },
  { name: 'Gold', ink: '#a16207' }, { name: 'Bright yellow', ink: '#ffe600' }, { name: 'Cream', ink: '#fde68a' },
  { name: 'Olive', ink: '#4d7c0f' }, { name: 'Lime', ink: '#84cc16' },
  { name: 'Dark green', ink: '#14532d' }, { name: 'Bright green', ink: '#00c853' }, { name: 'Light green', ink: '#86efac' },
  { name: 'Turquoise', ink: '#06b6d4' }, { name: 'Light turquoise', ink: '#67e8f9' },
  { name: 'Navy', ink: '#1e3a8a' }, { name: 'Bright blue', ink: '#2979ff' }, { name: 'Light blue', ink: '#93c5fd' },
  { name: 'Indigo', ink: '#4338ca' }, { name: 'Dark purple', ink: '#581c87' }, { name: 'Lavender', ink: '#d8b4fe' },
  { name: 'Magenta', ink: '#d500f9' }, { name: 'Light pink', ink: '#f9a8d4' },
];
