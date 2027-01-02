import { ensembleColor, ensembleDisplayName } from '../../director/utils';
import type { Ensemble, Student } from '../../director/types';
import { t, useLang } from '../../shared/i18n';

/** The "Is this you?" card (#3), which prevents the two-Sofias problem. My
 *  Schedule shows it over the page; Ask (#ask) shows it inside the search. */
export function IsThisYou({ student, ensembles, asParent, yes, onYes, onNo }: {
  student: Student;
  ensembles: Ensemble[];
  asParent: boolean;
  /** What the yes button says it will do. */
  yes: string;
  onYes: () => void;
  onNo: () => void;
}) {
  useLang();
  return (
    <div className="pub-confirm-card">
      <div className="pub-confirm-title">{asParent ? t('lookup.isThisYourStudent') : t('lookup.isThisYou')}</div>
      <div className="pub-confirm-name">{student.name}</div>
      <div className="pub-confirm-detail">
        {[student.instrument, student.grade].filter(Boolean).join('\u00a0· ')}
      </div>
      <div className="pub-tag-row" style={{ justifyContent: 'center', marginTop: 8 }}>
        {(student.ensembleIds ?? []).map(id => {
          const e = ensembles.find(x => x.id === id);
          return e ? <span key={id} className="pub-ens-tag" style={{ background: ensembleColor(e) }}>{ensembleDisplayName(e)}</span> : null;
        })}
      </div>
      <div className="pub-confirm-actions">
        <button className="pub-confirm-no" onClick={onNo}>{t('lookup.noGoBack')}</button>
        <button className="pub-confirm-yes" onClick={onYes}>{yes}</button>
      </div>
    </div>
  );
}
