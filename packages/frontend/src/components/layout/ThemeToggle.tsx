import { useTheme } from '@/contexts/ThemeContext';
import { cn } from '@/lib/utils';

/**
 * Theme toggle button — dark mode + high contrast.
 *
 * PRD 9.4: Dark mode support
 * PRD 9.1: High-contrast mode toggle
 */
export function ThemeToggle() {
  const { theme, setTheme, highContrast, setHighContrast } = useTheme();

  return (
    <div className="flex items-center gap-1">
      <button
        onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
        aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
        className={cn(
          'px-2 py-1 text-xs border rounded transition-colors',
          'hover:bg-muted focus:outline-none focus:ring-2 focus:ring-ring',
        )}
      >
        {theme === 'dark' ? 'Light' : 'Dark'}
      </button>
      <button
        onClick={() => setHighContrast(!highContrast)}
        aria-label={`${highContrast ? 'Disable' : 'Enable'} high contrast mode`}
        aria-pressed={highContrast}
        className={cn(
          'px-2 py-1 text-xs border rounded transition-colors',
          'hover:bg-muted focus:outline-none focus:ring-2 focus:ring-ring',
          highContrast && 'bg-foreground text-background',
        )}
      >
        HC
      </button>
    </div>
  );
}
