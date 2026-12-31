/**
 * The dev server's page for YouTube in the reader (#reader-youtube, youtube-test.html): the window and
 * the search over a stand-in for the page and its bar. In no build. It goes when the reader has its button.
 */
import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../director.css';
import './member.css';
import './readerMotion.css';
import ReaderYouTube, { type YouTubeDoor } from './ReaderYouTube';
import type { VideoPlayer, VideoView } from './youtubePlayer';

const tests = window as unknown as { told: VideoView[]; player: VideoPlayer | null; stopped: number };
tests.told = [];
tests.stopped = 0;

// eslint-disable-next-line react-refresh/only-export-components -- a page of its own, reloaded whole
function Page() {
  const door = useRef<YouTubeDoor>(null);
  const player = useRef<VideoPlayer | null>(null);
  const [view, setView] = useState<VideoView | null>(null);
  const [aside, setAside] = useState(false);
  const [room, setRoom] = useState(0);
  const [page, setPage] = useState(1);
  // As the reader hears its keys: on the window.
  useEffect(() => {
    const turn = (e: KeyboardEvent) => { if (/^(ArrowRight|ArrowDown|PageDown)$/.test(e.key)) setPage(p => p + 1); if (/^(ArrowLeft|ArrowUp|PageUp)$/.test(e.key)) setPage(p => p - 1); };
    window.addEventListener('keydown', turn);
    return () => window.removeEventListener('keydown', turn);
  }, []);
  const open = async (id: string) => { tests.player = player.current = await door.current!.open(id, v => { tests.told.push(v); setView(v); if (v.closed) tests.player = player.current = null; }); };
  return (
    <div className="dir-app dir-member">
      <div className="dir-part-reader" tabIndex={-1} ref={el => el?.focus()}>
        <div className="dir-part-reader-head" style={{ height: 60, flex: 'none', display: 'flex', alignItems: 'center', gap: 8, padding: '0 12px' }}>
          <b id="page">Page {page}</b>
          <button type="button" id="search" onClick={() => door.current!.search()}>Search</button>
          <button type="button" id="open" onClick={() => open('M7lc1UVf-VE')}>Kept video</button>
          <button type="button" id="aside" onClick={() => setAside(!aside)}>{aside ? 'Back' : 'Aside'}</button>
        </div>
        <div style={{ flex: 1, paddingTop: Math.max(0, room - 60), display: 'grid', placeItems: 'center', background: '#8883' }}><div style={{ width: '70%', height: '92%', background: '#fff' }} /></div>
        <div className="dir-part-reader-foot" style={{ height: 64, flex: 'none', display: 'flex', alignItems: 'center', gap: 12, padding: '0 12px' }}>
          <button type="button" id="play" onClick={() => (view?.playing ? player.current?.pause() : player.current?.play())}>{view?.playing ? 'Pause' : 'Play'}</button>
          <button type="button" id="slow" onClick={() => player.current?.tune({ rate: 0.5, semis: 0, cents: 0 })}>Half speed</button>
          <output id="view">{view ? `${view.at.toFixed(1)} of ${view.to.toFixed(0)}${view.trouble ? ` ${view.trouble}` : ''}${view.closed ? ' closed' : ''}` : ''}</output>
        </div>
        <ReaderYouTube ref={door} owner="test-person" piece={{ key: 'mozart-40', title: 'Symphony No. 40', composer: 'Wolfgang Amadeus Mozart' }} aside={aside} onRoom={setRoom} onPlay={() => { tests.stopped++; }} />
      </div>
    </div>
  );
}
createRoot(document.getElementById('root')!).render(<Page />);
