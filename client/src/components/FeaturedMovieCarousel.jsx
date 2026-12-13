import { useCallback, useEffect, useState } from 'react';
import { useLanguage } from '../i18n/useLanguage';
import { apiRequest, fetchFeaturedMovies } from '../services/api';
import './FeaturedMovieCarousel.css';

function normalizeFeaturedMovies(rawList = []) {
  if (!Array.isArray(rawList)) return [];
  return rawList.slice(0, 6).map((item) => {
    const resolvedPoster = item.poster_url || item.backdrop_url || '';
    return {
      ...item,
      age_rating: item.age_rating || 'PG-13',
      poster_url: resolvedPoster,
      backdrop_url: item.backdrop_url || resolvedPoster
    };
  });
}

function splitMovieTitle(title = '') {
  const parts = String(title).split(':');
  if (parts.length > 1) {
    return {
      mainTitle: parts[0].trim(),
      subTitle: parts.slice(1).join(':').trim()
    };
  }
  return {
    mainTitle: String(title).trim(),
    subTitle: ''
  };
}

export default function FeaturedMovieCarousel({
  catalogMovies = [],
  onBookTickets,
  onShowtimes,
  activeCatalogTab = 'now-playing',
  onCatalogTabChange,
  translationsEnabled = true
}) {
  const { t: translate } = useLanguage();
  const t = translationsEnabled
    ? translate
    : (key, values = {}) =>
        Object.entries(values).reduce(
          (message, [name, value]) => message.replaceAll(`{${name}}`, String(value)),
          key
        );
  const [featuredMovies, setFeaturedMovies] = useState([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState('');
  const [failedImages, setFailedImages] = useState({});
  const [trailerModalMovie, setTrailerModalMovie] = useState(null);
  const [detailsModalMovie, setDetailsModalMovie] = useState(null);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [detailsError, setDetailsError] = useState('');
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false
  );

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const handleChange = (event) => setPrefersReducedMotion(event.matches);
    mediaQuery.addEventListener?.('change', handleChange);
    return () => mediaQuery.removeEventListener?.('change', handleChange);
  }, []);

  const loadFeatured = useCallback(async () => {
    try {
      const apiFeatured = await fetchFeaturedMovies();
      const normalized = normalizeFeaturedMovies(apiFeatured);
      setFeaturedMovies(normalized);
      setFetchError('');
    } catch (err) {
      setFetchError(err?.message || 'Unable to load featured movies from backend.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(loadFeatured, 0);
    return () => window.clearTimeout(timer);
  }, [loadFeatured]);

  const fallbackFromCatalog = Array.isArray(catalogMovies)
    ? normalizeFeaturedMovies(
        catalogMovies.filter((m) => m.is_featured).length > 0
          ? catalogMovies.filter((m) => m.is_featured)
          : catalogMovies
      )
    : [];

  const activeList = featuredMovies.length > 0 ? featuredMovies : fallbackFromCatalog;
  const totalSlides = activeList.length;
  const safeIndex = totalSlides > 0 ? activeIndex % totalSlides : 0;
  const currentMovie = activeList[safeIndex] || null;

  const catalogMatch =
    currentMovie && Array.isArray(catalogMovies)
      ? catalogMovies.find(
          (m) =>
            (currentMovie.id && m.id === currentMovie.id) ||
            String(m.title || '').trim().toLowerCase() ===
              String(currentMovie.title || '').trim().toLowerCase()
        )
      : null;

  const targetMovie =
    currentMovie && catalogMatch
      ? {
          ...currentMovie,
          ...catalogMatch,
          id: catalogMatch.id || currentMovie.id,
          poster_url: catalogMatch.poster_url || currentMovie.poster_url,
          backdrop_url:
            catalogMatch.poster_url ||
            currentMovie.poster_url ||
            currentMovie.backdrop_url,
          trailer_url: currentMovie.trailer_url || catalogMatch.trailer_url
        }
      : currentMovie;

  const goToNext = useCallback(() => {
    if (totalSlides <= 1) return;
    setActiveIndex((prev) => (prev + 1) % totalSlides);
  }, [totalSlides]);

  const goToPrev = useCallback(() => {
    if (totalSlides <= 1) return;
    setActiveIndex((prev) => (prev - 1 + totalSlides) % totalSlides);
  }, [totalSlides]);

  useEffect(() => {
    if (isPaused || trailerModalMovie || detailsModalMovie || prefersReducedMotion || totalSlides <= 1) {
      return undefined;
    }
    const timer = window.setInterval(goToNext, 3000);
    return () => window.clearInterval(timer);
  }, [isPaused, trailerModalMovie, detailsModalMovie, prefersReducedMotion, totalSlides, goToNext]);

  useEffect(() => {
    if (!trailerModalMovie && !detailsModalMovie) return undefined;
    const handleEsc = (event) => {
      if (event.key === 'Escape') {
        setTrailerModalMovie(null);
        setDetailsModalMovie(null);
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [trailerModalMovie, detailsModalMovie]);

  function handleKeyDown(event) {
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      goToPrev();
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      goToNext();
    }
  }

  function scrollToCatalogue() {
    document.getElementById('movie-list')?.scrollIntoView({ behavior: 'smooth' });
  }

  async function openMovieDetails(movie) {
    setDetailsModalMovie(movie);
    setDetailsLoading(Boolean(movie.id));
    setDetailsError('');
    if (!movie.id) return;

    try {
      const details = await apiRequest(`/movies/${movie.id}`);
      setDetailsModalMovie((current) =>
        current?.id === movie.id ? { ...current, ...details } : current
      );
    } catch (error) {
      setDetailsError(error.message || `Could not load details for ${movie.title}.`);
    } finally {
      setDetailsLoading(false);
    }
  }

  if (!targetMovie) {
    return (
      <section className="featured-carousel-section" id="home" aria-label="Featured movies">
        <div className="featured-carousel-status" role="status">
          <span>
            {loading
              ? t('Loading featured movies from database…')
              : fetchError || t('No featured movies found in database.')}
          </span>
          {!loading && (
            <button type="button" className="text-button" onClick={loadFeatured}>
              {t('Retry')}
            </button>
          )}
        </div>
      </section>
    );
  }

  const { mainTitle, subTitle } = splitMovieTitle(targetMovie.title);
  const imageSrc = targetMovie.poster_url || targetMovie.backdrop_url || '';
  const imageKey = `${targetMovie.id || targetMovie.title}-${safeIndex}`;
  const hasImageFailed = Boolean(failedImages[imageKey]);

  return (
    <section
      className="featured-carousel-section"
      id="home"
      aria-roledescription="carousel"
      aria-label="Featured movies"
      tabIndex={0}
      onKeyDown={handleKeyDown}
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onFocus={() => setIsPaused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) {
          setIsPaused(false);
        }
      }}
    >
      {fetchError && (
        <div className="featured-carousel-status" role="status">
          <span>{fetchError}</span>
          <button type="button" className="text-button" onClick={loadFeatured}>
            Retry
          </button>
        </div>
      )}

      <div
        className={`featured-carousel-grid ${prefersReducedMotion ? 'reduced-motion' : ''}`}
        key={imageKey}
      >
        {/* Left column: movie information and actions */}
        <div className="featured-carousel-info">
          <span className="featured-eyebrow">
            <span className="featured-dot" aria-hidden="true" /> {t('FEATURED MOVIE')}
            {loading && <small className="featured-sync-tag">{t('Syncing…')}</small>}
          </span>

          <div className="featured-genre-row">
            <span className="featured-genre-text">{targetMovie.genre}</span>
            {targetMovie.age_rating && (
              <span className="featured-age-badge">{targetMovie.age_rating}</span>
            )}
          </div>

          <h1 className="featured-title">
            <span className="featured-title-main">{mainTitle}</span>
            {subTitle && <span className="featured-title-sub">{subTitle}</span>}
          </h1>

          <p className="featured-meta">
            <span>{targetMovie.duration_min} min</span>
            <span aria-hidden="true"> · </span>
            <span>{targetMovie.release_year || '2024'}</span>
          </p>

          <p className="featured-description">{targetMovie.description}</p>

          <div className="featured-actions">
            <button
              type="button"
              className="featured-btn featured-btn-primary"
              onClick={() => onBookTickets?.(targetMovie)}
            >
              {t('Book tickets')} <span className="featured-btn-icon" aria-hidden="true">↗</span>
            </button>
            <button
              type="button"
              className="featured-btn featured-btn-secondary"
              onClick={() => openMovieDetails(targetMovie)}
            >
              {t('See details')}
            </button>
          </div>

          <div className="featured-controls"           aria-label={t('Carousel navigation')}>
            <button
              type="button"
              className="featured-arrow-btn"
              onClick={goToPrev}
              aria-label={t('Previous featured movie')}
            >
              ‹
            </button>

            <div className="featured-dots" role="tablist" aria-label={t('Choose featured movie')}>
              {activeList.map((movie, idx) => (
                <button
                  key={movie.id || movie.title}
                  type="button"
                  role="tab"
                  aria-selected={idx === safeIndex}
                  aria-label={t('Show {title}', { title: movie.title })}
                  className={idx === safeIndex ? 'featured-dot-btn active' : 'featured-dot-btn'}
                  onClick={() => setActiveIndex(idx)}
                />
              ))}
            </div>

            <button
              type="button"
              className="featured-arrow-btn"
              onClick={goToNext}
              aria-label={t('Next featured movie')}
            >
              ›
            </button>
          </div>
        </div>

        {/* Right column: full-bleed landscape movie image + Watch trailer */}
        <div className="featured-carousel-media">
          <div className="featured-backdrop-frame">
            {imageSrc && !hasImageFailed ? (
              <img
                className="featured-backdrop-img"
                src={imageSrc}
                alt={`${targetMovie.title} poster`}
                onError={() =>
                  setFailedImages((prev) => ({
                    ...prev,
                    [imageKey]: true
                  }))
                }
              />
            ) : (
              <div className="featured-backdrop-fallback" aria-hidden="true">
                <span>FLIMHALL PREMIERE</span>
                <strong>{targetMovie.title}</strong>
                <small>
                  {targetMovie.genre} · {targetMovie.release_year}
                </small>
              </div>
            )}
            <div className="featured-backdrop-overlay" aria-hidden="true" />
          </div>

          <div className="featured-trailer-row">
            <button
              type="button"
              className="featured-trailer-btn"
              onClick={() => setTrailerModalMovie(targetMovie)}
            >
              <span className="trailer-play-icon" aria-hidden="true">▷</span> Watch trailer
            </button>
          </div>
        </div>
      </div>

      {/* Bottom quick-bar matching reference layout */}
      <div className="featured-bottom-bar">
        <div className="featured-bottom-tabs">
          <button
            type="button"
            className={activeCatalogTab === 'now-playing' ? 'featured-tab-pill active' : 'featured-tab-pill'}
            aria-pressed={activeCatalogTab === 'now-playing'}
            onClick={() => {
              onCatalogTabChange?.('now-playing');
              scrollToCatalogue();
            }}
          >
            {t('Now Playing')}
          </button>
          <button
            type="button"
            className={activeCatalogTab === 'coming-soon' ? 'featured-tab-pill active' : 'featured-tab-pill'}
            aria-pressed={activeCatalogTab === 'coming-soon'}
            onClick={() => {
              onCatalogTabChange?.('coming-soon');
              scrollToCatalogue();
            }}
          >
            {t('Coming Soon')}
          </button>
          <button
            type="button"
            className="featured-tab-pill"
            onClick={() => onBookTickets?.(targetMovie)}
          >
            {t('Showtimes')}
          </button>
        </div>

        <button
          type="button"
          className="featured-scroll-down"
          onClick={scrollToCatalogue}
          aria-label={t('Scroll down to movie catalogue')}
        >
          ↓
        </button>
      </div>

      {/* Trailer video modal */}
      {trailerModalMovie && (
        <div
          className="featured-trailer-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={`${trailerModalMovie.title} trailer`}
          onClick={() => setTrailerModalMovie(null)}
        >
          <div
            className="featured-trailer-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="featured-trailer-modal-head">
              <div>
                <span className="featured-eyebrow">{t('OFFICIAL TRAILER')}</span>
                <h3>{trailerModalMovie.title}</h3>
              </div>
              <button
                type="button"
                className="icon-button"
                onClick={() => setTrailerModalMovie(null)}
                aria-label={t('Close trailer')}
              >
                ×
              </button>
            </div>
            <div className="featured-trailer-video-wrap">
              {trailerModalMovie.trailer_url ? (
                <iframe
                  src={`${trailerModalMovie.trailer_url}?autoplay=1&rel=0`}
                  title={`${trailerModalMovie.title} Official Trailer`}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                />
              ) : (
                <div className="featured-trailer-unavailable">
                  <p>{t('Trailer preview is currently unavailable for {title}.', { title: trailerModalMovie.title })}</p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {detailsModalMovie && (
        <div
          className="featured-trailer-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="featured-details-title"
          onClick={() => setDetailsModalMovie(null)}
        >
          <div
            className="featured-trailer-modal featured-details-modal"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="featured-trailer-modal-head">
              <div>
                <span className="featured-eyebrow">{t('MOVIE DETAILS')}</span>
                <h3 id="featured-details-title">{detailsModalMovie.title}</h3>
              </div>
              <button
                type="button"
                className="icon-button"
                onClick={() => setDetailsModalMovie(null)}
                aria-label={t('Close movie details')}
              >
                ×
              </button>
            </div>
            <div className="featured-details-meta">
              {detailsModalMovie.genre && <span>{detailsModalMovie.genre}</span>}
              {detailsModalMovie.age_rating && <span>{detailsModalMovie.age_rating}</span>}
              {detailsModalMovie.duration_min && <span>{detailsModalMovie.duration_min} min</span>}
              {detailsModalMovie.release_year && <span>{detailsModalMovie.release_year}</span>}
            </div>
            <p className="featured-details-description">
              {detailsModalMovie.description || t('No description is available for this movie yet.')}
            </p>
            {detailsLoading && <p className="featured-details-status">{t('Loading full movie details…')}</p>}
            {detailsError && <p className="featured-details-status" role="alert">{detailsError}</p>}
            <div className="featured-details-actions">
              <button
                type="button"
                className="featured-btn featured-btn-primary"
                onClick={() => {
                  setDetailsModalMovie(null);
                  onShowtimes?.(detailsModalMovie);
                }}
              >
                {t('View showtimes')}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
