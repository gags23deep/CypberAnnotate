import { useState, useCallback } from 'react';
import * as VisuallyHidden from '@radix-ui/react-visually-hidden';

/**
 * ARIA live region for screen reader announcements.
 *
 * PRD 9.1: "Screen reader compatibility: ARIA labels, roles, live regions
 *           on all interactive elements"
 */

export function useLiveAnnounce() {
  const [message, setMessage] = useState('');

  const announce = useCallback((msg: string) => {
    setMessage('');
    // Force re-render so screen readers pick up the change
    requestAnimationFrame(() => setMessage(msg));
  }, []);

  const LiveRegion = () => (
    <VisuallyHidden.Root>
      <div aria-live="polite" aria-atomic="true" role="status">
        {message}
      </div>
    </VisuallyHidden.Root>
  );

  return { announce, LiveRegion };
}
