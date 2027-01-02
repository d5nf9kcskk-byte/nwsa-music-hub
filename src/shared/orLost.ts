import { LOST } from './withRetry';

/**
 * Work that stops because the internet went away ends in words, within about 30 seconds (#stalled-uploads).
 *
 * Storage's own `maxUploadRetryTime` cannot do this. It is counted for each request from its start: a slow piece that has
 * been going longer than the limit fails at its first blip, and a connection that went silent is never ended at all.
 *
 * So: nothing has moved for QUIET seconds, and then the internet does not answer for ASK seconds more. Only then is it
 * given up. Slow is not lost, however slow: the internet answers, and the wait goes on. Seconds are counted one at a
 * time, never read off a clock, so a phone that was asleep wakes to a full count and not to a failure.
 *
 * ponytail: a live internet with a dead request waits for the browser or Storage to end it. Add a longest wait if that is ever seen.
 */
const QUIET = 20, ASK = 10;
const second = () => new Promise<void>(r => setTimeout(r, 1000));

/** Any answer counts. Firestore's address and not Storage's: on the upload's own connection this would wait in line behind the upload. */
async function internetAnswers(over: () => boolean): Promise<boolean> {
  let ok = false;
  for (let i = 0; i < ASK && !ok && !over(); i++) {
    void fetch('https://firestore.googleapis.com/', { mode: 'no-cors', cache: 'no-store' }).then(() => { ok = true; }, () => {});
    await second();
  }
  return ok;
}

/** `moved`: anything that changes while the work goes on, such as the bytes sent. `stop`: ends the work once it is given up. */
export function orLost<T>(work: Promise<T>, moved: () => number = () => 0, stop: () => void = () => {}): Promise<T> {
  return new Promise<T>((done, fail) => {
    let over = false;
    work.then(v => { over = true; done(v); }, e => { over = true; fail(e); });
    void (async () => {
      let was = moved(), quiet = 0;
      while (!over) {
        await second();
        if (moved() !== was) { was = moved(); quiet = 0; } else quiet++;
        if (quiet < QUIET || over) continue;
        if (!(await internetAnswers(() => over || moved() !== was)) && !over && moved() === was) {
          fail(Object.assign(new Error('The connection was lost.'), { code: LOST, lost: true }));
          stop();
          return;
        }
        quiet = 0;
      }
    })();
  });
}
