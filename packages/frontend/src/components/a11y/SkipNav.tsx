/**
 * Skip navigation link — WCAG 2.1 AA requirement.
 *
 * PRD 9.1:
 *  - Skip navigation links
 *  - Full keyboard navigation for ALL features
 *  - Focus management: visible focus indicators, logical tab order
 */
export function SkipNav() {
  return (
    <a
      href="#main-content"
      className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[9999]
                 focus:px-4 focus:py-2 focus:bg-primary focus:text-primary-foreground
                 focus:rounded focus:shadow-lg focus:outline-none focus:ring-2 focus:ring-ring"
    >
      Skip to main content
    </a>
  );
}
