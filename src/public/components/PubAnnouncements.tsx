import { useState } from 'react';
import { Pin, Megaphone, ChevronDown, ChevronUp, Paperclip } from 'lucide-react';
import { Link } from 'react-router';
import { ensembleColor, ensembleDisplayName } from '../../director/utils';
import type { Announcement, Ensemble } from '../../director/types';
import { NotesText } from './NotesText';
import { ClampedText } from '../../shared/ClampedText';
import { tIn, useLang } from '../../shared/i18n';
import { onStaffShell } from '../../shared/staffShell';
import { fmtPostedDate } from '../../shared/dates';
import { linkAttrs } from '../../shared/richTextParse';
import { LinkChips } from './LinkChips';
import { useMinuteTick } from '../../director/hooks/useAnnouncements';
import { forSections } from '../../shared/postAudience';
import { announcementPictures, announcementDownloads } from '../../shared/announcementMedia';

/** A post counts as new for this long after it went up. */
const NEW_FOR_MS = 3 * 24 * 60 * 60 * 1000;

// Build-time literal (vite.config.ts `define`), as in DirectorApp.tsx.
declare const __ORG_PERSONNEL__: boolean;

/** KB under a megabyte, MB above — a families-facing size, not a byte count. */
function fileSize(bytes: number): string {
  if (!bytes) return '';
  return bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

interface Props {
  items: Announcement[];
  ensembleMap: Record<string, Ensemble>;
  /** When false, the ensemble tag is hidden (already on that ensemble's page). */
  showEnsembleTag?: boolean;
  title?: string;
  /** Home pages: show this many, the rest behind a "Show N more" toggle, and
   *  clamp long bodies to a few lines with "Read more". */
  collapseAfter?: number;
}

/** Public announcement list. Renders nothing when there are no items. */
export function PubAnnouncements({ items, ensembleMap, showEnsembleTag = true, title = 'Announcements', collapseAfter }: Props) {
  // Re-render when the EN/ES toggle flips (chrome strings only). The
  // director's announcement preview renders this too, and the staff shells
  // stay English (#staff-english).
  const deviceLang = useLang();
  const lang = onStaffShell() ? 'en' : deviceLang;
  const t = (key: string, params?: Record<string, string | number>) => tIn(lang, key, params);
  const [expanded, setExpanded] = useState(false);
  const now = useMinuteTick();
  if (items.length === 0) return null;
  const hidden = collapseAfter != null && !expanded ? Math.max(0, items.length - collapseAfter) : 0;
  const shown = hidden ? items.slice(0, collapseAfter) : items;
  const canCollapse = collapseAfter != null && items.length > collapseAfter;
  return (
    <>
      {title && <h2 className="pub-section-title"><Megaphone size={14} style={{ verticalAlign: '-2px', marginRight: 5 }} />{title === 'Announcements' ? t('nav.announcements') : title}</h2>}
      {shown.map(a => {
        const ens = a.ensembleId ? ensembleMap[a.ensembleId] : undefined;
        const showTitle = a.title;
        const showBody = a.body;
        // A picture attached in either field renders as a picture; only a
        // genuine non-image file gets the download row.
        const pictures = announcementPictures(a);
        const downloads = announcementDownloads(a);
        // A scheduled post is "posted" when it published, not when drafted.
        const posted = new Date(a.publishAt ?? a.createdAt);
        const isNew = now - posted.getTime() < NEW_FOR_MS;
        return (
          // A personnel org's search lands on one post by this id (#player-search).
          <div key={a.id} {...(__ORG_PERSONNEL__ ? { id: `ann-${a.id}` } : {})} className={`pub-announce ${a.pinned ? 'pinned' : ''} ${a.priority === 'important' ? 'pub-announce-important' : ''} ${a.priority === 'urgent' ? 'pub-announce-urgent' : ''}`}>
            <div className="pub-announce-head">
              {a.pinned && <Pin size={13} className="pub-announce-pin" />}
              <span className="pub-announce-title">{showTitle}</span>
              {a.priority === 'urgent' && <span className="pub-announce-priority urgent">🚨 {t('announce.urgent')}</span>}
              {a.priority === 'important' && <span className="pub-announce-priority important">{t('announce.important')}</span>}
              {isNew && <span className="pub-announce-priority new">{t('announce.new')}</span>}
              {showEnsembleTag && ens && (
                <Link to={`/ensemble/${ens.id}`} className="pub-announce-tag" style={{ background: ensembleColor(ens) }}>
                  {ensembleDisplayName(ens)}
                </Link>
              )}
              {/* A personnel org's post may be for some sections (#announce-push): it says which. */}
              {__ORG_PERSONNEL__ && forSections(a) ? (
                <span className="pub-announce-tag pub-announce-tag-all">{forSections(a)}</span>
              ) : __ORG_PERSONNEL__ ? null : showEnsembleTag && a.ensembleId === null && (
                <span className="pub-announce-tag pub-announce-tag-all">{t('announce.all')}</span>
              )}
            </div>
            {showBody && (collapseAfter != null
              ? <ClampedText className="pub-announce-body" moreLabel={t('announce.readMore')} lessLabel={t('announce.showLess')}><NotesText text={showBody} /></ClampedText>
              : <div className="pub-announce-body"><NotesText text={showBody} /></div>)}
            {pictures.length ? (
              <div className="pub-announce-images">
                {pictures.map((img, i) => (
                  // Full size on the page, and the original a tap away — a
                  // flyer or a screenshot of audition times has to be
                  // readable on a phone without downloading anything.
                  <a key={`${img.url}-${i}`} {...linkAttrs(img.url)} className="pub-announce-image-link">
                    <img src={img.url} alt={img.name} className="pub-announce-image" loading="lazy" />
                  </a>
                ))}
              </div>
            ) : null}
            {downloads.length ? (
              <div className="pub-announce-files">
                {downloads.map((f, i) => (
                  <a key={`${f.url}-${i}`} {...linkAttrs(f.url)} className="pub-announce-file">
                    <Paperclip size={12} />
                    <span className="pub-announce-file-name">{f.name}</span>
                    <span className="pub-announce-file-size">{fileSize(f.size)}</span>
                  </a>
                ))}
              </div>
            ) : null}
            <LinkChips links={a.links} />
            <div className="pub-announce-date">{fmtPostedDate(posted, new Date(now))}</div>
          </div>
        );
      })}
      {canCollapse && (
        <button type="button" className="clamped-text-toggle pub-announce-more" onClick={() => setExpanded(e => !e)} aria-expanded={expanded}>
          {expanded
            ? <><ChevronUp size={14} /> {t('announce.showFewer')}</>
            : <><ChevronDown size={14} /> {t('announce.showMore', { n: hidden })}</>}
        </button>
      )}
    </>
  );
}
