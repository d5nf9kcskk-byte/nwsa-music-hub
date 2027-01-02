import { useMemo, useState } from 'react';
import { Chart as ChartJS, ArcElement, Tooltip, Legend } from 'chart.js';
import { Doughnut } from 'react-chartjs-2';
import { BarChart3, Download } from 'lucide-react';
import { useEnsembles } from '../hooks/useEnsembles';
import { useStudents } from '../hooks/useStudents';
import { useAllAttendance } from '../hooks/useAttendance';
import { todayStr, addDays } from '../utils';
import { EnsembleFilter } from '../components/EnsembleFilter';
import { attendanceToCsv, downloadCsv } from './attendanceCsv';

// Build-time literal (vite.config.ts `define`). A personnel build draws no Tracker, yet this line, run as the file
// loads, kept the whole chart library in it.
declare const __ORG_PERSONNEL__: boolean;
if (!__ORG_PERSONNEL__) ChartJS.register(ArcElement, Tooltip, Legend);

type Range = '30' | '90' | 'all';

const RANGE_LABELS: Record<Range, string> = {
  '30': 'Last 30 days',
  '90': 'Last 90 days',
  'all': 'All time',
};

export function TrackerView({ onNavigate }: { onNavigate?: import('../types-nav').DirNavigate } = {}) {
  const { ensembles } = useEnsembles();
  const { students } = useStudents();
  const { records } = useAllAttendance();

  const [ensembleId, setEnsembleId] = useState('');
  const [range, setRange] = useState<Range>('30');

  const cutoff = range === 'all' ? '0000-00-00' : addDays(todayStr(), -Number(range));

  const filtered = useMemo(
    () => records.filter(r => r.date >= cutoff && (!ensembleId || r.ensembleId === ensembleId)),
    [records, cutoff, ensembleId],
  );

  const totals = useMemo(() => {
    const t = { Absent: 0, Late: 0, Excused: 0, LateExcused: 0, Lesson: 0 };
    for (const r of filtered) {
      if (r.status in t) t[r.status as keyof typeof t]++;
    }
    return t;
  }, [filtered]);

  const studentMap = useMemo(() => Object.fromEntries(students.map(s => [s.id, s])), [students]);
  const ensembleMap = useMemo(() => Object.fromEntries(ensembles.map(e => [e.id, e])), [ensembles]);

  function handleExport() {
    const csv = attendanceToCsv(filtered, studentMap, ensembleMap);
    const tag = ensembleId ? (ensembleMap[ensembleId]?.name.replace(/\s+/g, '-').toLowerCase() ?? 'ensemble') : 'all';
    downloadCsv(`nwsa-attendance-${tag}-${todayStr()}.csv`, csv);
  }

  // Per-student tallies, ranked by total exceptions (desc). Legacy whole-
  // rehearsal 'Lesson' records are NOT exceptions — lessons are partial and
  // never count against a student's record.
  const perStudent = useMemo(() => {
    const map: Record<string, { Absent: number; Late: number; Excused: number; LateExcused: number; Lesson: number; total: number }> = {};
    for (const r of filtered) {
      if (r.status === 'Lesson') continue;
      const e = (map[r.studentId] ??= { Absent: 0, Late: 0, Excused: 0, LateExcused: 0, Lesson: 0, total: 0 });
      if (r.status in e) e[r.status as 'Absent' | 'Late' | 'Excused' | 'LateExcused']++;
      e.total++;
    }
    return Object.entries(map)
      .map(([id, counts]) => ({ student: studentMap[id], counts }))
      .filter(x => x.student)
      .sort((a, b) => b.counts.total - a.counts.total || b.counts.Absent - a.counts.Absent);
  }, [filtered, studentMap]);

  const totalExceptions = totals.Absent + totals.Late + totals.Excused + totals.LateExcused;
  const cleanCount = students.filter(
    s => s.status === 'Active' &&
      (!ensembleId || s.ensembleIds?.includes(ensembleId)) &&
      !perStudent.some(p => p.student.id === s.id),
  ).length;

  const chartData = {
    labels: ['Absent', 'Late', 'Abs Exc', 'Late Exc'],
    datasets: [{
      data: [totals.Absent, totals.Late, totals.Excused, totals.LateExcused],
      backgroundColor: ['#ef4444', '#f59e0b', '#22c55e', '#0d9488'],
      borderWidth: 0,
    }],
  };

  return (
    <div>
      {/* Range toggle */}
      <div className="dir-filter-bar">
        <div className="dir-segment" style={{ flex: 1 }}>
          {(Object.keys(RANGE_LABELS) as Range[]).map(r => (
            <button key={r} className={`dir-segment-btn ${range === r ? 'active' : ''}`} onClick={() => setRange(r)}>
              {RANGE_LABELS[r]}
            </button>
          ))}
        </div>
      </div>

      {/* Ensemble filter */}
      {ensembles.length > 0 && (
        <EnsembleFilter ensembles={ensembles} value={ensembleId} onChange={setEnsembleId} />
      )}

      {/* Download the current view (respects the range + ensemble filters). */}
      {filtered.length > 0 && (
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 10 }}>
          <button className="dir-tool-btn" onClick={handleExport} title="Download this view as a CSV spreadsheet (opens in Excel or Google Sheets)">
            <Download size={14} /> Export CSV ({filtered.length})
          </button>
        </div>
      )}

      {totalExceptions === 0 ? (
        <div className="dir-empty">
          <BarChart3 size={40} />
          <h3>No exceptions logged</h3>
          <p>{RANGE_LABELS[range]} — everyone's been present. Nice.</p>
        </div>
      ) : (
        <>
          {/* Summary chart + counts */}
          <div className="dir-tracker-summary">
            <div className="dir-tracker-chart">
              <Doughnut
                data={chartData}
                options={{
                  cutout: '62%',
                  plugins: { legend: { display: false } },
                }}
              />
              <div className="dir-tracker-chart-center">
                <strong>{totalExceptions}</strong>
                <span>total</span>
              </div>
            </div>
            <div className="dir-tracker-legend">
              <div className="dir-tracker-stat"><span className="dir-dot absent" /> {totals.Absent} Absent</div>
              <div className="dir-tracker-stat"><span className="dir-dot late" /> {totals.Late} Late</div>
              <div className="dir-tracker-stat"><span className="dir-dot excused" /> {totals.Excused} Abs Exc</div>
              <div className="dir-tracker-stat"><span className="dir-dot lateexcused" /> {totals.LateExcused} Late Exc</div>
              <div className="dir-tracker-clean">{cleanCount} with a clean record</div>
            </div>
          </div>

          {/* Per-student ranked list */}
          <div className="dir-roster-list">
            {perStudent.map(({ student, counts }) => (
              <button
                key={student.id}
                type="button"
                className="dir-tracker-row"
                style={{ width: '100%', textAlign: 'left', cursor: 'pointer' }}
                onClick={() => onNavigate?.('roster', { studentId: student.id })}
              >
                <div className="dir-tracker-row-info">
                  <div className="dir-roster-name">{student.name}</div>
                  <div className="dir-roster-detail">{student.instrument}</div>
                </div>
                <div className="dir-tracker-chips">
                  {counts.Absent > 0 && <span className="dir-count-chip absent">{counts.Absent} A</span>}
                  {counts.Late > 0 && <span className="dir-count-chip late">{counts.Late} L</span>}
                  {counts.Excused > 0 && <span className="dir-count-chip excused">{counts.Excused} AE</span>}
                  {counts.LateExcused > 0 && <span className="dir-count-chip lateexcused">{counts.LateExcused} LE</span>}
                </div>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
