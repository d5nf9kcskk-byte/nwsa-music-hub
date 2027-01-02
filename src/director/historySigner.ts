/**
 * Who is signed in, for the history's note (#history). Its own file, with no
 * imports: firebaseAuth.ts fills it in, historyStamp.ts reads it, and the
 * public pages' bundle carries neither Auth nor a second copy of anything.
 */
type Me = { uid: string; email: string | null } | null | undefined;
let who: () => Me = () => null;
export const signAs = (f: () => Me) => { who = f; };
export const signer = (): Me => who();
