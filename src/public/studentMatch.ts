/**
 * Finding a student by the name somebody types: My Schedule's own rule (#3),
 * moved out of PublicLookup.tsx so Ask's "Who is asking?" uses the same one.
 * It imports nothing at run time: a shared module named here moves into the
 * main file of every build, AISO's too, which has no student lookup.
 */
import type { Student } from '../director/types';

/** Diacritic-stripped lowercase for forgiving matching (#3): José → jose. */
export function fold(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/** Common nickname → formal-name stems (#3). Both directions are checked. */
const NICKNAMES: Record<string, string[]> = {
  alex: ['alejandro', 'alejandra', 'alexander', 'alexandra', 'alexis'],
  tony: ['antonio', 'anthony'], toni: ['antonia'],
  pepe: ['jose'], pancho: ['francisco'], paco: ['francisco'],
  memo: ['guillermo'], lupe: ['guadalupe'], chuy: ['jesus'],
  mike: ['michael', 'miguel'], nick: ['nicholas', 'nicolas'],
  liz: ['elizabeth'], beth: ['elizabeth'], eli: ['elizabeth', 'elias', 'elijah'],
  kate: ['katherine', 'catherine'], katie: ['katherine', 'catherine'],
  sofi: ['sofia'], gabi: ['gabriela', 'gabriella'], gabe: ['gabriel'],
  dani: ['daniel', 'daniela'], danny: ['daniel'],
  javi: ['javier'], rafa: ['rafael'], nacho: ['ignacio'],
  will: ['william'], billy: ['william'], bill: ['william'],
  jen: ['jennifer'], jenny: ['jennifer'], jess: ['jessica'],
  sam: ['samuel', 'samantha'], matt: ['matthew', 'mateo'],
  chris: ['christopher', 'christian', 'cristian', 'christina', 'cristina'],
};

export function matchesQuery(s: Student, q: string): boolean {
  if (!q) return true;
  const hay = fold(s.name) + ' ' + fold(s.preferredName ?? '');
  if (hay.includes(q)) return true;
  const stems = NICKNAMES[q] ?? [];
  if (stems.some(st => hay.includes(st))) return true;
  for (const [nick, formals] of Object.entries(NICKNAMES)) {
    if (formals.some(f => f.startsWith(q))) {
      if (hay.includes(nick)) return true;
    }
  }
  return false;
}
