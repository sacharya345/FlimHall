import { useLanguage } from '../i18n/useLanguage';

const CURRENT_YEAR = new Date().getFullYear();

export default function Footer({ onNavigate, translationsEnabled = true }) {
  const { t: translate } = useLanguage();
  const t = translationsEnabled ? translate : (key) => key;

  function goTo(targetView) {
    if (typeof onNavigate === 'function') {
      onNavigate(targetView);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  return (
    <footer className="site-footer" aria-label="Site footer">
      <div className="footer-grid">
        <div className="footer-col footer-brand-col">
          <div className="brand">
            <span className="brand-mark">F</span>
            <span>
              <strong>FlimHall</strong>
              <small>{t('YOUR NIGHT, YOUR SEAT')}</small>
            </span>
          </div>
          <p className="footer-about">
            {t('Modern movie theater booking platform for Oulu and Tampere cinemas. Browse showtimes, pick your seats, and book tickets online or reserve for counter pickup.')}
          </p>
        </div>

        <div className="footer-col">
          <h4>{t('Quick Links')}</h4>
          <ul className="footer-links">
            <li>
              <button type="button" onClick={() => goTo('movies')}>
                {t('Now Showing')}
              </button>
            </li>
            <li>
              <button type="button" onClick={() => goTo('retrieve')}>
                {t('Find My Booking')}
              </button>
            </li>
            <li>
              <button type="button" onClick={() => goTo('account')}>
                {t('Customer Account')}
              </button>
            </li>
            <li>
              <button type="button" onClick={() => goTo('corporate')}>
                B2B &amp; Private Showtimes
              </button>
            </li>
            <li>
              <button type="button" onClick={() => goTo('staff')}>
                Staff Portal
              </button>
            </li>
          </ul>
        </div>

        <div className="footer-col">
          <h4>{t('Cinema Locations')}</h4>
          <ul className="footer-meta-list">
            <li>
              <strong>{t('Oulu Cinema')}</strong>
              <span>Kauppurienkatu 45, 90100 Oulu, Finland</span>
              <span>Tel: +358 8 5542 3890</span>
              <span>Auditorium 1 (100 seats) · Auditorium 2 (200 seats)</span>
            </li>
            <li>
              <strong>{t('Tampere Cinema')}</strong>
              <span>Hämeenkatu 27, 33100 Tampere, Finland</span>
              <span>Tel: +358 2 2641 7520</span>
              <span>Auditorium 1 (100 seats) · Auditorium 2 (200 seats)</span>
            </li>
          </ul>
        </div>

        <div className="footer-col">
          <h4>{t('Customer Info & Contact')}</h4>
          <ul className="footer-meta-list">
            <li>
              <strong>{t('Screening Hours')}</strong>
              <span>Daily 11:00 AM – 10:00 PM (Doors open 15 min before showtime)</span>
            </li>
            <li>
              <strong>Theater Phones</strong>
              <span>Oulu: +358 8 5542 3890 · Tampere: +358 2 2641 7520</span>
            </li>
            <li>
              <strong>{t('Booking Policy')}</strong>
              <span>Max 6 tickets per payment · Cancel anytime before showtime starts</span>
            </li>
          </ul>
        </div>
      </div>

      <div className="footer-bottom">
        <span>
          © {CURRENT_YEAR} FLIMHALL <i>·</i> THE SHOW STARTS WITH YOU <i>·</i> OAMK PROJECT
        </span>
        <div className="footer-bottom-actions">
          <button type="button" onClick={() => goTo('retrieve')}>
            {t('Retrieve a booking')}
          </button>
          <button type="button" onClick={() => goTo('movies')}>
            {t('Back to top ↑')}
          </button>
        </div>
      </div>
    </footer>
  );
}
