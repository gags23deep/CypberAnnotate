import { HIGHLIGHT_COLORS } from '@/types/annotation';
import { cn } from '@/lib/utils';

/**
 * Highlight colour picker — minimum 6 configurable colours.
 * PRD 5.1: "Highlight text selections with configurable colors (minimum 6 colors)"
 */

interface ColorPickerProps {
  value: string;
  onChange: (color: string) => void;
  className?: string;
}

export function ColorPicker({ value, onChange, className }: ColorPickerProps) {
  return (
    <div className={cn('flex items-center gap-1', className)} role="radiogroup" aria-label="Highlight color">
      {HIGHLIGHT_COLORS.map((c) => (
        <button
          key={c.hex}
          type="button"
          role="radio"
          aria-checked={value === c.hex}
          aria-label={c.name}
          title={c.name}
          onClick={() => onChange(c.hex)}
          className={cn(
            'w-6 h-6 rounded-full border-2 transition-transform hover:scale-110',
            'focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2',
            value === c.hex ? 'border-foreground scale-110' : 'border-transparent',
          )}
          style={{ backgroundColor: c.hex }}
        />
      ))}
    </div>
  );
}
