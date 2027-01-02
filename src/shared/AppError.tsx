import { useRouteError } from 'react-router';
import { Music } from 'lucide-react';
import type { CSSProperties } from 'react';
import { ORG } from '../org';
import { onStaffShell } from './staffShell';
import { EmailText } from './EmailText';

declare const __ORG_PERSONNEL__: boolean;

/**
 * Personnel builds: the crash card in the org's own palette, in the theme the
 * page was in (it used to be hard-coded light with teal buttons). Only ever
 * called inside an `__ORG_PERSONNEL__` branch, so the school's build drops it.
 */
function crashLook() {
  const dark = crashDark();
  const pal = ORG.hub2?.[dark ? 'dark' : 'light'];
  const bg = pal?.bg ?? (dark ? '#0f1420' : '#f6f7f9');
  const ink = pal?.ink ?? (dark ? '#f4f6fa' : '#18212f');
  const muted = pal?.muted ?? (dark ? '#a9b1c0' : '#5a6273');
  const accent = pal?.accent ?? ink;
  const fill = pal?.accentFill ?? accent;
  const page: CSSProperties = {
    minHeight: '100dvh', display: 'flex', flexDirection: 'column',
    alignItems: 'center', justifyContent: 'center', gap: 14,
    padding: 24, textAlign: 'center', background: bg, color: ink, colorScheme: dark ? 'dark' : 'light',
    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
  };
  return { page, muted, accent, fill };
}

/**
 * Which theme the crashed page was in. The public site's switch is
 * `data-pub-theme` on <html>; a staff page has its own, `data-dir-theme` on
 * `.dir-app` (the player page's too). This card replaces the staff shell, so
 * that element may be gone already: then the staff side's stored choice
 * (`dir.theme` in DirectorApp.tsx), with Automatic following the device.
 */
function crashDark(): boolean {
  if (!onStaffShell()) return document.documentElement.getAttribute('data-pub-theme') === 'dark';
  const shell = document.querySelector('.dir-app');
  if (shell) return shell.getAttribute('data-dir-theme') === 'dark';
  let choice: string | null = null;
  try { choice = localStorage.getItem('dir.theme'); } catch { /* private mode: Automatic */ }
  return choice === 'dark' || (choice !== 'light' && !!window.matchMedia?.('(prefers-color-scheme: dark)').matches);
}

/**
 * Route-level error boundary: a render crash shows a recoverable card instead
 * of unmounting the whole app to a white screen. Styled inline on purpose —
 * it must render even if a stylesheet failed to load.
 */
export function AppError() {
  const error = useRouteError();
  const message = error instanceof Error ? error.message : String(error ?? 'Unknown error');
  return (
    <div style={__ORG_PERSONNEL__ ? crashLook().page : {
      minHeight: '100dvh', display: 'flex', flexDirection: 'column',
      alignItems: 'center', justifyContent: 'center', gap: 14,
      padding: 24, textAlign: 'center', background: '#f6f7f9', color: '#18212f',
      fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
    }}>
      {__ORG_PERSONNEL__ ? <Music size={40} aria-hidden="true" color={crashLook().accent} /> : <div style={{ fontSize: 44 }}>🎻</div>}
      <h1 style={{ fontSize: 20, margin: 0 }}>{__ORG_PERSONNEL__ ? 'This page could not open' : 'Something went wrong'}</h1>
      <p style={__ORG_PERSONNEL__ ? { margin: 0, fontSize: 14, color: crashLook().muted, maxWidth: 420 } : { margin: 0, fontSize: 14, color: '#6b7686', maxWidth: 420 }}>
        {__ORG_PERSONNEL__
          ? 'Try Reload. If you are offline, the page may not open until you are back online. If it keeps happening, email '
          : 'The page hit an unexpected error. Reloading usually fixes it. If it keeps happening, email '}
        {__ORG_PERSONNEL__ ? <a href={`mailto:${ORG.contactEmail}`} style={{ color: crashLook().accent, fontWeight: 700 }}><EmailText>{ORG.contactEmail}</EmailText></a> : ORG.contactEmail} with what you tapped.
      </p>
      <details style={__ORG_PERSONNEL__ ? { fontSize: 12, color: crashLook().muted, maxWidth: 420, overflowWrap: 'anywhere' } : { fontSize: 12, color: '#6b7686', maxWidth: 420, overflowWrap: 'anywhere' }}>
        <summary>Technical details</summary>
        {message}
      </details>
      {/* Personnel builds (a player has no menu to get back with): Home, the
          player's own page (or the Admin Panel), beside Reload. A ternary on
          the existing child, so the school's build folds to its own button. */}
      {__ORG_PERSONNEL__ ? (
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
          <a
            href={`${import.meta.env.BASE_URL}director`}
            style={{
              padding: '10px 22px', borderRadius: 10, border: `1px solid ${crashLook().accent}`, cursor: 'pointer',
              background: 'transparent', color: crashLook().accent, fontSize: 15, fontWeight: 700, textDecoration: 'none',
            }}
          >
            Home
          </a>
          <button
            onClick={() => window.location.reload()}
            style={{
              padding: '10px 22px', borderRadius: 10, border: 'none', cursor: 'pointer',
              background: crashLook().fill, color: '#fff', fontSize: 15, fontWeight: 700,
            }}
          >
            Reload
          </button>
        </div>
      ) : (
        <button
          onClick={() => window.location.reload()}
          style={{
            padding: '10px 22px', borderRadius: 10, border: 'none', cursor: 'pointer',
            background: '#0d7e8e', color: '#fff', fontSize: 15, fontWeight: 700,
          }}
        >
          Reload
        </button>
      )}
    </div>
  );
}
