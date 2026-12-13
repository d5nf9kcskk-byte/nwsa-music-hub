/**
 * The form-responses spreadsheet keeps every heading over its own answers.
 *
 *   npx tsx --import ./scripts/vite-defines-shim.mjs src/director/signups/signupsExport.selfcheck.ts
 *
 * A question worded with a comma ("bass, harp, percussion") used to go into
 * the heading row unquoted while every cell was quoted, so a spreadsheet read
 * one extra heading column per comma and every later heading sat over the
 * wrong answer. Both builds' exports are read here with the RFC 4180 rules a
 * spreadsheet uses.
 */
import { responsesToCsv } from './signupsExport.ts';
import type { SignupForm, SignupResponse } from '../types.ts';

let failed = 0;
function check(ok: boolean, msg: string): void {
  if (!ok) { failed++; console.error(`FAIL: ${msg}`); }
}

/** Rows of cells, read as Excel and Sheets read a CSV. */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\r' && text[i + 1] === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; i++; }
    else cell += c;
  }
  row.push(cell);
  rows.push(row);
  return rows;
}

const DOCK = 'Do you need the loading dock (bass, harp, percussion)?';
const form = {
  id: 'f1', title: 'Concert details',
  questions: [
    { id: 'q1', label: DOCK, type: 'text' },
    { id: 'q2', label: 'Friday, Saturday or both?', type: 'text' },
    { id: 'q3', label: 'Say "yes" if you drive', type: 'text' },
  ],
} as unknown as SignupForm;
const response = {
  id: 'r1', formId: 'f1', studentName: 'Rivera, Ana', grade: '11', instrument: 'Harp',
  answersJson: JSON.stringify({ q1: 'Yes, for the harp', q2: 'Both', q3: 'yes' }),
  signature: 'Ana Rivera', submittedAt: Date.UTC(2026, 11, 1, 15), status: 'submitted',
} as unknown as SignupResponse;

const g = globalThis as unknown as { __ORG_PERSONNEL__: boolean };
const personnel = g.__ORG_PERSONNEL__;
for (const build of [false, true]) {
  g.__ORG_PERSONNEL__ = build;
  const name = build ? 'personnel build' : 'school build';
  const [head, row] = parseCsv(responsesToCsv(form, [response]));
  check(head.length === row.length, `${name}: ${head.length} headings over ${row.length} cells`);
  const at = (label: string) => row[head.indexOf(label)];
  check(at(DOCK) === 'Yes, for the harp', `${name}: the dock question is over "${at(DOCK)}"`);
  check(at('Friday, Saturday or both?') === 'Both', `${name}: the days question is over "${at('Friday, Saturday or both?')}"`);
  check(at('Say "yes" if you drive') === 'yes', `${name}: a quoted heading reads back whole`);
  check(at('Status') === 'submitted', `${name}: Status is over "${at('Status')}"`);
}
g.__ORG_PERSONNEL__ = personnel;

if (failed) {
  console.error(`signupsExport.selfcheck: ${failed} failure(s)`);
  process.exit(1);
}
console.log('signupsExport.selfcheck: OK (headings stay over their answers in both builds)');
