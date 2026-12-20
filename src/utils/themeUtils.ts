import { THEMES_BY_ID, THEME_STORAGE_KEY, isValidThemeId } from '../config/themes';
import type { ThemeId } from '../types/workspace';

export function getInitialThemeId(): ThemeId {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (isValidThemeId(saved)) {
      return saved;
    }
  } catch {
    // Ignore storage access errors in restricted contexts.
  }
  return 'blue';
}

export function applyThemeToDocument(themeId: ThemeId): void {
  const theme = THEMES_BY_ID[themeId];
  const root = document.documentElement;
  root.setAttribute('data-theme', themeId);

  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', theme.colors.background);
  }

  try {
    localStorage.setItem(THEME_STORAGE_KEY, themeId);
  } catch {
    // Ignore quota/privacy restrictions.
  }
}

export function formatRelativeTime(timestamp: number): string {
  const diffMs = Math.max(0, Date.now() - timestamp);
  const minutes = Math.floor(diffMs / 60000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(timestamp).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });
}

export function formatLength(mm: number, units: 'mm' | 'in' | 'm'): string {
  if (units === 'in') return `${(mm / 25.4).toFixed(2)} in`;
  if (units === 'm') return `${(mm / 1000).toFixed(3)} m`;
  return `${mm.toFixed(1)} mm`;
}
