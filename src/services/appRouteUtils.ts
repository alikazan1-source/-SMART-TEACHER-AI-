import type { AppLanguage } from '../types/lesson';

export const PENDING_LOGIN_META_KEY = 'smart_teacher_pending_login_meta_v1';
export const SIDEBAR_COLLAPSED_STORAGE_KEY = 'smart_teacher_sidebar_collapsed_v1';
export const ONBOARDING_STORAGE_KEY_PREFIX = 'smart_teacher_ai_onboarding_done_v1_';

export type NavSection =
  | 'dashboard'
  | 'executed-projects'
  | 'lesson-bank'
  | 'downloads'
  | 'calendar'
  | 'student-tools'
  | 'new'
  | 'library'
  | 'presentations'
  | 'interactive'
  | 'questions'
  | 'templates'
  | 'messages'
  | 'invite'
  | 'settings'
  | 'admin';

export type TopRoute = 'home' | 'login' | 'register' | 'reset' | 'app';

export function hasCompletedOnboardingTour(userId: string): boolean {
  try {
    return localStorage.getItem(`${ONBOARDING_STORAGE_KEY_PREFIX}${userId}`) === '1';
  } catch {
    return false;
  }
}

export function markOnboardingTourCompleted(userId: string): void {
  try {
    localStorage.setItem(`${ONBOARDING_STORAGE_KEY_PREFIX}${userId}`, '1');
  } catch {
    // Ignore storage restriction in private frames
  }
}

export function parseHashRoute(): { route: TopRoute; section: NavSection } {
  const hash = (window.location.hash || '#/').replace(/^#/, '');
  if (hash === '/about') return { route: 'home', section: 'dashboard' };
  if (hash === '/login' || hash === '/' || hash === '') return { route: 'login', section: 'dashboard' };
  if (hash === '/register') return { route: 'register', section: 'dashboard' };
  if (hash === '/reset') return { route: 'reset', section: 'dashboard' };
  if (hash === '/dashboard') return { route: 'app', section: 'dashboard' };
  if (hash === '/executed-projects') return { route: 'app', section: 'executed-projects' };
  if (hash === '/lesson-bank') return { route: 'app', section: 'lesson-bank' };
  if (hash === '/downloads') return { route: 'app', section: 'downloads' };
  if (hash === '/calendar') return { route: 'app', section: 'calendar' };
  if (hash === '/student-tools') return { route: 'app', section: 'student-tools' };
  if (hash === '/new-project') return { route: 'app', section: 'new' };
  if (hash === '/library') return { route: 'app', section: 'executed-projects' };
  if (hash === '/presentations') return { route: 'app', section: 'presentations' };
  if (hash === '/interactive') return { route: 'app', section: 'interactive' };
  if (hash === '/questions') return { route: 'app', section: 'questions' };
  if (hash === '/templates') return { route: 'app', section: 'templates' };
  if (hash === '/messages') return { route: 'app', section: 'messages' };
  if (hash === '/invite') return { route: 'app', section: 'invite' };
  if (hash === '/settings') return { route: 'app', section: 'settings' };
  if (hash === '/admin') return { route: 'app', section: 'admin' };
  return { route: 'login', section: 'dashboard' };
}

export function sectionToHash(sec: NavSection): string {
  switch (sec) {
    case 'executed-projects':
    case 'library':
      return '#/executed-projects';
    case 'lesson-bank':
      return '#/lesson-bank';
    case 'downloads':
      return '#/downloads';
    case 'calendar':
      return '#/calendar';
    case 'student-tools':
      return '#/student-tools';
    case 'new':
      return '#/new-project';
    case 'presentations':
      return '#/presentations';
    case 'interactive':
      return '#/interactive';
    case 'questions':
      return '#/questions';
    case 'templates':
      return '#/templates';
    case 'messages':
      return '#/messages';
    case 'invite':
      return '#/invite';
    case 'settings':
      return '#/settings';
    case 'admin':
      return '#/admin';
    default:
      return '#/dashboard';
  }
}

export function formatTimestamp(ts: unknown, lang: AppLanguage): string {
  if (!ts) return lang === 'ar' ? 'حديثًا' : 'Recent';
  if (
    typeof ts === 'object' &&
    ts !== null &&
    'toDate' in ts &&
    typeof (ts as { toDate: () => Date }).toDate === 'function'
  ) {
    return (ts as { toDate: () => Date })
      .toDate()
      .toLocaleDateString(lang === 'ar' ? 'ar-SA' : 'en-US', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      });
  }
  return lang === 'ar' ? 'حديثًا' : 'Recent';
}

export function extractFirestoreMillis(ts: unknown): number {
  if (!ts) return 0;
  if (
    typeof ts === 'object' &&
    ts !== null &&
    'toMillis' in ts &&
    typeof (ts as { toMillis: () => number }).toMillis === 'function'
  ) {
    try {
      return (ts as { toMillis: () => number }).toMillis();
    } catch {
      return 0;
    }
  }
  if (
    typeof ts === 'object' &&
    ts !== null &&
    'seconds' in ts &&
    typeof (ts as { seconds: number }).seconds === 'number'
  ) {
    return (ts as { seconds: number }).seconds * 1000;
  }
  return 0;
}
