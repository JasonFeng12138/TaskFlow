import { createContext, useContext, useEffect, useLayoutEffect, useState, type ReactNode } from 'react';

export type Theme = 'system' | 'light' | 'dark';
export type HomeView = 'dashboard' | 'my-tasks';
export type InboxFilter = 'all' | 'unread';
type SidebarMode = 'expanded' | 'compact';

type Preferences = {
  theme: Theme;
  setTheme: (theme: Theme) => void;
  homeView: HomeView;
  setHomeView: (view: HomeView) => void;
  inboxFilter: InboxFilter;
  setInboxFilter: (filter: InboxFilter) => void;
  sidebarMode: SidebarMode;
  setSidebarMode: (mode: SidebarMode) => void;
};

const PreferencesContext = createContext<Preferences | null>(null);
const themeKey = 'taskflow.theme';
const homeViewKey = 'taskflow.homeView';
const inboxFilterKey = 'taskflow.inboxFilter';
const sidebarModeKey = 'taskflow.sidebarMode';

function readChoice<T extends string>(key: string, choices: readonly T[], fallback: T): T {
  try {
    const stored = localStorage.getItem(key);
    return choices.find(choice => choice === stored) ?? fallback;
  } catch {
    return fallback;
  }
}

function saveChoice(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // The current tab can still use the preference.
  }
}

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState(() => readChoice<Theme>(themeKey, ['system', 'light', 'dark'], 'system'));
  const [homeView, setHomeView] = useState(() => readChoice<HomeView>(homeViewKey, ['dashboard', 'my-tasks'], 'dashboard'));
  const [inboxFilter, setInboxFilter] = useState(() => readChoice<InboxFilter>(inboxFilterKey, ['all', 'unread'], 'all'));
  const [sidebarMode, setSidebarMode] = useState(() => readChoice<SidebarMode>(sidebarModeKey, ['expanded', 'compact'], 'expanded'));

  useLayoutEffect(() => {
    const system = window.matchMedia('(prefers-color-scheme: dark)');
    function applyTheme() {
      document.documentElement.dataset.theme = theme === 'system' ? (system.matches ? 'dark' : 'light') : theme;
    }
    applyTheme();
    saveChoice(themeKey, theme);
    if (theme === 'system') {
      system.addEventListener('change', applyTheme);
      return () => system.removeEventListener('change', applyTheme);
    }
  }, [theme]);

  useEffect(() => { saveChoice(homeViewKey, homeView); }, [homeView]);
  useEffect(() => { saveChoice(inboxFilterKey, inboxFilter); }, [inboxFilter]);
  useEffect(() => { saveChoice(sidebarModeKey, sidebarMode); }, [sidebarMode]);

  return (
    <PreferencesContext.Provider value={{ theme, setTheme, homeView, setHomeView, inboxFilter, setInboxFilter, sidebarMode, setSidebarMode }}>
      {children}
    </PreferencesContext.Provider>
  );
}

export function usePreferences() {
  const preferences = useContext(PreferencesContext);
  if (!preferences) throw new Error('PreferencesProvider is missing.');
  return preferences;
}
