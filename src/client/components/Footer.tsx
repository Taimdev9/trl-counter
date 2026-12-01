import { useI18n } from '../i18n';

export function Footer() {
  const { t } = useI18n();
  return (
    <footer class="footer">
      <p>{t('footer.note')}</p>
    </footer>
  );
}
