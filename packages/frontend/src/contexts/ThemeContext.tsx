import { createContext, useContext, useEffect, useState, ReactNode } from 'react';

/**
 * Dark mode + high-contrast theme provider.
 *
 * PRD 9.4: Dark mode support
 * PRD 9.1: High-contrast mode toggle
 */

type Theme = 'light' | 'dark' | 'system';

interface ThemeContextValue {
  theme: Theme;
  setTheme: (t: Theme) => void;
  highContrast: boolean;
  setHighContrast: (v: boolean) => void;
  resolvedTheme: 'light' | 'dark';
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<Theme>(() => {
    if (typeof window === 'undefined') return 'system';
    return (localStorage.getItem('cyberannotate-theme') as Theme) || 'system';
  });
  const [highContrast, setHighContrastState] = useState(() => {
    if (typeof window === 'undefined') return false;
    return localStorage.getItem('cyberannotate-high-contrast') === 'true';
  });

  const resolvedTheme: 'light' | 'dark' =
    theme === 'system'
      ? typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches
        ? 'dark'
        : 'light'
      : theme;

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', resolvedTheme === 'dark');
    root.classList.toggle('high-contrast', highContrast);
    localStorage.setItem('cyberannotate-theme', theme);
    localStorage.setItem('cyberannotate-high-contrast', String(highContrast));
  }, [resolvedTheme, highContrast, theme]);

  const setTheme = (t: Theme) => setThemeState(t);
  const setHighContrast = (v: boolean) => setHighContrastState(v);

  return (
    <ThemeContext.Provider value={{ theme, setTheme, highContrast, setHighContrast, resolvedTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used within ThemeProvider');
  return ctx;
}
