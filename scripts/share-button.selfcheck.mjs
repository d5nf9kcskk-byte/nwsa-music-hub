// Share this page (#share): every public page carries the share control,
// because the public layout's header renders it. Source text check.
import { readFileSync } from 'node:fs';
const layout = readFileSync('src/public/PublicLayout.tsx', 'utf8');
const btn = readFileSync('src/shared/ShareButton.tsx', 'utf8');
const fail = (m) => { console.error('share-button selfcheck: ' + m); process.exit(1); };
if (!/<ShareButton[^>]*\/>/.test(layout.split('<header className="pub-header">')[1]?.split('</header>')[0] ?? '')) fail('PublicLayout header must render <ShareButton />');
if (!/export function ShareButton\(\{ url, title, compact/.test(btn)) fail('ShareButton signature changed');
if (/window\.open|createObjectURL/.test(btn)) fail('no window.open or blob in ShareButton (WebKit 290847)');
console.log('share-button selfcheck: OK');
