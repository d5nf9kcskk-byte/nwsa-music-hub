import { Pick } from '../../shared/Pick';
import { useRef, useState } from 'react';
import { ChevronDown, ChevronRight, Copy, Download, FileUp } from 'lucide-react';
import { saveQuizFile, setQuizAnswer, setQuizOpen, setQuizSelection, type QuizSubmissionState } from '../hooks/useQuiz';
import { downloadCsv } from '../attendance/attendanceCsv';
import { todayStr } from '../utils';
import { ORG } from '../../org';
import {
  allQuestions, latestPerStudent, parseAnswers, quizCsvFilename, quizResultsToCsv,
  quizTotalPoints, scoreQuiz, selectedQuiz, unkeyedQuestions, type QuizKey,
} from '../../shared/quiz';
import type { Assignment } from '../types';
import './quizPanel.css';
import { plainError } from '../../shared/plainError';
import { ask } from '../../shared/overlayBack';

/**
 * The director's side of an online test (#online-test), on the grade sheet.
 *
 * Load the test file, open it at the start of class, close it at the end,
 * download the results. Parts that are choice questions grade themselves; the
 * written answers ride along in the sheet with an empty score column, because
 * a person grades those and a blank must never read as a zero.
 */
interface PanelProps {
  assignment: Assignment;
  state: QuizSubmissionState;
  /** The answer key, read once on the grade sheet and handed down — the
   *  roster rows score against the same listener this panel edits. */
  quizKey: QuizKey | null;
  keyLoading: boolean;
}

export function QuizPanel({ assignment, state, quizKey: key, keyLoading }: PanelProps) {
  const quiz = assignment.quiz;
  // The submissions listener lives on the grade sheet, so the roster rows and
  // this panel read ONE subscription rather than two of the same query.
  const { submissions, loading, loadError, deleteSubmission } = state;
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [openRow, setOpenRow] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [picking, setPicking] = useState(false);
  const [keying, setKeying] = useState(false);

  const link = `${ORG.publicUrl.replace(/\/$/, '')}/assignments/${assignment.id}`;
  const open = !!assignment.acceptsQuizSubmissions;
  const rows = latestPerStudent(submissions);

  async function onFile(file: File | undefined) {
    if (!file) return;
    setBusy(true); setErr(''); setMsg('');
    try {
      const { questions } = await saveQuizFile(assignment.id, await file.text());
      setMsg(`Loaded ${questions} questions. The answer key is stored privately.`);
    } catch (e) {
      setErr(plainError(e, 'Could not load that file. Try again.'));
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  async function toggleOpen() {
    setBusy(true); setErr('');
    try {
      await setQuizOpen(assignment.id, !open);
    } catch (e) {
      setErr(plainError(e, 'Could not change that. Try again.'));
    } finally {
      setBusy(false);
    }
  }

  function exportCsv() {
    if (!quiz) return;
    const csv = quizResultsToCsv(onTest, key ?? {}, submissions, ms =>
      new Date(ms).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }));
    downloadCsv(quizCsvFilename(assignment.title, todayStr()), csv);
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch { /* clipboard unavailable; the link is on screen */ }
  }

  const fileInput = (
    <input
      ref={fileRef}
      type="file"
      accept="application/json,.json"
      style={{ display: 'none' }}
      onChange={e => { void onFile(e.target.files?.[0]); }}
    />
  );

  if (!quiz) {
    return (
      <section className="dir-quiz">
        <div className="dir-quiz-head">
          <div>
            <div className="dir-quiz-title">Online test</div>
            <div className="dir-field-hint">
              Load a test file and students can take this test on the assignment page with their name.
            </div>
          </div>
          <button type="button" className="dir-tool-btn" disabled={busy} onClick={() => fileRef.current?.click()}>
            <FileUp size={15} /> Load test file
          </button>
          {fileInput}
        </div>
        {err && <div className="dir-quiz-err">⚠ {err}</div>}
      </section>
    );
  }

  const bank = allQuestions(quiz);
  // Nothing ticked yet means the whole bank, so a test loaded before the
  // picker existed behaves exactly as it did.
  const selection = assignment.quizSelection;
  const picked = new Set(selection ?? bank.map(q => q.id));
  const onTest = selectedQuiz(quiz, selection);
  const onTestQuestions = allQuestions(onTest);
  const autoPoints = onTestQuestions.filter(q => q.kind === 'choice').reduce((n, q) => n + q.points, 0);
  const writtenPoints = scoreQuiz(onTest, key ?? {}, {}).toGrade;

  const unkeyed = unkeyedQuestions(onTest, key);

  async function toggleQuestion(id: string) {
    const next = new Set(picked);
    if (next.has(id)) next.delete(id); else next.add(id);
    setBusy(true); setErr('');
    try {
      await setQuizSelection(assignment.id, bank.map(q => q.id).filter(qid => next.has(qid)));
    } catch (e) {
      setErr(plainError(e, 'Could not save that. Try again.'));
    } finally {
      setBusy(false);
    }
  }

  async function saveAnswer(id: string, answer: string) {
    setBusy(true); setErr(''); setMsg('');
    try {
      await setQuizAnswer(assignment.id, id, answer);
    } catch (e) {
      setErr(plainError(e, 'Could not save that answer. Try again.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="dir-quiz">
      <div className="dir-quiz-head">
        <div>
          <div className="dir-quiz-title">
            Online test <span className={`dir-quiz-state ${open ? 'open' : ''}`}>{open ? 'Open' : 'Closed'}</span>
          </div>
          <div className="dir-field-hint">
            {onTestQuestions.length} of {bank.length} questions on the test&nbsp;· {quizTotalPoints(onTest)} points
            {autoPoints > 0 && `\u00a0· ${autoPoints} grade themselves`}
            {writtenPoints > 0 && `\u00a0· ${writtenPoints} written for you`}
          </div>
        </div>
        <button type="button" className={`dir-quiz-toggle ${open ? 'open' : ''}`} disabled={busy} onClick={toggleOpen}>
          {open ? 'Close test' : 'Open test'}
        </button>
      </div>

      <div className="dir-quiz-picker-bar">
        <button type="button" className="dir-tool-btn" onClick={() => setPicking(v => !v)}>
          {picking ? 'Done choosing' : 'Choose questions'}
        </button>
        {onTestQuestions.some(q => q.kind === 'choice') && (
          <button type="button" className="dir-tool-btn" onClick={() => setKeying(v => !v)}>
            {keying ? 'Done with the key' : 'Answer key'}
          </button>
        )}
        {onTestQuestions.length === 0 && (
          <span className="dir-quiz-warn">Nothing is on the test yet.</span>
        )}
        {unkeyed.length > 0 && !keying && (
          <span className="dir-quiz-warn">
            {unkeyed.length === 1 ? '1 question has no answer set' : `${unkeyed.length} questions have no answer set`}
            , not scored until you set it.
          </span>
        )}
      </div>

      {keying && (
        <div className="dir-quiz-key">
          {/* The answer to a listening excerpt is decided in the room, not when
              the test file was written — three excerpts share one list of
              works and only you know which one you played. Changing an answer
              here re-scores every test already sent, including the ones
              sitting on this page right now: a submission stores the student's
              answers and never a score. */}
          <div className="dir-field-hint">
            Set what the correct answer actually was. Every test already sent is re-scored the moment you change it.
          </div>
          {onTestQuestions.filter(q => q.kind === 'choice').map(q => (
            <label key={q.id} className={`dir-quiz-keyrow ${key && q.id in key ? '' : 'unset'}`}>
              <span className="dir-quiz-keyrow-q">{q.prompt}</span>
              <Pick
                className="dir-select dir-quiz-keypick"
                value={key?.[q.id] ?? ''}
                disabled={busy || keyLoading}
                onChange={e => { void saveAnswer(q.id, e.target.value); }}
              >
                <option value="">Not set, not scored</option>
                {(q.options ?? []).map(o => <option key={o} value={o}>{o}</option>)}
              </Pick>
            </label>
          ))}
        </div>
      )}

      {picking && (
        <div className="dir-quiz-picker">
          {quiz.sections.map(section => (
            <div key={section.id} className="dir-quiz-picker-sec">
              <div className="dir-quiz-picker-head">{section.title}</div>
              {section.questions.map(q => (
                <label key={q.id} className={`dir-quiz-pick tick-row ${picked.has(q.id) ? 'on' : ''}`}>
                  <input
                    type="checkbox" className="tick"
                    checked={picked.has(q.id)}
                    disabled={busy}
                    onChange={() => { void toggleQuestion(q.id); }}
                  />
                  <span className="dir-quiz-pick-text">{q.prompt}</span>
                  <span className="dir-quiz-pick-pts">{q.points}</span>
                </label>
              ))}
            </div>
          ))}
        </div>
      )}

      <div className="dir-quiz-link">
        <span className="dir-quiz-link-url">{link}</span>
        <button type="button" className="dir-tool-btn" onClick={copyLink}>
          <Copy size={14} /> {copied ? 'Copied' : 'Copy link'}
        </button>
      </div>

      {!keyLoading && !key && (
        <div className="dir-quiz-err">
          ⚠ No answer key is stored for this test. Set the answers under “Answer key”, or load the test file again.
        </div>
      )}
      {msg && <div className="dir-quiz-msg">{msg}</div>}
      {err && <div className="dir-quiz-err">⚠ {err}</div>}

      <div className="dir-quiz-bar">
        <span className="dir-quiz-count">
          {loading ? 'Loading…' : `${rows.length} submitted`}
          {loadError && '\u00a0· results did not load, check your connection'}
        </span>
        <div className="dir-quiz-tools">
          {rows.length > 0 && (
            <button type="button" className="dir-tool-btn" onClick={exportCsv} title="Opens in Excel">
              <Download size={15} /> Results sheet
            </button>
          )}
          <button type="button" className="dir-tool-btn" disabled={busy || open} onClick={() => fileRef.current?.click()}
            title={open ? 'Close the test before replacing it' : 'Replace the test file'}>
            <FileUp size={15} /> Replace file
          </button>
          {fileInput}
        </div>
      </div>

      {rows.length > 0 && (
        <div className="dir-quiz-list">
          {rows.map(({ submission, count }) => {
            const answers = parseAnswers(submission.answersJson);
            const score = scoreQuiz(onTest, key ?? {}, answers);
            const expanded = openRow === submission.id;
            return (
              <div key={submission.id} className="dir-quiz-row">
                <button type="button" className="dir-quiz-row-btn" aria-expanded={expanded}
                  onClick={() => setOpenRow(expanded ? null : submission.id)}>
                  {expanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                  <span className="dir-quiz-name">{submission.studentName}</span>
                  {count > 1 && <span className="dir-quiz-dupe" title="Sent more than once; the newest is shown">×{count}</span>}
                  <span className="dir-quiz-score">
                    {key ? `${score.autoEarned}/${score.autoPossible}` : '—'}
                  </span>
                  <span className="dir-quiz-time">
                    {new Date(submission.submittedAt).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}
                  </span>
                </button>
                {expanded && (
                  <div className="dir-quiz-detail">
                    {score.sections.filter(s => s.possible > 0).map(s => (
                      <div key={s.sectionId} className="dir-quiz-detail-line">{s.title}: {s.earned}/{s.possible}</div>
                    ))}
                    {onTestQuestions.filter(q => q.kind === 'text' && answers[q.id]).map(q => (
                      <div key={q.id} className="dir-quiz-written">
                        <div className="dir-quiz-written-q">{q.prompt}</div>
                        <div className="dir-quiz-written-a">{answers[q.id]}</div>
                      </div>
                    ))}
                    <button type="button" className="dir-tool-btn dir-quiz-del"
                      onClick={async () => { if (await ask(`Delete ${submission.studentName}'s submission?`, 'Delete')) void deleteSubmission(submission.id); }}>
                      Delete this submission
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
