import { useState } from 'react';
import { cn } from '@/lib/utils';

/**
 * Inline grading interface with SpeedGrader-style navigation.
 *
 * PRD 9.2:
 *  - Inline grading: grade annotations directly from the reading view
 *  - SpeedGrader integration: navigate between students within CyberAnnotate
 */

interface Student {
  id: string;
  displayName: string;
  annotationCount: number;
  currentScore?: number;
}

interface GradingPanelProps {
  assignmentId: string;
  students: Student[];
  currentStudentIndex: number;
  pointsPossible: number;
  onNavigate: (index: number) => void;
  onGrade: (studentId: string, score: number, feedback: string) => void;
}

export function GradingPanel({
  students,
  currentStudentIndex,
  pointsPossible,
  onNavigate,
  onGrade,
}: GradingPanelProps) {
  const student = students[currentStudentIndex];
  const [score, setScore] = useState(String(student?.currentScore || ''));
  const [feedback, setFeedback] = useState('');

  if (!student) return null;

  const handleSubmitGrade = () => {
    onGrade(student.id, parseFloat(score), feedback);
  };

  // Keyboard shortcuts for SpeedGrader-style navigation (PRD 9.2)
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.altKey && e.key === 'ArrowLeft' && currentStudentIndex > 0) {
      e.preventDefault();
      onNavigate(currentStudentIndex - 1);
    }
    if (e.altKey && e.key === 'ArrowRight' && currentStudentIndex < students.length - 1) {
      e.preventDefault();
      onNavigate(currentStudentIndex + 1);
    }
  };

  return (
    <div
      className="border rounded-lg p-4 space-y-4 bg-background"
      role="region"
      aria-label="Grading panel — use Alt+Left/Right to navigate students"
      onKeyDown={handleKeyDown}
      tabIndex={0}
    >
      {/* SpeedGrader-style student navigation (PRD 9.2) */}
      <nav className="flex items-center justify-between" aria-label="Student navigation">
        <button
          onClick={() => onNavigate(currentStudentIndex - 1)}
          disabled={currentStudentIndex <= 0}
          className="px-3 py-1 text-sm border rounded disabled:opacity-50 hover:bg-muted focus:outline-none focus:ring-2 focus:ring-ring"
          aria-label="Previous student"
        >
          Prev
        </button>
        <span className="text-sm font-medium" aria-live="polite">
          {student.displayName} ({currentStudentIndex + 1}/{students.length})
        </span>
        <button
          onClick={() => onNavigate(currentStudentIndex + 1)}
          disabled={currentStudentIndex >= students.length - 1}
          className="px-3 py-1 text-sm border rounded disabled:opacity-50 hover:bg-muted focus:outline-none focus:ring-2 focus:ring-ring"
          aria-label="Next student"
        >
          Next
        </button>
      </nav>

      {/* Student stats */}
      <div className="text-sm text-muted-foreground">
        {student.annotationCount} annotations
      </div>

      {/* Score input */}
      <div className="space-y-2">
        <label className="block">
          <span className="text-sm font-medium">
            Score (out of {pointsPossible})
          </span>
          <input
            type="number"
            value={score}
            onChange={(e) => setScore(e.target.value)}
            min="0"
            max={pointsPossible}
            step="0.5"
            className="mt-1 block w-full border rounded px-3 py-2 bg-background focus:outline-none focus:ring-2 focus:ring-ring"
            aria-describedby="score-help"
          />
          <span id="score-help" className="text-xs text-muted-foreground">
            Enter a score between 0 and {pointsPossible}
          </span>
        </label>

        <label className="block">
          <span className="text-sm font-medium">Feedback</span>
          <textarea
            value={feedback}
            onChange={(e) => setFeedback(e.target.value)}
            rows={3}
            className="mt-1 block w-full border rounded px-3 py-2 bg-background focus:outline-none focus:ring-2 focus:ring-ring"
            placeholder="Optional feedback for the student..."
          />
        </label>

        <button
          onClick={handleSubmitGrade}
          disabled={!score}
          className="px-4 py-2 text-sm bg-primary text-primary-foreground rounded disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-ring"
        >
          Submit Grade
        </button>
      </div>

      {/* Quick student list */}
      <details className="text-sm">
        <summary className="cursor-pointer font-medium hover:text-primary">
          All students ({students.length})
        </summary>
        <ul className="mt-2 space-y-1 max-h-40 overflow-y-auto" role="listbox" aria-label="Student list">
          {students.map((s, i) => (
            <li key={s.id}>
              <button
                onClick={() => onNavigate(i)}
                className={cn(
                  'w-full text-left px-2 py-1 rounded text-sm',
                  'hover:bg-muted focus:outline-none focus:ring-2 focus:ring-ring',
                  i === currentStudentIndex && 'bg-primary/10 font-medium',
                )}
                role="option"
                aria-selected={i === currentStudentIndex}
              >
                {s.displayName} — {s.annotationCount} annotations
                {s.currentScore !== undefined && ` (${s.currentScore}/${pointsPossible})`}
              </button>
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}
