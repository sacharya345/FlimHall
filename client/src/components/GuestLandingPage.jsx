import { useLanguage } from '../i18n/useLanguage';
import './GuestLandingPage.css';

function posterFor(movie) {
  return movie?.backdrop_url || movie?.poster_url || '';
}

function MembershipForm({ email, onEmailChange, onSubmit, compact = false }) {
  const { t } = useLanguage();

  return (
    <form className={`membership-form${compact ? ' compact' : ''}`} onSubmit={onSubmit}>
      <label className="sr-only" htmlFor={compact ? 'membership-email-footer' : 'membership-email'}>
        {t('Email address')}
      </label>
      <input
        id={compact ? 'membership-email-footer' : 'membership-email'}
        type="email"
        autoComplete="email"
        placeholder={t('Email address')}
        value={email}
        onChange={(event) => onEmailChange(event.target.value)}
        required
      />
      <button className="membership-submit" type="submit">
        {t('Get started')} <span aria-hidden="true">›</span>
      </button>
    </form>
  );
}

export default function GuestLandingPage({
  movies,
  visibleMovies,
  catalogTab,
  onCatalogTabChange,
  onMovieSelect,
  membershipEmail,
  onMembershipEmailChange,
  onMembershipSubmit,
  search,
  onSearchChange,
  genre,
  onGenreChange,
  genres
}) {
  const { locale, t } = useLanguage();
  const collageMovies = [...movies].filter(posterFor).slice(0, 12);

  return (
    <div className="guest-landing">
      <section className="guest-hero" aria-labelledby="guest-hero-title">
        <div className="guest-hero-collage" aria-hidden="true">
          {collageMovies.map((movie, index) => (
            <div className="guest-hero-poster" key={movie.id || movie.title} style={{ '--poster-index': index }}>
              <img src={posterFor(movie)} alt="" />
            </div>
          ))}
        </div>
        <div className="guest-hero-shade" aria-hidden="true" />
        <div className="guest-hero-content">
          <span className="guest-eyebrow">{t('FLIMHALL MEMBERSHIP')}</span>
          <h1 id="guest-hero-title">{t('Better movie nights start here.')}</h1>
          <p>{t('Discover films, choose your seats, and book at FlimHall cinemas in Oulu and Tampere.')}</p>
          <strong>{t('Free membership. Pay only for the tickets you book.')}</strong>
          <div className="guest-membership-start">
            <p>{t('Enter your email to create your FlimHall membership.')}</p>
            <MembershipForm
              email={membershipEmail}
              onEmailChange={onMembershipEmailChange}
              onSubmit={onMembershipSubmit}
            />
          </div>
        </div>
        <a className="guest-hero-scroll" href="#guest-trending" aria-label={t('Explore films')}>
          ↓
        </a>
      </section>

      <section className="guest-section guest-trending" id="guest-trending" aria-labelledby="guest-trending-title">
        <div className="guest-section-heading">
          <div>
            <span className="guest-eyebrow">{t('AT FLIMHALL')}</span>
            <h2 id="guest-trending-title">{t('Find your next film.')}</h2>
          </div>
          <div className="guest-catalog-tabs" role="group" aria-label={t('Movie catalogue')}>
            <button
              type="button"
              className={catalogTab === 'now-playing' ? 'active' : ''}
              aria-pressed={catalogTab === 'now-playing'}
              onClick={() => onCatalogTabChange('now-playing')}
            >
              {t('Now Playing')}
            </button>
            <button
              type="button"
              className={catalogTab === 'coming-soon' ? 'active' : ''}
              aria-pressed={catalogTab === 'coming-soon'}
              onClick={() => onCatalogTabChange('coming-soon')}
            >
              {t('Coming Soon')}
            </button>
          </div>
        </div>

        <div className="guest-catalog-tools">
          <label>
            <span className="sr-only">{t('Search movies by title')}</span>
            <input
              type="search"
              value={search}
              onChange={(event) => onSearchChange(event.target.value)}
              placeholder={t('Search by movie title')}
            />
          </label>
          <label>
            <span className="sr-only">{t('Filter by genre')}</span>
            <select value={genre} onChange={(event) => onGenreChange(event.target.value)}>
              <option value="">{t('All genres')}</option>
              {genres.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
          </label>
        </div>

        {visibleMovies.length ? (
          <div className="guest-film-row">
            {visibleMovies.slice(0, 8).map((movie, index) => (
              <button
                type="button"
                className="guest-film-card"
                key={movie.id || movie.title}
                onClick={() => onMovieSelect(movie)}
                aria-label={t('View details for {title}', { title: movie.title })}
              >
                <span className="guest-film-rank" aria-hidden="true">{index + 1}</span>
                <span className="guest-film-poster">
                  {posterFor(movie) ? (
                    <img src={posterFor(movie)} alt="" loading="lazy" />
                  ) : (
                    <span className="guest-film-placeholder">{movie.title}</span>
                  )}
                  {movie.release_date && (
                    <span className="guest-film-date">
                      {new Intl.DateTimeFormat(locale, { month: 'short', year: 'numeric' })
                        .format(new Date(`${movie.release_date}T00:00:00`))}
                    </span>
                  )}
                </span>
                <span className="guest-film-copy">
                  <strong>{movie.title}</strong>
                  <small>{movie.genre} · {movie.duration_min} min</small>
                </span>
              </button>
            ))}
          </div>
        ) : (
          <p className="guest-empty-state">
            {catalogTab === 'coming-soon'
              ? t('No upcoming releases match your search. Try another title or genre.')
              : t('No movies match your search. Try another title or genre.')}
          </p>
        )}
      </section>

      <section className="guest-section guest-benefits" aria-labelledby="guest-benefits-title">
        <div className="guest-section-heading">
          <div>
            <span className="guest-eyebrow">{t('MADE FOR MOVIE NIGHTS')}</span>
            <h2 id="guest-benefits-title">{t('More ways to enjoy FlimHall.')}</h2>
          </div>
        </div>
        <div className="guest-benefit-grid">
          <article>
            <span className="guest-benefit-icon" aria-hidden="true">▦</span>
            <h3>{t('Choose your seat')}</h3>
            <p>{t('See the auditorium seat map and select available seats before you book.')}</p>
          </article>
          <article>
            <span className="guest-benefit-icon" aria-hidden="true">↗</span>
            <h3>{t('Flexible ways to pay')}</h3>
            <p>{t('Pay online, or sign in to reserve seats and pay at the cinema counter.')}</p>
          </article>
          <article>
            <span className="guest-benefit-icon" aria-hidden="true">✦</span>
            <h3>{t('See what is coming soon')}</h3>
            <p>{t('Browse upcoming releases and check their release dates in one place.')}</p>
          </article>
          <article>
            <span className="guest-benefit-icon" aria-hidden="true">♿</span>
            <h3>{t('Accessible seating')}</h3>
            <p>{t('Find wheelchair-accessible open spaces when selecting seats.')}</p>
          </article>
        </div>
      </section>

      <section className="guest-section guest-faq" aria-labelledby="guest-faq-title">
        <span className="guest-eyebrow">{t('GOOD TO KNOW')}</span>
        <h2 id="guest-faq-title">{t('Frequently asked questions')}</h2>
        <div className="guest-faq-list">
          {[
            ['What is FlimHall?', 'FlimHall lets you browse films, choose a screening, and book seats at cinemas in Oulu and Tampere.'],
            ['How much does membership cost?', 'Creating a FlimHall account is free. Ticket prices are shown for each screening before you book.'],
            ['Where can I watch?', 'FlimHall has cinema locations in Oulu and Tampere. Choose a location to explore its auditoriums.'],
            ['How do I cancel a booking?', 'You can cancel up to two hours before showtime. Eligible online payments are refunded to the original payment method.'],
            ['Can I reserve seats and pay at the counter?', 'Yes. Sign in to your customer account to reserve up to six seats and pay at the counter at least two hours before showtime.'],
            ['Are wheelchair spaces available?', 'Yes. Open wheelchair spaces can be selected in the seat map, subject to availability.']
          ].map(([question, answer]) => (
            <details key={question}>
              <summary>{t(question)}<span aria-hidden="true">+</span></summary>
              <p>{t(answer)}</p>
            </details>
          ))}
        </div>
      </section>

      <section className="guest-membership-footer" aria-labelledby="guest-membership-footer-title">
        <h2 id="guest-membership-footer-title">{t('Ready for your next movie night?')}</h2>
        <p>{t('Create a free FlimHall account to manage your bookings and reserve seats at the counter.')}</p>
        <MembershipForm
          compact
          email={membershipEmail}
          onEmailChange={onMembershipEmailChange}
          onSubmit={onMembershipSubmit}
        />
      </section>
    </div>
  );
}
