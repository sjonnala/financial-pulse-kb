import { THEME_LABELS, type Theme } from '../lib/theme';

export function ThemeToggle({ theme, onToggle }: { theme: Theme; onToggle: () => void }) {
  const next: Theme = theme === 'light' ? 'dark' : 'light';
  return (
    <button
      type="button"
      className="theme-toggle"
      onClick={onToggle}
      aria-label={`Switch to ${THEME_LABELS[next]} theme`}
      title={`Switch to ${THEME_LABELS[next]}`}
    >
      <span className="theme-toggle__swatch" aria-hidden="true" />
      <span>{THEME_LABELS[theme]}</span>
    </button>
  );
}
