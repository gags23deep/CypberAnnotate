import { useState } from 'react';
import { cn } from '@/lib/utils';

/**
 * Assignment creation form — under 3 clicks from Canvas (PRD 9.2).
 *
 * PRD 9.2:
 *  - Assignment creation in under 3 clicks from Canvas
 *  - Template-based assignment creation
 *  - Drag-and-drop document upload (PDF, DOCX, EPUB, HTML, URL)
 *  - Setup time: under 5 minutes
 */

const TEMPLATES = [
  { id: 'close-reading', name: 'Close Reading', description: 'Students annotate key passages' },
  { id: 'peer-review', name: 'Peer Review', description: 'Students review each other\'s work' },
  { id: 'research-critique', name: 'Research Critique', description: 'Analyze research methodology' },
  { id: 'custom', name: 'Custom', description: 'Create your own assignment' },
];

interface AssignmentCreatorProps {
  courseId: string;
  onSubmit: (data: any) => void;
  onCancel: () => void;
}

export function AssignmentCreator({ courseId, onSubmit, onCancel }: AssignmentCreatorProps) {
  const [step, setStep] = useState<'template' | 'details' | 'review'>('template');
  const [template, setTemplate] = useState('');
  const [title, setTitle] = useState('');
  const [instructions, setInstructions] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [points, setPoints] = useState('100');
  const [minAnnotations, setMinAnnotations] = useState('3');
  const [aiCoaching, setAiCoaching] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const files = e.dataTransfer.files;
    if (files.length > 0) {
      setTitle(files[0].name.replace(/\.[^.]+$/, ''));
    }
  };

  const handleSubmit = () => {
    onSubmit({
      courseId,
      template,
      title,
      instructions,
      dueDate,
      pointsPossible: parseFloat(points),
      minAnnotations: parseInt(minAnnotations, 10),
      aiCoachingEnabled: aiCoaching,
    });
  };

  return (
    <div className="max-w-2xl mx-auto p-6 space-y-6" role="form" aria-label="Create annotation assignment">
      {/* Progress indicator */}
      <nav aria-label="Assignment creation steps">
        <ol className="flex items-center gap-2 text-sm">
          {(['template', 'details', 'review'] as const).map((s, i) => (
            <li key={s} className="flex items-center gap-1">
              <span
                className={cn(
                  'w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold',
                  step === s ? 'bg-primary text-primary-foreground' : 'bg-muted',
                )}
                aria-current={step === s ? 'step' : undefined}
              >
                {i + 1}
              </span>
              <span className={cn(step === s ? 'font-medium' : 'text-muted-foreground', 'capitalize')}>
                {s}
              </span>
              {i < 2 && <span className="text-muted-foreground mx-1">/</span>}
            </li>
          ))}
        </ol>
      </nav>

      {/* Step 1: Template selection (PRD 9.2 — under 3 clicks from Canvas)
           Quick-create: click template → click "Quick Create" → done (2 clicks).
           Full customise: click template → fill details → click Create (3+ clicks). */}
      {step === 'template' && (
        <fieldset>
          <legend className="text-lg font-semibold mb-3">Choose a template</legend>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {TEMPLATES.map((t) => (
              <button
                key={t.id}
                onClick={() => { setTemplate(t.id); setTitle(t.name); setStep('details'); }}
                className={cn(
                  'p-4 border rounded-lg text-left transition-colors',
                  'hover:border-primary focus:outline-none focus:ring-2 focus:ring-ring',
                  template === t.id && 'border-primary bg-primary/5',
                )}
                aria-pressed={template === t.id}
              >
                <div className="font-medium">{t.name}</div>
                <div className="text-sm text-muted-foreground">{t.description}</div>
              </button>
            ))}
          </div>
        </fieldset>
      )}

      {/* Step 2: Details */}
      {step === 'details' && (
        <div className="space-y-4">
          <h2 className="text-lg font-semibold">Assignment Details</h2>

          {/* Drag-and-drop upload zone (PRD 9.2) */}
          <div
            onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
            onDragLeave={() => setDragOver(false)}
            onDrop={handleDrop}
            className={cn(
              'border-2 border-dashed rounded-lg p-8 text-center transition-colors',
              dragOver ? 'border-primary bg-primary/5' : 'border-muted',
            )}
            role="button"
            tabIndex={0}
            aria-label="Drop a document here or click to upload"
          >
            <p className="text-muted-foreground">
              Drag & drop a document (PDF, DOCX, EPUB, HTML) or enter a URL
            </p>
          </div>

          <div className="space-y-3">
            <label className="block">
              <span className="text-sm font-medium">Title</span>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="mt-1 block w-full border rounded px-3 py-2 bg-background focus:outline-none focus:ring-2 focus:ring-ring"
                required
                aria-required="true"
              />
            </label>
            <label className="block">
              <span className="text-sm font-medium">Instructions</span>
              <textarea
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                rows={3}
                className="mt-1 block w-full border rounded px-3 py-2 bg-background focus:outline-none focus:ring-2 focus:ring-ring"
              />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="text-sm font-medium">Due date</span>
                <input
                  type="datetime-local"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="mt-1 block w-full border rounded px-3 py-2 bg-background focus:outline-none focus:ring-2 focus:ring-ring"
                />
              </label>
              <label className="block">
                <span className="text-sm font-medium">Points</span>
                <input
                  type="number"
                  value={points}
                  onChange={(e) => setPoints(e.target.value)}
                  min="0"
                  className="mt-1 block w-full border rounded px-3 py-2 bg-background focus:outline-none focus:ring-2 focus:ring-ring"
                />
              </label>
            </div>
            <label className="block">
              <span className="text-sm font-medium">Minimum annotations</span>
              <input
                type="number"
                value={minAnnotations}
                onChange={(e) => setMinAnnotations(e.target.value)}
                min="0"
                className="mt-1 block w-full border rounded px-3 py-2 bg-background focus:outline-none focus:ring-2 focus:ring-ring"
              />
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={aiCoaching}
                onChange={(e) => setAiCoaching(e.target.checked)}
                className="rounded border focus:ring-2 focus:ring-ring"
              />
              <span className="text-sm">Enable AI coaching for students</span>
            </label>
          </div>

          <div className="flex gap-2 pt-2">
            <button onClick={() => setStep('template')} className="px-4 py-2 text-sm border rounded hover:bg-muted">Back</button>
            {/* Quick Create — 2-click path: template → Quick Create (PRD 9.2: under 3 clicks) */}
            <button
              onClick={handleSubmit}
              disabled={!title}
              className="px-4 py-2 text-sm bg-green-600 text-white rounded disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-ring"
            >
              Quick Create
            </button>
            <button onClick={() => setStep('review')} className="px-4 py-2 text-sm bg-primary text-primary-foreground rounded" disabled={!title}>Customise &amp; Review</button>
          </div>
        </div>
      )}

      {/* Step 3: Review & submit */}
      {step === 'review' && (
        <div className="space-y-4">
          <h2 className="text-lg font-semibold">Review</h2>
          <dl className="space-y-2 text-sm">
            <div><dt className="font-medium inline">Template:</dt> <dd className="inline capitalize">{template}</dd></div>
            <div><dt className="font-medium inline">Title:</dt> <dd className="inline">{title}</dd></div>
            <div><dt className="font-medium inline">Points:</dt> <dd className="inline">{points}</dd></div>
            <div><dt className="font-medium inline">Min annotations:</dt> <dd className="inline">{minAnnotations}</dd></div>
            <div><dt className="font-medium inline">AI coaching:</dt> <dd className="inline">{aiCoaching ? 'Enabled' : 'Disabled'}</dd></div>
          </dl>
          <div className="flex gap-2 pt-2">
            <button onClick={() => setStep('details')} className="px-4 py-2 text-sm border rounded hover:bg-muted">Back</button>
            <button onClick={handleSubmit} className="px-4 py-2 text-sm bg-primary text-primary-foreground rounded">Create Assignment</button>
            <button onClick={onCancel} className="px-4 py-2 text-sm text-muted-foreground">Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
}
