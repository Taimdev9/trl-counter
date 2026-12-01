import { useI18n } from '../i18n';

interface HeaderProps {
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
}

export function Header({ theme, onToggleTheme }: HeaderProps) {
  const { lang, setLang, t } = useI18n();

  return (
    <header class="header">
      <div class="header__inner">
        <a href="/" class="header__brand">
          <span class="header__mark" aria-hidden="true" />
          <span class="header__name">TRL Counter</span>
        </a>

        <div class="header__controls">
          <div class="lang-switch" role="group" aria-label="Language">
            <button
              type="button"
              class={`lang-switch__btn${lang === 'ar' ? ' is-active' : ''}`}
              onClick={() => setLang('ar')}
              aria-pressed={lang === 'ar'}
            >
              ع
            </button>
            <button
              type="button"
              class={`lang-switch__btn${lang === 'en' ? ' is-active' : ''}`}
              onClick={() => setLang('en')}
              aria-pressed={lang === 'en'}
            >
              EN
            </button>
          </div>

          <button
            type="button"
            class="theme-toggle"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? t('nav.theme.light') : t('nav.theme.dark')}
            title={theme === 'dark' ? t('nav.theme.light') : t('nav.theme.dark')}
          >
            {theme === 'dark' ? '☀' : '☾'}
          </button>
        </div>
      </div>
    </header>
  );
}
