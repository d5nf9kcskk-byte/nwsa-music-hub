/**
 * History's two triggers (#history, history.ts): every document one or two
 * collections deep. Deeper is only a person's own marks, which are not
 * history (src/shared/history.ts IGNORED). 1st gen like every function here:
 * no new Google API or permission.
 */
import { firestore } from 'firebase-functions/v1';
import { getFirestore } from 'firebase-admin/firestore';
import ORG from '../../config/orgs/nwsa.json' with { type: 'json' };
import { record, stampWrites } from './history.ts';

// Loaded after initializeApp (personnelIndex.ts re-exports index.ts first).
if (!stampWrites(getFirestore())) console.error('history: the functions\' own saves carry no name');

const on = (path: string) => firestore.document(path).onWrite((change, ctx) => record(getFirestore(), change, ctx, ORG.timezone));
export const historyTop = on('{col}/{id}');
export const historySub = on('{col}/{id}/{sub}/{sid}');
