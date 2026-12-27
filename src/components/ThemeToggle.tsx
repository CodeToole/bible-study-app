import { Monitor, Moon, Sun } from 'lucide-react';
import type { ThemePreference, ResolvedTheme } from '../hooks/useTheme';

interface ThemeToggleProps {
  preference: ThemePreference;
  resolved: ResolvedTheme;
  onToggle: () => void;
  onUseSystem: () => void;
}

/** Header control: switch between light and dark, and return to the system setting. */
export function ThemeToggle({ preference, resolved, onToggle, onUseSystem }: ThemeToggleProps) {
  const nextLabel = resolved === 'dark' ? 'Switch to light mode' : 'Switch to dark mode';
  return (
    <div className="theme-toggle">
      <button
        type="button"
        className="ghost icon-button theme-button"
        onClick={onToggle}
        aria-label={nextLabel}
        title={nextLabel}
      >
        {resolved === 'dark' ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
      </button>
      {preference !== 'system' ? (
        <button
          type="button"
          className="ghost icon-button theme-button"
          onClick={onUseSystem}
          aria-label="Use system theme"
          title="Use system theme"
        >
          <Monitor size={16} aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}
