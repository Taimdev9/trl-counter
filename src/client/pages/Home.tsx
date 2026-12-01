import { useEffect, useState } from 'preact/hooks';
import { useI18n } from '../i18n';

type HealthStatus = 'checking' | 'ok' | 'fail';

export function Home() {
  const { t } = useI18n();
  const [status, setStatus] = useState<HealthStatus>('checking');

  useEffect(() => {
    let cancelled = false;
    fetch('/api/health')
      .then((res) => (res.ok ? res.json() : Promise.reject(res.status)))
      .then(() => !cancelled && setStatus('ok'))
      .catch(() => !cancelled && setStatus('fail'));
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div class="home">
      <section class="hero">
        <h1 class="hero__title">{t('app.name')}</h1>
        <p class="hero__tagline">{t('app.tagline')}</p>
        <p class="hero__description">{t('app.description')}</p>
      </section>

      <section class="status-card">
        <h2 class="status-card__title">{t('status.title')}</h2>
        <div class="status-card__row">
          <span class="badge">{t('status.phase')}</span>
          <p class="status-card__desc">{t('status.phase.desc')}</p>
        </div>
        <div class={`worker-status worker-status--${status}`}>
          <span class="worker-status__dot" aria-hidden="true" />
          <span>
            {status === 'checking' && t('status.worker.checking')}
            {status === 'ok' && t('status.worker.ok')}
            {status === 'fail' && t('status.worker.fail')}
          </span>
        </div>
      </section>
    </div>
  );
}
