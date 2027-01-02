import { Fragment } from 'react';

/**
 * Words with an email address in them (#email-breaks). An address has no space, so a browser splits it in the middle of
 * a name. Here it may turn after "@" and after a dot. A <wbr> is not a character: copying gives the plain address.
 */
export function EmailText({ children }: { children: string | null | undefined }) {
  return <>{(children ?? '').split(/(\S+@\S+)/).map((part, i) => i % 2
    ? part.match(/[^@.]*[@.]+|[^@.]+/g)!.map((bit, n) => <Fragment key={`${i}.${n}`}>{n > 0 && <wbr />}{bit}</Fragment>)
    : part)}</>;
}
