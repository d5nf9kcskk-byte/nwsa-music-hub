import { contractTotalCents, lineItemTotalCents } from './contractMoney.ts';
import type { ConcertPersonnel, Contract, ContractLineItem } from '../types.ts';

/**
 * A player in more than one section on one concert, and cartage (#doubling,
 * docs/aiso-personnel-screen.md "Doubling and cartage"). Missy sits on
 * Piccolo (her roster section) and also on Flute for this concert.
 *
 * - The extra seat lives on the concert: `concertPersonnel.doubles`, one
 *   `{ personnelId, n, section, seat? }` per extra seat. `n` (2, 3, …) never
 *   changes once given, so the sheet row that carries it keeps its identity.
 * - Its pay is ONE line on that player's contract for the concert: type
 *   Doubling, id `double-<n>`. Cartage is the contract's Cartage line. Both are
 *   ordinary line items, so what is owed already counts them.
 * - On the sheet the extra seat is its own row, Hub ID `<personnelId>#<n>`; the
 *   first row keeps the plain id. That row's Pay is the doubling fee, the first
 *   row's Pay is the playing fee, and a Cartage column holds the cartage.
 *
 * Pure and zero-dependency past contractMoney, so the Cloud Function
 * (functions/src/sheetPush.ts) and the screen use the same answers.
 */

export type DoubleSeat = NonNullable<ConcertPersonnel['doubles']>[number];

export const doubleLineId = (n: number) => `double-${n}`;
/** A sheet row's Hub ID: the plain id is the first seat, `<id>#<n>` an extra one. */
export const seatRowId = (personnelId: string, n: number) => `${personnelId}#${n}`;
export const ownerOf = (rowId: string) => rowId.split('#')[0];
export const isExtraSeat = (rowId: string) => rowId.includes('#');
export const seatN = (rowId: string) => Number(rowId.split('#')[1] ?? 1);

/** Who sits in `section` on a concert by an extra seat (any case, any
 *  spacing): the players a message to that section also reaches. */
export function sectionDoublers(doubles: readonly Pick<DoubleSeat, 'personnelId' | 'section'>[] | undefined, section: string): Set<string> {
  const want = section.trim().toLowerCase();
  return new Set(want ? (doubles ?? []).filter(d => d.section?.trim().toLowerCase() === want).map(d => d.personnelId) : []);
}

/** The next `n` for this person: one past every n they have held. */
export function nextDoubleN(doubles: DoubleSeat[], personnelId: string): number {
  return Math.max(1, ...doubles.filter(d => d.personnelId === personnelId).map(d => d.n)) + 1;
}

export const doublingCents = (lines: ContractLineItem[] | undefined, n: number) =>
  (lines ?? []).find(l => l.id === doubleLineId(n))?.amountCents;

const isCartage = (l: ContractLineItem) => l.type === 'Cartage';
export const cartageCents = (lines: ContractLineItem[] | undefined) =>
  (lines ?? []).filter(isCartage).reduce((s, l) => s + (lineItemTotalCents(l) ?? 0), 0);
/** Cartage can be one typed amount while it is at most one one-time line. */
export const cartageIsOneAmount = (lines: ContractLineItem[] | undefined) => {
  const c = (lines ?? []).filter(isCartage);
  return c.length === 0 || (c.length === 1 && c[0].basis === 'one-time');
};

/** The lines with cartage set to one amount (0 removes it). */
export function withCartage(lines: ContractLineItem[] | undefined, cents: number): ContractLineItem[] {
  const all = lines ?? [];
  const i = all.findIndex(isCartage);
  if (cents <= 0) return all.filter(l => !isCartage(l));
  const line: ContractLineItem = { ...(i >= 0 ? all[i] : { id: 'cartage', type: 'Cartage' }), amountCents: cents, basis: 'one-time' };
  return i >= 0 ? all.map((l, j) => (j === i ? line : l)) : [...all, line];
}

/** The lines with the doubling fee for extra seat `n` set (0 removes it). */
export function withDoubling(lines: ContractLineItem[] | undefined, n: number, section: string, cents: number): ContractLineItem[] {
  const all = lines ?? [];
  const id = doubleLineId(n);
  if (cents <= 0) return all.filter(l => l.id !== id);
  const line: ContractLineItem = { id, type: 'Doubling', label: section, amountCents: cents, basis: 'one-time' };
  return all.some(l => l.id === id) ? all.map(l => (l.id === id ? line : l)) : [...all, line];
}

/**
 * What the first row's Pay shows, in cents: the contract total less each
 * extra seat's doubling fee (on its own row) and, when the tab has a Cartage
 * column, less cartage. Null while the total is unknown.
 */
export function playingFeeCents(
  k: Pick<Contract, 'baseRateCents' | 'baseRateBasis' | 'baseRateQuantity' | 'lineItems'>,
  extraSeats: number[], cartageApart: boolean,
): number | null {
  const total = contractTotalCents(k);
  if (total == null) return null;
  return total
    - extraSeats.reduce((s, n) => s + (doublingCents(k.lineItems, n) ?? 0), 0)
    - (cartageApart ? cartageCents(k.lineItems) : 0);
}
