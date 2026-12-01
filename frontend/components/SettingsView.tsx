import { useId, type ReactNode } from 'react';
import { Monitor, Moon, Palette, SlidersHorizontal, Sun } from 'lucide-react';
import { useLanguage, type Language } from '../contexts/LanguageContext';
import { usePreferences, type HomeView, type InboxFilter, type Theme } from '../contexts/PreferencesContext';

const languages: Language[] = ['zh-CN', 'en', 'zh-TW'];
const themes = [
  { value: 'system', Icon: Monitor },
  { value: 'light', Icon: Sun },
  { value: 'dark', Icon: Moon },
] as const;

export default function SettingsView() {
  const { language, setLanguage, t } = useLanguage();
  const { theme, setTheme, homeView, setHomeView, inboxFilter, setInboxFilter } = usePreferences();

  return (
    <main className="ui-page min-h-0 flex-1 overflow-y-auto">
      <div className="grid max-w-6xl items-start gap-4 xl:grid-cols-2">
        <section aria-labelledby="settings-appearance" className="ui-surface divide-y divide-[var(--ui-divider)]">
          <h2 id="settings-appearance" className="ui-heading flex items-center gap-2 px-4 py-3">
            <Palette aria-hidden="true" className="ui-muted h-4 w-4" />
            {t('settings.appearance')}
          </h2>
          <SettingChoices<Theme> title={t('settings.theme')} value={theme} onChange={setTheme}
            choices={themes.map(({ value, Icon }) => ({
              value, label: t('settings.theme_' + value), icon: <Icon aria-hidden="true" className="h-4 w-4" />,
            }))} />
          <SettingChoices<Language> title={t('settings.language')} value={language} onChange={setLanguage}
            choices={languages.map(value => ({ value, label: t('language.' + value) }))} />
        </section>

        <section aria-labelledby="settings-workspace" className="ui-surface divide-y divide-[var(--ui-divider)]">
          <h2 id="settings-workspace" className="ui-heading flex items-center gap-2 px-4 py-3">
            <SlidersHorizontal aria-hidden="true" className="ui-muted h-4 w-4" />
            {t('settings.workspace')}
          </h2>
          <SettingChoices<HomeView> title={t('settings.home_view')} hint={t('settings.home_view_hint')}
            value={homeView} onChange={setHomeView} choices={[
              { value: 'dashboard', label: t('nav.dashboard') },
              { value: 'my-tasks', label: t('nav.my_tasks') },
            ]} />
          <SettingChoices<InboxFilter> title={t('settings.inbox_view')} value={inboxFilter} onChange={setInboxFilter} choices={[
            { value: 'all', label: t('filter.all') },
            { value: 'unread', label: t('notifications.unread_only') },
          ]} />
        </section>
        <p className="ui-meta px-1 xl:col-span-2">{t('settings.device_hint')}</p>
      </div>
    </main>
  );
}

function SettingChoices<T extends string>({ title, hint, value, choices, onChange }: {
  title: string;
  hint?: string;
  value: T;
  choices: { value: T; label: string; icon?: ReactNode }[];
  onChange: (value: T) => void;
}) {
  const id = useId();
  return (
    <div className="space-y-2 px-4 py-3">
      <div className="min-w-0">
        <h3 id={id} className="font-semibold">{title}</h3>
        {hint && <p className="ui-meta mt-0.5">{hint}</p>}
      </div>
      <div role="group" aria-labelledby={id}
        className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,6rem),1fr))] gap-1 rounded-[var(--ui-radius)] bg-[var(--ui-sidebar)] p-1">
        {choices.map(choice => (
          <button key={choice.value} type="button" className="ui-button ui-button--quiet min-w-0 px-1" aria-pressed={choice.value === value}
            onClick={() => onChange(choice.value)}>
            {choice.icon}<span className="min-w-0 [overflow-wrap:anywhere]">{choice.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
