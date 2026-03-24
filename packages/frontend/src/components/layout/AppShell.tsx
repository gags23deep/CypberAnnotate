import { useState, ReactNode } from 'react';
import { SkipNav } from '@/components/a11y/SkipNav';
import { ThemeToggle } from '@/components/layout/ThemeToggle';
import { cn } from '@/lib/utils';

/**
 * Main application shell — responsive layout.
 *
 * PRD 9.4: Responsive layout with desktop, tablet, and mobile breakpoints
 * PRD 9.5: Responsive breakpoints: 320px, 768px, 1024px, 1440px
 * PRD 9.4: Customizable layout: sidebar position (left/right/bottom), width adjustable
 * PRD 9.4: Document viewer fills available space — no unnecessary chrome
 */

interface AppShellProps {
  /** Main document viewer content */
  children: ReactNode;
  /** Sidebar content (annotation sidebar) */
  sidebar?: ReactNode;
  /** Top toolbar content */
  toolbar?: ReactNode;
  /** Current user role for showing role-specific UI */
  userRole?: string;
  /** User display name */
  userName?: string;
}

export function AppShell({ children, sidebar, toolbar, userRole, userName }: AppShellProps) {
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [sidebarPosition, setSidebarPosition] = useState<'right' | 'left' | 'bottom'>('right');

  return (
    <div className="flex flex-col h-screen overflow-hidden">
      <SkipNav />

      {/* Top bar */}
      <header
        className="flex items-center justify-between px-4 py-2 border-b bg-background shrink-0"
        role="banner"
      >
        <div className="flex items-center gap-3">
          <h1 className="text-lg font-bold" aria-label="CyberAnnotate">
            CyberAnnotate
          </h1>
          {userRole && (
            <span className="text-xs px-2 py-0.5 rounded bg-muted capitalize">
              {userRole}
            </span>
          )}
        </div>

        {toolbar && <nav aria-label="Document toolbar">{toolbar}</nav>}

        <div className="flex items-center gap-2">
          {/* Sidebar toggle */}
          <button
            onClick={() => setSidebarOpen(!sidebarOpen)}
            aria-label={sidebarOpen ? 'Close sidebar' : 'Open sidebar'}
            aria-expanded={sidebarOpen}
            className="px-2 py-1 text-sm border rounded hover:bg-muted focus:outline-none focus:ring-2 focus:ring-ring"
          >
            {sidebarOpen ? 'Hide Panel' : 'Show Panel'}
          </button>

          {/* Sidebar position (desktop only) */}
          <select
            value={sidebarPosition}
            onChange={(e) => setSidebarPosition(e.target.value as any)}
            aria-label="Sidebar position"
            className="hidden lg:block text-xs border rounded px-1 py-0.5 bg-background focus:outline-none focus:ring-2 focus:ring-ring"
          >
            <option value="right">Panel Right</option>
            <option value="left">Panel Left</option>
            <option value="bottom">Panel Bottom</option>
          </select>

          <ThemeToggle />

          {userName && (
            <span className="text-sm text-muted-foreground hidden sm:inline">
              {userName}
            </span>
          )}
        </div>
      </header>

      {/* Main content area */}
      <div
        id="main-content"
        role="main"
        className={cn(
          'flex-1 overflow-hidden',
          sidebarPosition === 'bottom' ? 'flex flex-col' : 'flex',
          sidebarPosition === 'left' && 'flex-row-reverse',
        )}
      >
        {/* Document viewer — fills available space (PRD 9.4) */}
        <div
          className={cn(
            'flex-1 overflow-auto',
            sidebarPosition === 'bottom' ? 'min-h-0' : 'min-w-0',
          )}
        >
          {children}
        </div>

        {/* Annotation sidebar */}
        {sidebar && sidebarOpen && (
          <div
            className={cn(
              'shrink-0 overflow-hidden border-border transition-all',
              sidebarPosition === 'bottom'
                ? 'h-64 md:h-80 border-t w-full'
                : 'w-80 lg:w-96 border-l',
              // Mobile: full-width overlay
              'max-md:fixed max-md:inset-0 max-md:z-50 max-md:w-full max-md:h-full max-md:bg-background',
            )}
            role="complementary"
            aria-label="Annotation panel"
          >
            {/* Mobile close button */}
            <div className="md:hidden flex justify-end p-2 border-b">
              <button
                onClick={() => setSidebarOpen(false)}
                aria-label="Close annotation panel"
                className="px-3 py-1 text-sm border rounded"
              >
                Close
              </button>
            </div>
            {sidebar}
          </div>
        )}
      </div>
    </div>
  );
}
