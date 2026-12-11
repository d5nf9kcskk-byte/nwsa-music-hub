// Explicit .ts extensions: equipment.selfcheck.ts and the personnel org's
// Cloud Functions load this under Node's type-stripping loader, which cannot
// resolve an extensionless relative import. Keep it free of React and the org
// config for the same reason.
import { scoreOrderRank } from '../director/scoreOrder.ts';
import type { EventEquipment, EquipmentTally } from '../director/types.ts';

/**
 * What a concert needs on stage, counted from who plays it and what they play
 * (#equipment-auto). Grant's rules, 2026-12-11:
 *
 *   Chairs  one per player, except basses (they stand or sit on their own
 *           stools). Percussion, harp and keyboard each get one. The
 *           conductor gets none: the podium checkbox covers the podium.
 *   Stands  strings share, one per two players, rounded up per section
 *           (7 violas = 4). Winds, brass, harp and keyboard one each.
 *           Percussion gets one per STATION on the program's percussion list
 *           (timpani, mallets, battery), never one per percussionist.
 *   Typed   a number typed on the event replaces the automatic one and stops
 *           following the roster until "Back to automatic" clears it. So a
 *           typed value is simply a stored one, and an automatic value is
 *           never stored: the event carries no flag to drift.
 *   Percussion  the union of every program piece's own percussion list, each
 *           line naming the pieces that use it. A piece that lists none and
 *           whose instrumentation does not rule percussion out is FLAGGED,
 *           here and on the public page. Nothing is guessed.
 *
 * A voice, an instrument the score-order table cannot place, or a person with
 * none (podium, staff) is not counted, and the count says how many it left
 * out rather than seating them anywhere.
 */

/** Anything with an instrument and a section: a student or a contracted player. */
export interface Seatable { instrument?: string; section?: string }

const BASS = 430; // scoreOrderRank's string bass

export function rosterTally(people: Seatable[]): EquipmentTally {
  let players = 0, chairs = 0, stands = 0, uncounted = 0;
  const desks = new Map<string, number>();
  for (const p of people) {
    const rank = scoreOrderRank(p.instrument?.trim() || p.section?.trim());
    if (rank >= 500) { uncounted++; continue; }
    players++;
    if (rank !== BASS) chairs++;
    if (rank >= 400) {
      const section = (p.section?.trim() || p.instrument?.trim() || '').toLowerCase();
      desks.set(section, (desks.get(section) ?? 0) + 1);
    } else if (rank < 200 || rank >= 300) stands++;
    // 200-299 is percussion: its stands come from the stations, below.
  }
  for (const n of desks.values()) stands += Math.ceil(n / 2);
  return { players, chairs, stands, ...(uncounted ? { uncounted } : {}) };
}

/** A program piece, as far as equipment cares. */
export interface ProgramPiece { title: string; percussion?: string; instrumentation?: string; tacet?: boolean }

export interface PercussionPlan {
  /** "Snare drum: Finlandia, Pines of Rome", in program order. */
  lines: string[];
  /** Titles of pieces whose percussion nobody has listed yet. */
  unlisted: string[];
}

/** Daniels' shorthand names percussion when it says tmp, timp, perc or drums. */
/**
 * One instrument however a list spells it: parenthetical dropped, case
 * ignored, and each word made singular, so "Suspended cymbal" and "Suspended
 * cymbals" are one line. A word ending ss, us or is keeps its s (bass, ...).
 */
export function instrumentKey(item: string): string {
  const bare = item.replace(/\([^)]*\)/g, '').trim().toLowerCase() || item.trim().toLowerCase();
  return bare.split(/\s+/).map(w => (w.length > 3 && /s$/.test(w) && !/(ss|us|is)$/.test(w) ? w.slice(0, -1) : w)).join(' ');
}

const SCORED_PERC = /\b(tmp|timp|timpani|perc|percussion|drums?)\b/i;

export function percussionPlan(pieces: ProgramPiece[]): PercussionPlan {
  const byKey = new Map<string, { name: string; titles: string[] }>();
  const unlisted: string[] = [];
  for (const piece of pieces) {
    if (piece.tacet) continue;
    const items = (piece.percussion ?? '').split(/[,;]/).map(s => s.trim()).filter(Boolean);
    if (!items.length) {
      const instr = piece.instrumentation?.trim();
      if (!instr || SCORED_PERC.test(instr)) unlisted.push(piece.title);
      continue;
    }
    for (const item of items) {
      const key = instrumentKey(item);
      const entry = byKey.get(key) ?? { name: item.charAt(0).toUpperCase() + item.slice(1), titles: [] };
      if (!entry.titles.includes(piece.title)) entry.titles.push(piece.title);
      byKey.set(key, entry);
    }
  }
  return { lines: [...byKey.values()].map(e => `${e.name}: ${e.titles.join(', ')}`), unlisted };
}

const MALLETS = /xylo|glock|marimba|vibra|crotale|chime|tubular|bells|mallet/i;
/** Hung or shaken, not played from a keyboard: a mark tree ("mark chimes"),
 *  wind chimes, sleigh bells, cowbell, bell tree. Battery, whatever the word. */
const NOT_MALLETS = /mark|wind\s*chime|sleigh|cow\s*bell|bell\s*tree/i;

/** Percussion stations a list needs: timpani, mallets, battery (everything else). */
export function percussionStations(lines: string[]): number {
  const stations = new Set<string>();
  for (const line of lines) {
    const name = line.split(':')[0];
    if (!name.trim()) continue;
    stations.add(/timp/i.test(name) ? 'timpani' : MALLETS.test(name) && !NOT_MALLETS.test(name) ? 'mallets' : 'battery');
  }
  return stations.size;
}

export interface ShownEquipment {
  chairs?: number;
  stands?: number;
  podium: boolean;
  percussion: string[];
  /** Pieces flagged as having no percussion list (only while percussion is automatic). */
  unlisted: string[];
  /** Which values were counted rather than typed. */
  auto: { chairs: boolean; stands: boolean; percussion: boolean };
}

/**
 * The ONE answer to what a concert's equipment reads, for the Edit Event form
 * and the public page alike: a typed value where there is one, else the count.
 * With no players counted there is no automatic chair or stand number at all.
 */
export function shownEquipment(stored: EventEquipment | undefined, tally: EquipmentTally | undefined, plan: PercussionPlan): ShownEquipment {
  const typedPerc = (stored?.percussion ?? []).map(s => s.trim()).filter(Boolean);
  const percussion = typedPerc.length ? typedPerc : plan.lines;
  const counted = tally && tally.players > 0 ? tally : undefined;
  const chairs = stored?.chairs ?? counted?.chairs;
  const stands = stored?.stands ?? (counted ? counted.stands + percussionStations(percussion) : undefined);
  return {
    chairs, stands,
    podium: !!stored?.podium,
    percussion,
    unlisted: typedPerc.length ? [] : plan.unlisted,
    auto: {
      chairs: stored?.chairs == null && chairs != null,
      stands: stored?.stands == null && stands != null,
      percussion: !typedPerc.length && percussion.length > 0,
    },
  };
}

/** "from 42 players" plus what was left out, for the form's hint. */
export function tallyBasis(t: EquipmentTally): string {
  const base = `from ${t.players} player${t.players === 1 ? '' : 's'}`;
  return t.uncounted ? `${base} (${t.uncounted} with no instrument we can seat not counted)` : base;
}
