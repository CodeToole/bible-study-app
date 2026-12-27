export type TeachView = 'simple' | 'full';

export const TEACH_VIEW_KEY = 'bible-study-teach-mode-view';

/** Last Simple / Full Console choice. New teachers start in the Simple view. */
export function readTeachView(): TeachView {
  try {
    return localStorage.getItem(TEACH_VIEW_KEY) === 'full' ? 'full' : 'simple';
  } catch {
    return 'simple';
  }
}

export function saveTeachView(view: TeachView): void {
  try {
    localStorage.setItem(TEACH_VIEW_KEY, view);
  } catch {
    // Storage may be unavailable; the choice still applies for this visit.
  }
}
