/**
 * Hub 2.0 fonts (#hub2-look), self-hosted. Loaded ONLY by a dynamic import
 * from hub2Preview.ts while the preview is on, so a device without it never
 * sees these @font-face rules, let alone the files.
 *
 * Latin (it covers Spanish) plus latin-ext beside every latin file, so a name
 * like Dvořák, Łukasz or Gülşen is set in one font rather than with one
 * letter borrowed from another. These one-weight files declare no
 * unicode-range, so a browser downloads every latin-ext file with the page;
 * a personnel build gives them one (fontRanges in vite.config.ts), and there a
 * page downloads it only when it holds such a letter. Only the weights in use. The .woff2 files are kept OUT of the
 * service-worker precache (globIgnores in vite.config.ts; the latin-ext ones
 * always, the latin ones until the look is on for everyone) and runtime-cached
 * on first use. hub2.selfcheck.ts pins that the first family of every stack in
 * the org config is one loaded here, and that every latin file has its
 * latin-ext twin.
 */
// Studio Bright body: Plus Jakarta Sans, 400 to 800.
import '@fontsource/plus-jakarta-sans/latin-400.css';
import '@fontsource/plus-jakarta-sans/latin-ext-400.css';
import '@fontsource/plus-jakarta-sans/latin-500.css';
import '@fontsource/plus-jakarta-sans/latin-ext-500.css';
import '@fontsource/plus-jakarta-sans/latin-600.css';
import '@fontsource/plus-jakarta-sans/latin-ext-600.css';
import '@fontsource/plus-jakarta-sans/latin-700.css';
import '@fontsource/plus-jakarta-sans/latin-ext-700.css';
import '@fontsource/plus-jakarta-sans/latin-800.css';
import '@fontsource/plus-jakarta-sans/latin-ext-800.css';
// Concert Hall titles: Newsreader 400 / 600.
import '@fontsource/newsreader/latin-400.css';
import '@fontsource/newsreader/latin-ext-400.css';
import '@fontsource/newsreader/latin-600.css';
import '@fontsource/newsreader/latin-ext-600.css';
// Spotlight (concert night): Sora for display, Manrope for body.
import '@fontsource/sora/latin-600.css';
import '@fontsource/sora/latin-ext-600.css';
import '@fontsource/sora/latin-700.css';
import '@fontsource/sora/latin-ext-700.css';
import '@fontsource/manrope/latin-400.css';
import '@fontsource/manrope/latin-ext-400.css';
import '@fontsource/manrope/latin-600.css';
import '@fontsource/manrope/latin-ext-600.css';

// Side effects only: the self-check reads the import lines above as text.
export {};
