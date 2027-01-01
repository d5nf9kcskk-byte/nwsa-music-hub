import './scrollMark.css';

/** The red mark at the left edge of a page that scrolled (#reader-scroll-first): where what they had read ended. It lies in the page's
 *  own box, so it goes with the page. `at`: how far down the page, 0 to 1; `left`: how far
 *  across what is in sight begins. A new one each time (`key`), nothing to press. */
export default function ScrollMark({ at, left = 0 }: { at: number | null; left?: number }) {
  return at === null ? null : <i className="dir-part-reader-scrollmark" aria-hidden style={{ top: `${at * 100}%`, left: `${left * 100}%` }} />;
}
