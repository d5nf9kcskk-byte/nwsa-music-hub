import { useLayoutEffect } from 'react';
import { ORG } from '../org';
import { BackLink } from './components/BackLink';
import { EmailText } from '../shared/EmailText';

/** Only a build with YouTube in the reader says so (#reader-youtube). */
declare const __ORG_YOUTUBE__: boolean;

/**
 * "What the Hub keeps about you" (#player-privacy), personnel builds only:
 * MembersGate draws it, signed in or not, at /privacy (PRIVACY_PATH in
 * src/shared/passwordSetupLink.ts). The invitation email and the sign-in
 * screen link here. The school's bundle never loads it.
 *
 * Every sentence must stay TRUE of the Hub as built: what it stores
 * (src/director/types.ts Personnel / PersonnelContact, contracts, payments,
 * the roll, threads, memberRequests, loginEvents, the part store, a player's
 * marks on their parts (markings, docs/reader-markings.md), their own
 * library (library, docs/reader-library.md), the recordings they make in
 * the reader (takeStore.ts, on the device alone), what a YouTube search
 * leaves (functions/src/youtubeSearch.ts), a phone's
 * alerts record in pushSubscriptions, a synced calendar's link in
 * calendarLinks), who may
 * read it (firestore.rules), and what the after-concert cleanup deletes and
 * keeps (scripts/aiso-after-concert.mjs). Change one of those and this page
 * with it. The office's own address comes from the org config.
 */
export default function PlayerPrivacy() {
  // Opened from half way down the sign-in page, it starts at its own top.
  useLayoutEffect(() => { window.scrollTo({ top: 0, behavior: 'instant' }); }, []);
  // History-aware: a person choosing their first password goes back to that page, its one-time link still in it.
  const back = <BackLink fallback="/director" label="Back to the Hub" />;
  return (
    <div className="pub-app">
      <main className="pub-content">
        <div className="pub-page">
          {back}
          <h1 className="pub-h1">What the Hub keeps about you</h1>
          <div className="pub-card" style={{ lineHeight: 1.55 }}>
            <p style={{ marginTop: 0 }}>
              The {ORG.appName} is where the {ORG.orgFullName} keeps its players' calls, music, contracts and pay.
              This page says what it keeps about you, who sees it, and for how long.
            </p>

            <h2 className="pub-section-title">What it keeps</h2>
            <ul>
              <li>Your name, the name you go by and how to say it, your instrument, your section and your chair.</li>
              <li>Your email, phone and mailing address, and an emergency contact if you give us one.</li>
              <li>How and where you are paid, whether we have your W-9, and your union local if you have one. The Hub never asks for your tax number or a bank account number. Please do not type them into it.</li>
              <li>Your contracts and the payments made to you.</li>
              <li>Which calls you came to.</li>
              <li>Notes the office keeps to help book you.</li>
              <li>Your messages with the office, the requests you send us (such as a sick notice, sheet music, a problem with the app, or something else), and a record of the emails we send you.</li>
              <li>When you report a problem with the app: the page you name, what you write, and, if you give them, a screenshot, whether it is stopping you, when it happened, whether it happened before, and anything else you add. The app adds its own version number, your browser and its version, your screen size, and whether you opened the Hub from your Home Screen.</li>
              <li>The time of each sign-in.</li>
              <li>A history of changes: each time you or the office adds, changes or deletes something in the Hub, or opens, prints, saves or shares something in it, the Hub keeps who did it, when, and what it said before and after. For your contact details it keeps only your email and phone. For your address, your emergency contact and how you are paid, it keeps only that they changed. It never keeps the words of a message or a request, or your private marks.</li>
              <li>The parts you open. They are saved on your own phone so they open with no signal. Signing out deletes them from the phone. Your phone also keeps the day and time you last opened each part, so it can tell you when a part has changed since. That stays on your phone, and signing out deletes it.</li>
              <li>Each time you open a part: which part, when, and the kind of device and browser it was opened on (for example "iPad, Safari 18"), so we can help when a part will not open.</li>
              <li>The marks you write on your parts, the names you give your layers, and which part and page each mark is on. They are kept with your record, not only on your phone, so they come back on any phone or tablet you sign in on. A mark you erase stays stored, hidden, for at least 30 days, so that your devices agree it is gone. A layer you delete stays stored, hidden, so that you can put it back.</li>
              <li>The pictures you put on your parts: a piece of a page you cut out as a snippet, or a photo from your camera or photo library. Each is made smaller on your phone or tablet first, then stored with your marks, and saved on your phone so it opens with no signal. Signing out deletes it from the phone. Add only a picture you may keep a copy of.</li>
              <li>The music you add to your own library, with the title, composer and tags you give it, and the setlists you make. Add only music you may keep a copy of. A piece you open is saved on your phone like a part, and signing out deletes it from the phone.</li>
              <li>If you lead page turns on a part: your name, the page you are on and when you turned to it. It is deleted when you stop leading or close the part. One left behind, by a phone that closed without a word, is offered to nobody after two hours and is deleted by a cleanup after a concert.</li>
              <li>The recordings you add to a piece: an audio file, with the name you give it. For a YouTube video, the Hub keeps only which video it is and your name for it. Add only a recording you may keep a copy of. One you add or play is saved on your phone, and signing out deletes it from the phone. If the orchestra shares an audio recording with your part, playing it saves a copy on your phone the same way.</li>
              <li>Recordings you make in the reader are kept only on this device. Nobody else can play one unless you share it. Signing out deletes them, after a warning. Please record only your own playing.</li>
              <li>How you set up the reader: your pens, colors, stamps and reader settings. They are kept with your sign-in, so the reader looks the same on every phone or tablet you use, and only you see them. They are deleted by the first cleanup after your sign-in is removed.</li>
              <li>The tuner listens through your microphone only while it is open. The sound is not recorded and never leaves your phone or tablet.</li>
              <li>If you turn on alerts on your phone, the address the Hub uses to reach that phone, so a new announcement, or a same-day change to one of your calls, can buzz it. Turning alerts off, or signing out on that phone, deletes it. If the phone has no signal then, it is deleted the next time the Hub opens.</li>
              <li>If you sync the calendar to your own: a private link made for you, kept with your email address. The calendar app you choose reads rehearsals and concerts through it, never your contract, your pay or your contact details. Anyone who has the link can read that calendar, and you can replace it at any time, which stops the old one.</li>
            </ul>

            <h2 className="pub-section-title">Who sees it</h2>
            <ul>
              <li>The office staff who book and pay players, and the executive director. The office also keeps the roster in its own spreadsheet, which the Hub keeps up to date.</li>
              <li>You, when you sign in: your own calls, parts, contracts, payments and messages, and your email, phone, mailing address and how you are paid, which you can change yourself under My profile. Other players do not see your record.</li>
              <li>A section's principal on a concert sees, for that concert, the names and chairs of the players in their section and who plays each of the section's parts. They can choose who plays each part. Nothing else of your record is shown to them, and the office sees every change.</li>
              <li>The conductor of a rehearsal sees, for that rehearsal, the names, instruments and chairs of the players called to it. A conductor who signs in as a player sees nothing else of your record.</li>
              <li>Only the Hub's owner sees the list of sign-in times, the history of changes and the record of parts opened.</li>
              <li>Your requests and problem reports, and any screenshot you add, are seen only by you and the office staff who answer them. When you send a sick notice the office is also emailed your name and which rehearsal or concert it is for, never what you wrote.</li>
              <li>Your marks on your parts are shown only to you. The office's screens do not show them.</li>
              <li>Only these people can send marks to a part for others to see: the office staff who can open the parts, the conductor among them, to any part; a section's principal, to the parts of their own section; and the concertmaster, to every string part.</li>
              <li>If you lead a section and send marks to one of its parts, those marks are shown, with your name and when you sent them, to everyone in the section who has that part and to the office staff who can open it. On a string part the concertmaster sees them too. Other players do not see them. The office can remove them.</li>
              <li>If you lead page turns on a part, the other players who have been given that part, and the office staff who can open it, can see your name, the page you are on and when you turned to it. Nobody sees who follows. On a piece of your own library, only you see it.</li>
              <li>Your library is shown only to you. The office's screens do not show it. If you send a piece to another player, they get a copy with your name on it, and your marks only if you choose to send them.</li>
              <li>The pictures you put on your parts are shown only to you, like your marks. They are never sent to your section. If you send a piece of your own library with your marks, the pictures on those marks go with it, as the other player's own copy.</li>
              <li>Only you can play your recordings or see their names. The office's screens do not show them, and they are never sent along when you send a piece to another player. The one exception is a recording that the Hub's owner, an admin or the librarian added and chose to share: the players who have the parts it was shared with see its name and can play it, until the sharing stops. A copy already on a phone is deleted the next time Recordings is opened there with internet.</li>
            </ul>

            <h2 className="pub-section-title">How long we keep it</h2>
            <ul>
              <li>After each concert we run a cleanup. It deletes every player's emergency contact and, once they are paid, how and where they are paid, messages from before that concert, requests from before it once they are answered and their call is over (with any screenshot sent with them), messages sent through the website's Contact form up to that concert, the record of emails sent, and who came to calls that are over.</li>
              <li>Contracts and payments stay in the Hub until that year's 1099 tax forms are filed, and so does your mailing address. Before each cleanup we save a copy of the contracts, payments, attendance and roster, and keep that copy for four years, for taxes.</li>
              <li>The history of changes stays after that cleanup, so that the Hub's owner can find where a mistake began: for example, who marked you at a rehearsal, and when. Each line of that history is deleted after 400 days. When you leave the roster, the next cleanup deletes the lines about your roster record, your contact details and your sign-in, and the lines of what you did.</li>
              <li>When you stop playing with us, we mark you inactive. Your synced calendar stops then. The next cleanup removes your sign-in, your calendar link and your sign-in times and the record of what you did in the Hub, and your roster record too unless a contract or payment of yours must still be kept for taxes.</li>
              <li>Your marks on your parts stay while you are on the roster. After your roster record is deleted they are kept for up to 400 days from the last one you wrote, in case you play with us again, and then deleted. The pictures you put on your parts go with them. Until then a picture stays stored, even one you erased or one on a piece you deleted. Marks you sent to your section stay with the part.</li>
              <li>Your library stays while you are on the roster. A piece you delete is deleted at once, with your marks on it. After your roster record is deleted, what is left of your library is kept for up to 400 days from the last change you made to it, and then deleted.</li>
              <li>A recording is deleted at once when you delete it, or when you delete the piece of your own library it is with. Otherwise it is kept and deleted with your library.</li>
              <li>The rest stays while you are on the roster.</li>
            </ul>

            {__ORG_YOUTUBE__ && (
              <>
                <h2 className="pub-section-title">YouTube videos</h2>
                <p>The reader can find and play videos from YouTube. It does this with YouTube API Services, which belong to Google. Nothing goes to YouTube until you agree to it in the reader and then search or open a video.</p>
                <p>When you search, the Hub sends your words to YouTube without your name. It keeps the list of videos that comes back, so that for the next day another player who looks for the same piece gets it at once. It does not keep who searched for it. It counts how many searches each person makes in a day, because YouTube allows the whole orchestra 100. The lists and the counts are deleted within about a week.</p>
                <p>When you see the pictures beside the videos or play one, they come to your phone or tablet straight from YouTube. YouTube then learns your internet address, which video it is, the kind of device and browser you have, and that you are using the Hub. It may save cookies or similar information on your device and show its own ads. The Hub never tells YouTube your name or your email. What YouTube does with what it learns is in the <a href="https://policies.google.com/privacy" target="_blank" rel="noopener noreferrer">Google Privacy Policy</a>. The <a href="https://www.youtube.com/t/terms" target="_blank" rel="noopener noreferrer">YouTube Terms of Service</a> apply to the videos.</p>
              </>
            )}

            <h2 className="pub-section-title">We do not sell or share it</h2>
            <p>
              The Hub does not sell your information or share it with anyone outside the office. {__ORG_YOUTUBE__ && 'The one exception is what YouTube learns if you use it in the reader, described above. '}It is stored with
              Google, which runs the Hub's servers. Our emails go out through an email service, and phone alerts
              through Google and your phone's own alert service.
            </p>

            <h2 className="pub-section-title">Questions</h2>
            <p style={{ marginBottom: 0 }}>
              To ask what we hold about you, or to have something corrected or removed, write to the office
              at <a href={`mailto:${ORG.contactEmail}`}><EmailText>{ORG.contactEmail}</EmailText></a>.
            </p>
          </div>
          <div style={{ display: 'grid', justifyContent: 'center', marginTop: 16 }}>{back}</div>
        </div>
      </main>
    </div>
  );
}
