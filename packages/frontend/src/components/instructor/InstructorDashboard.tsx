import { useState } from 'react';
import { cn } from '@/lib/utils';

/**
 * Instructor analytics dashboard.
 *
 * PRD 7.1:
 *  - Per-student annotation count and engagement metrics
 *  - Annotation quality indicators (word count, evidence of critical thinking)
 *  - Heatmap visualization: annotation density overlay on the document
 *  - Participation timeline: when students annotated
 *  - Export reports as CSV and PDF
 *  - Filter by assignment, date range, student, group
 *  - At-a-glance view: who has/hasn't started annotating
 */

interface StudentMetric {
  studentId: string;
  displayName: string;
  annotationCount: number;
  avgWordCount: number;
  lastActivity: string | null;
  hasStarted: boolean;
}

interface TimelineEntry {
  date: string;
  annotationCount: number;
  activeStudents: number;
}

interface HeatmapEntry {
  range: string;
  count: number;
}

interface InstructorDashboardProps {
  courseId: string;
  studentMetrics: StudentMetric[];
  timeline: TimelineEntry[];
  heatmap?: { totalAnnotations: number; density: HeatmapEntry[] };
  onExportCsv: () => void;
  onFilterChange: (filters: { assignmentId?: string; dateRange?: string }) => void;
}

export function InstructorDashboard({
  courseId,
  studentMetrics,
  timeline,
  heatmap,
  onExportCsv,
  onFilterChange,
}: InstructorDashboardProps) {
  const [sortBy, setSortBy] = useState<'name' | 'count' | 'words' | 'activity'>('count');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [showOnlyInactive, setShowOnlyInactive] = useState(false);

  const sorted = [...studentMetrics]
    .filter((s) => !showOnlyInactive || !s.hasStarted)
    .sort((a, b) => {
      let cmp = 0;
      if (sortBy === 'name') cmp = a.displayName.localeCompare(b.displayName);
      else if (sortBy === 'count') cmp = a.annotationCount - b.annotationCount;
      else if (sortBy === 'words') cmp = a.avgWordCount - b.avgWordCount;
      else if (sortBy === 'activity') cmp = (a.lastActivity || '').localeCompare(b.lastActivity || '');
      return sortDir === 'desc' ? -cmp : cmp;
    });

  const toggleSort = (col: typeof sortBy) => {
    if (sortBy === col) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else { setSortBy(col); setSortDir('desc'); }
  };

  const startedCount = studentMetrics.filter((s) => s.hasStarted).length;

  return (
    <div className="space-y-6 p-4" role="region" aria-label="Instructor analytics dashboard">
      {/* Summary cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="border rounded-lg p-3">
          <div className="text-xs text-muted-foreground">Students</div>
          <div className="text-xl font-bold">{studentMetrics.length}</div>
        </div>
        <div className="border rounded-lg p-3">
          <div className="text-xs text-muted-foreground">Started</div>
          <div className="text-xl font-bold text-green-600">{startedCount}</div>
        </div>
        <div className="border rounded-lg p-3">
          <div className="text-xs text-muted-foreground">Not Started</div>
          <div className="text-xl font-bold text-red-500">{studentMetrics.length - startedCount}</div>
        </div>
        <div className="border rounded-lg p-3">
          <div className="text-xs text-muted-foreground">Total Annotations</div>
          <div className="text-xl font-bold">
            {studentMetrics.reduce((s, m) => s + m.annotationCount, 0)}
          </div>
        </div>
      </div>

      {/* Controls */}
      <div className="flex items-center gap-3 flex-wrap">
        <label className="flex items-center gap-1 text-sm">
          <input
            type="checkbox"
            checked={showOnlyInactive}
            onChange={(e) => setShowOnlyInactive(e.target.checked)}
            className="rounded border"
          />
          Show only inactive students
        </label>
        <button
          onClick={onExportCsv}
          className="px-3 py-1 text-sm border rounded hover:bg-muted focus:outline-none focus:ring-2 focus:ring-ring"
        >
          Export CSV
        </button>
      </div>

      {/* Student metrics table */}
      <div className="border rounded-lg overflow-hidden">
        <table className="w-full text-sm" aria-label="Student annotation metrics">
          <thead className="bg-muted">
            <tr>
              <th className="text-left px-3 py-2">
                <button onClick={() => toggleSort('name')} className="font-medium hover:text-primary">
                  Student {sortBy === 'name' && (sortDir === 'asc' ? '↑' : '↓')}
                </button>
              </th>
              <th className="text-right px-3 py-2">
                <button onClick={() => toggleSort('count')} className="font-medium hover:text-primary">
                  Annotations {sortBy === 'count' && (sortDir === 'asc' ? '↑' : '↓')}
                </button>
              </th>
              <th className="text-right px-3 py-2 hidden md:table-cell">
                <button onClick={() => toggleSort('words')} className="font-medium hover:text-primary">
                  Avg Words {sortBy === 'words' && (sortDir === 'asc' ? '↑' : '↓')}
                </button>
              </th>
              <th className="text-right px-3 py-2 hidden lg:table-cell">
                <button onClick={() => toggleSort('activity')} className="font-medium hover:text-primary">
                  Last Active {sortBy === 'activity' && (sortDir === 'asc' ? '↑' : '↓')}
                </button>
              </th>
              <th className="text-center px-3 py-2">Status</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((s) => (
              <tr key={s.studentId} className="border-t hover:bg-muted/50">
                <td className="px-3 py-2">{s.displayName}</td>
                <td className="px-3 py-2 text-right">{s.annotationCount}</td>
                <td className="px-3 py-2 text-right hidden md:table-cell">{s.avgWordCount}</td>
                <td className="px-3 py-2 text-right hidden lg:table-cell text-muted-foreground">
                  {s.lastActivity ? new Date(s.lastActivity).toLocaleDateString() : '—'}
                </td>
                <td className="px-3 py-2 text-center">
                  <span
                    className={cn(
                      'inline-block w-2.5 h-2.5 rounded-full',
                      s.hasStarted ? 'bg-green-500' : 'bg-red-400',
                    )}
                    aria-label={s.hasStarted ? 'Started' : 'Not started'}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Participation timeline (PRD 7.1) */}
      {timeline.length > 0 && (
        <div className="border rounded-lg p-4">
          <h3 className="font-medium text-sm mb-3">Participation Timeline</h3>
          <div className="flex items-end gap-1 h-32" role="img" aria-label="Annotation activity over time">
            {timeline.map((t) => {
              const maxCount = Math.max(...timeline.map((e) => e.annotationCount));
              const height = maxCount ? (t.annotationCount / maxCount) * 100 : 0;
              return (
                <div key={t.date} className="flex-1 flex flex-col items-center gap-1" title={`${t.date}: ${t.annotationCount} annotations`}>
                  <div
                    className="w-full bg-primary/60 rounded-t min-h-[2px]"
                    style={{ height: `${height}%` }}
                  />
                  <span className="text-[9px] text-muted-foreground rotate-45 origin-left hidden lg:block">
                    {t.date.slice(5)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Heatmap summary (PRD 7.1) */}
      {heatmap && heatmap.density.length > 0 && (
        <div className="border rounded-lg p-4">
          <h3 className="font-medium text-sm mb-3">
            Annotation Density Heatmap ({heatmap.totalAnnotations} total)
          </h3>
          <div className="space-y-1">
            {heatmap.density.slice(0, 10).map((d) => {
              const maxDensity = heatmap.density[0]?.count || 1;
              const width = (d.count / maxDensity) * 100;
              return (
                <div key={d.range} className="flex items-center gap-2 text-xs">
                  <span className="w-28 text-muted-foreground truncate" title={d.range}>{d.range}</span>
                  <div className="flex-1 bg-muted rounded overflow-hidden h-4">
                    <div
                      className="h-full bg-orange-400 rounded"
                      style={{ width: `${width}%` }}
                    />
                  </div>
                  <span className="w-8 text-right">{d.count}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
