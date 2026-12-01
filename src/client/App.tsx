import { I18nProvider } from './i18n';
import { useTheme } from './hooks/useTheme';
import { Header } from './components/Header';
import { Footer } from './components/Footer';
import { Home } from './pages/Home';

export function App() {
  return (
    <I18nProvider>
      <Shell />
    </I18nProvider>
  );
}

function Shell() {
  const { theme, setTheme } = useTheme();
  const toggleTheme = () => setTheme(theme === 'light' ? 'dark' : 'light');

  return (
    <div class="app">
      <Header theme={theme} onToggleTheme={toggleTheme} />
      <main class="main">
        <Home />
      </main>
      <Footer />
    </div>
  );
}
