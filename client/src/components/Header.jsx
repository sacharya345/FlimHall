import { useLanguage } from '../i18n/useLanguage';

export default function Header({
  isAuthenticated,
  customerAccount,
  activeView,
  showBack,
  language,
  languages,
  onLanguageChange,
  onNavigate,
  onBackToMovies,
  onSignIn
}) {
  const { t } = useLanguage();

  return (
    <header className="topbar">
      <a className="brand" href="#home" onClick={onBackToMovies}>
        <span className="brand-mark">F</span>
        <span>
          <strong>FlimHall</strong>
          <small>{t('YOUR NIGHT, YOUR SEAT')}</small>
        </span>
      </a>
      <div className="header-actions">
        {showBack && (
          <button type="button" className="header-back" onClick={onBackToMovies}>
            <span aria-hidden="true">←</span> {t('Back to movies')}
          </button>
        )}
        {isAuthenticated ? (
          <nav className="nav" aria-label={t('Main navigation')}>
            <button
              className={activeView === 'movies' ? 'nav-link active' : 'nav-link'}
              onClick={onBackToMovies}
            >
              {t('Movies')}
            </button>
            <button
              className={activeView === 'corporate' ? 'nav-link active' : 'nav-link'}
              onClick={() => onNavigate('corporate')}
            >
              {t('Private Showtimes (B2B)')}
            </button>
            <button
              className={activeView === 'retrieve' ? 'nav-link active' : 'nav-link'}
              onClick={() => onNavigate('retrieve')}
            >
              {t('Find booking')}
            </button>
            <button
              className={activeView === 'account' ? 'nav-link active' : 'nav-link'}
              onClick={() => onNavigate('account')}
            >
              {customerAccount ? `Account (${customerAccount.name})` : t('Customer Account')}
            </button>
            <button
              className={activeView === 'staff' ? 'nav-link active' : 'nav-link'}
              onClick={() => onNavigate('staff')}
            >
              {t('Staff')}
            </button>
          </nav>
        ) : (
          <>
            <label className="language-picker">
              <span className="sr-only">{t('Language')}</span>
              <select
                aria-label={t('Language')}
                value={language}
                onChange={(event) => onLanguageChange(event.target.value)}
              >
                {Object.entries(languages).map(([code, name]) => (
                  <option key={code} value={code}>{name}</option>
                ))}
              </select>
            </label>
            <button type="button" className="header-cta" onClick={onSignIn}>
                {t('Sign in / Sign up')}
            </button>
          </>
        )}
        {isAuthenticated && (
          <a className="header-cta" href="#movie-list" onClick={() => onNavigate('movies')}>
            {t('Book tickets')} <span aria-hidden="true">↗</span>
          </a>
        )}
      </div>
    </header>
  );
}
