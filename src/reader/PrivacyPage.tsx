/**
 * The standalone reader's privacy page, at `/privacy` (ReaderApp.tsx), open
 * to anyone, signed in or not. Its words are readerPrivacy.ts, a draft until
 * Grant approves them, and the page says so while they are.
 */
import { ORG } from '../org';
import { DRAFT_NOTE, PRIVACY_APPROVED, privacyText } from './readerPrivacy';

export default function PrivacyPage() {
  return (
    <section aria-labelledby="r-privacy" className="reader-privacy">
      <h2 id="r-privacy">What {ORG.appName} keeps, and where</h2>
      {!PRIVACY_APPROVED && <p role="note" className="reader-draft">{DRAFT_NOTE}</p>}
      {privacyText(ORG.appName, ORG.contactEmail).map(s => (
        <div key={s.heading}>
          <h3>{s.heading}</h3>
          {s.lines.map(l => <p key={l}>{l}</p>)}
        </div>
      ))}
      <p><a href={import.meta.env.BASE_URL}>Back to my music</a></p>
    </section>
  );
}
