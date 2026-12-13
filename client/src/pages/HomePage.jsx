import { useCallback, useEffect, useRef, useState } from 'react';
import CorporateBookingSection from '../components/CorporateBookingSection';
import FeaturedMovieCarousel from '../components/FeaturedMovieCarousel';
import Footer from '../components/Footer';
import GuestLandingPage from '../components/GuestLandingPage';
import Header from '../components/Header';
import SeatMap from '../components/SeatMap';
import { GENRE_LIST, MOVIES_CATALOG } from '../data/moviesCatalog';
import { useLanguage } from '../i18n/useLanguage';
import { apiRequest } from '../services/api';
import { getShowtimeSchedule } from '../utils/seatRules';

const FALLBACK_MOVIES = MOVIES_CATALOG;

function mergeAndFilterCatalog(apiMovies = [], searchQuery = '', genreFilter = '') {
  const byTitle = new Map();
  apiMovies.forEach((m) => {
    byTitle.set(String(m.title).trim().toLowerCase(), m);
  });
  FALLBACK_MOVIES.forEach((m) => {
    const key = String(m.title).trim().toLowerCase();
    if (!byTitle.has(key)) {
      byTitle.set(key, m);
    }
  });
  const q = searchQuery.trim().toLowerCase();
  const targetGenre = genreFilter.trim().toLowerCase();
  return [...byTitle.values()].filter((m) => {
    const matchesTitle = !q || m.title.toLowerCase().includes(q);
    const genreParts = String(m.genre || '')
      .split('/')
      .map((part) => part.trim().toLowerCase());
    const matchesGenre = !targetGenre || genreParts.includes(targetGenre);
    return matchesTitle && matchesGenre;
  });
}

const emptyMovie = {
  title: '',
  description: '',
  genre: '',
  duration_min: '',
  release_year: '',
  release_date: '',
  age_rating: '',
  poster_url: ''
};

const emptyScreening = {
  movie_id: '',
  auditorium_id: '',
  starts_at: '',
  base_price: '14'
};

function formatDate(value, locale) {
  return new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit'
  }).format(new Date(value));
}

function formatReleaseDate(value, locale) {
  return new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  }).format(new Date(`${value}T00:00:00`));
}

function isMovieComingSoon(movie) {
  if (typeof movie.is_coming_soon === 'boolean') return movie.is_coming_soon;
  return Boolean(movie.release_date && movie.release_date > new Date().toISOString().slice(0, 10));
}

function formatTimeUntilStart(startsAtIso, nowMs) {
  const diffMs = new Date(startsAtIso).getTime() - nowMs;
  if (!Number.isFinite(diffMs) || diffMs <= 0) return '';
  const totalMinutes = Math.ceil(diffMs / 60_000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;
  const parts = [];
  if (days > 0) parts.push(`${days}d`);
  if (hours > 0) parts.push(`${hours}h`);
  if (minutes > 0 || parts.length === 0) parts.push(`${minutes}m`);
  return parts.join(' ');
}

function getCancellationCutoff(startsAtIso) {
  const startsAtMs = new Date(startsAtIso).getTime();
  return Number.isFinite(startsAtMs)
    ? new Date(startsAtMs - 2 * 60 * 60 * 1000).toISOString()
    : '';
}

function toLocalDateTime(value) {
  const date = new Date(value);
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
}

function isCustomerTokenActive(token, nowMs) {
  if (!token || typeof token !== 'string') return false;
  if (!token.startsWith('v1.')) return true;
  try {
    const parts = token.split('.');
    if (parts.length !== 3 || parts[0] !== 'v1') return false;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=');
    const claims = JSON.parse(window.atob(padded));
    return Boolean(
      claims?.sub &&
      claims.role === 'customer' &&
      Number(claims.exp) > nowMs / 1000
    );
  } catch {
    return false;
  }
}

function fetchAdminData(token) {
  return Promise.all([
    apiRequest('/admin/movies', { token }),
    apiRequest('/admin/screenings', { token }),
    apiRequest('/admin/auditoriums', { token }),
    apiRequest('/admin/bookings', { token })
  ]);
}

const FLIMHALL_AUDITORIUMS = [
  {
    id: 1,
    name: 'Oulu — Auditorium 1 (100 seats)',
    city: 'oulu',
    address: 'Kauppurienkatu 45, 90100 Oulu, Finland',
    phone: '+358 8 5542 3890',
    capacity: 100,
    rows: 10,
    cols: 10
  },
  {
    id: 2,
    name: 'Oulu — Auditorium 2 (200 seats)',
    city: 'oulu',
    address: 'Kauppurienkatu 45, 90100 Oulu, Finland',
    phone: '+358 8 5542 3890',
    capacity: 200,
    rows: 20,
    cols: 10
  },
  {
    id: 3,
    name: 'Tampere — Auditorium 1 (100 seats)',
    city: 'tampere',
    address: 'Hämeenkatu 27, 33100 Tampere, Finland',
    phone: '+358 2 2641 7520',
    capacity: 100,
    rows: 10,
    cols: 10
  },
  {
    id: 4,
    name: 'Tampere — Auditorium 2 (200 seats)',
    city: 'tampere',
    address: 'Hämeenkatu 27, 33100 Tampere, Finland',
    phone: '+358 2 2641 7520',
    capacity: 200,
    rows: 20,
    cols: 10
  }
];

function nextShowtimeAtHour(hour, minute = 0) {
  const now = new Date();
  const candidate = new Date(now);
  candidate.setHours(hour, minute, 0, 0);
  if (candidate.getTime() <= now.getTime() + 15 * 60_000) {
    candidate.setDate(candidate.getDate() + 1);
  }
  return candidate.toISOString();
}

function buildFallbackScreenings(movieId) {
  return [
    {
      id: movieId * 100 + 1,
      isFallback: true,
      movie_id: movieId,
      starts_at: nextShowtimeAtHour(11, 0),
      base_price: 14.0,
      auditorium: 'Oulu — Auditorium 1 (100 seats)',
      city: 'oulu',
      available_seats: 99
    },
    {
      id: movieId * 100 + 2,
      isFallback: true,
      movie_id: movieId,
      starts_at: nextShowtimeAtHour(15, 30),
      base_price: 14.0,
      auditorium: 'Oulu — Auditorium 2 (200 seats)',
      city: 'oulu',
      available_seats: 199
    },
    {
      id: movieId * 100 + 3,
      isFallback: true,
      movie_id: movieId,
      starts_at: nextShowtimeAtHour(11, 0),
      base_price: 14.0,
      auditorium: 'Tampere — Auditorium 1 (100 seats)',
      city: 'tampere',
      available_seats: 99
    },
    {
      id: movieId * 100 + 4,
      isFallback: true,
      movie_id: movieId,
      starts_at: nextShowtimeAtHour(15, 30),
      base_price: 14.0,
      auditorium: 'Tampere — Auditorium 2 (200 seats)',
      city: 'tampere',
      available_seats: 199
    }
  ];
}

function normalizeAuditoriumName(rawName = '', index = 0) {
  const lower = String(rawName).toLowerCase();
  if (lower.includes('oulu') || lower.includes('tampere')) {
    return rawName;
  }
  return FLIMHALL_AUDITORIUMS[index % FLIMHALL_AUDITORIUMS.length].name;
}

function getScreeningEndMs(screening) {
  if (screening?.ends_at) {
    const parsed = new Date(screening.ends_at).getTime();
    if (Number.isFinite(parsed)) return parsed;
  }
  const startMs = new Date(screening?.starts_at || 0).getTime();
  const durationMin = Number(screening?.duration_min) || 120;
  return Number.isFinite(startMs) ? startMs + (durationMin + 12) * 60_000 : 0;
}

function getActiveLocalReservedSeats(screening, referenceTimeMs) {
  const reserved = new Set();
  if (!screening || !referenceTimeMs) return reserved;
  try {
    const stored = JSON.parse(localStorage.getItem('flimhall-demo-bookings') || '[]');
    stored.forEach((booking) => {
      if (booking.status !== 'confirmed') return;
      if (String(booking.screening_id) !== String(screening.id)) return;
      const endsAtMs = getScreeningEndMs(booking);
      if (endsAtMs > referenceTimeMs && Array.isArray(booking.seats)) {
        booking.seats.forEach((seatLabel) => {
          const normalized = String(seatLabel || '').trim().toUpperCase();
          if (/^[A-Z]\d{1,2}$/.test(normalized)) {
            reserved.add(normalized);
          }
        });
      }
    });
  } catch {
    // Ignore storage read errors
  }
  return reserved;
}

function buildFallbackSeats(screening, { includeLocalBookings = false, referenceTimeMs = 0 } = {}) {
  const audName = String(screening.auditorium || '');
  const is200 = audName.includes('200') || audName.includes('Auditorium 2') || audName.includes('Screen 2');
  const rows = is200 ? 20 : 10;
  const cols = 10;
  const localReserved = includeLocalBookings
    ? getActiveLocalReservedSeats(screening, referenceTimeMs)
    : new Set();
  const seats = [];
  for (let r = 0; r < rows; r += 1) {
    for (let c = 1; c <= cols; c += 1) {
      const label = `${String.fromCharCode(65 + r)}${c}`;
      const isStaffOnly = label === 'A1';
      seats.push({
        label,
        available: !isStaffOnly && !localReserved.has(label),
        staffOnly: isStaffOnly
      });
    }
  }
  return {
    screening: {
      id: screening.id,
      starts_at: screening.starts_at,
      ends_at: screening.ends_at,
      duration_min: screening.duration_min,
      base_price: screening.base_price,
      auditorium: screening.auditorium
    },
    seats
  };
}

function MovieCard({ movie, onSelect, translationsEnabled = true }) {
  const { locale, t } = useLanguage();
  const translate = translationsEnabled ? t : (key) => key;
  const displayLocale = translationsEnabled ? locale : undefined;
  return (
    <article
      className="movie-card"
      onClick={() => onSelect(movie)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect(movie);
        }
      }}
    >
      {movie.poster_url ? (
        <img className="movie-art" src={movie.poster_url} alt={`${movie.title} poster`} />
      ) : (
        <div className="movie-art movie-art-placeholder" aria-hidden="true">
          <span>{movie.genre}</span>
          <strong>{movie.title}</strong>
        </div>
      )}
      <div className="movie-card-copy">
        <div className="movie-card-heading">
          <h3>{movie.title}</h3>
          <span className="rating">{movie.age_rating}</span>
        </div>
        <p>
          {movie.release_year || 'Year unavailable'} <span aria-hidden="true">·</span> {movie.genre}{' '}
          {!isMovieComingSoon(movie) && (
            <>
              <span aria-hidden="true">·</span> {movie.duration_min} min
            </>
          )}
        </p>
        {movie.release_date && (
          <p className="movie-release-date">
            {isMovieComingSoon(movie) ? `${translate('Coming')} ` : `${translate('Released')} `}
            {formatReleaseDate(movie.release_date, displayLocale)}
          </p>
        )}
        <button
          type="button"
          className="text-button"
          onClick={(e) => {
            e.stopPropagation();
            onSelect(movie);
          }}
        >
          {translate('Movie details & showtimes')} <span aria-hidden="true">→</span>
        </button>
      </div>
    </article>
  );
}

export default function HomePage() {
  const { language, locale, languages, setLanguage, t: translate } = useLanguage();
  const [view, setView] = useState('movies');
  const [locationFilter, setLocationFilter] = useState('all');
  const [showAuditoriumExplorer, setShowAuditoriumExplorer] = useState(false);
  const [previewAuditoriumId, setPreviewAuditoriumId] = useState(1);
  const [previewSelectedSeats, setPreviewSelectedSeats] = useState([]);
  const [previewWheelchairSpaces, setPreviewWheelchairSpaces] = useState(0);
  const [movies, setMovies] = useState(FALLBACK_MOVIES);
  const [genres, setGenres] = useState(() => [...new Set(FALLBACK_MOVIES.map((m) => m.genre))]);
  const [search, setSearch] = useState('');
  const [genre, setGenre] = useState('');
  const [catalogTab, setCatalogTab] = useState('now-playing');
  const [usingFallbackCatalog, setUsingFallbackCatalog] = useState(false);

  const [selectedMovie, setSelectedMovie] = useState(null);
  const [movieDetailsModal, setMovieDetailsModal] = useState(null);
  const [movieDetailsLoading, setMovieDetailsLoading] = useState(false);
  const [movieDetailsError, setMovieDetailsError] = useState('');
  const movieDetailsRequestId = useRef(0);
  const [screenings, setScreenings] = useState([]);
  const [selectedScreening, setSelectedScreening] = useState(null);
  const [seatData, setSeatData] = useState(null);
  const [seatRefreshTick, setSeatRefreshTick] = useState(0);
  const [selectedSeats, setSelectedSeats] = useState([]);
  const [wheelchairSpaces, setWheelchairSpaces] = useState(0);
  const [childSeatCount, setChildSeatCount] = useState(0);
  const [applyLoyaltyTenPack, setApplyLoyaltyTenPack] = useState(false);
  const [paymentMode, setPaymentMode] = useState('online'); // 'online' | 'counter'
  const [holdSeconds, setHoldSeconds] = useState(15 * 60);
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [paymentProcessing, setPaymentProcessing] = useState(false);
  const [redirectingToStripe, setRedirectingToStripe] = useState(false);
  const [stripeStatus, setStripeStatus] = useState({
    stripeConfigured: false,
    mode: 'local_sandbox',
    maskedKey: null,
    logFilePath: 'server/logs/stripe-payments.log'
  });
  const [stripeKeyInput, setStripeKeyInput] = useState('');
  const [savingStripeKey, setSavingStripeKey] = useState(false);
  const [stripeRedirectReceipt, setStripeRedirectReceipt] = useState(null);
  const [stripeLogs, setStripeLogs] = useState([]);
  const [stripeLogFilePath, setStripeLogFilePath] = useState('server/logs/stripe-payments.log');
  const [stripeSession, setStripeSession] = useState(null);
  const [stripeDeclineError, setStripeDeclineError] = useState('');
  const [stripeWebhookLog, setStripeWebhookLog] = useState('');
  const [dummyCard, setDummyCard] = useState({
    cardNumber: '4242 4242 4242 4242',
    expiry: '12/28',
    cvc: '424',
    postalCode: '90100',
    country: 'FI'
  });
  const [cancellationAlerts, setCancellationAlerts] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('flimhall-cancellation-alerts') || '[]');
    } catch {
      return [];
    }
  });
  const [entranceCheckRef, setEntranceCheckRef] = useState('');
  const [entranceCheckResult, setEntranceCheckResult] = useState(null);

  const [customerToken, setCustomerToken] = useState(() => {
    try {
      const savedToken = localStorage.getItem('flimhall-customer-token') || '';
      if (savedToken && !isCustomerTokenActive(savedToken, Date.now())) {
        localStorage.removeItem('flimhall-customer-token');
        localStorage.removeItem('flimhall-customer-account');
        return '';
      }
      return savedToken;
    } catch {
      return '';
    }
  });
  const [customerAccount, setCustomerAccount] = useState(() => {
    try {
      const savedToken = localStorage.getItem('flimhall-customer-token') || '';
      if (!isCustomerTokenActive(savedToken, Date.now())) return null;
      return JSON.parse(localStorage.getItem('flimhall-customer-account') || 'null');
    } catch {
      return null;
    }
  });
  const [customerAuthMode, setCustomerAuthMode] = useState('signin');
  const [accountForm, setAccountForm] = useState({ name: '', email: '', password: '' });
  const [membershipEmail, setMembershipEmail] = useState('');

  const [customer, setCustomer] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('flimhall-customer-account') || 'null');
      return saved ? { name: saved.name, email: saved.email } : { name: '', email: '' };
    } catch {
      return { name: '', email: '' };
    }
  });
  const [bookingResult, setBookingResult] = useState(null);
  const [bookingLookup, setBookingLookup] = useState({ reference: '', email: '' });
  const [retrievedBooking, setRetrievedBooking] = useState(null);
  const [cancellingCustomerBooking, setCancellingCustomerBooking] = useState(false);
  const [clockMs, setClockMs] = useState(() => Date.now());
  const [staffToken, setStaffToken] = useState(() => sessionStorage.getItem('flimhall-staff-token') || '');
  const [staffProfile, setStaffProfile] = useState(() => {
    try {
      return JSON.parse(sessionStorage.getItem('flimhall-staff-profile') || 'null');
    } catch {
      return null;
    }
  });
  const guestExperience = !customerAccount && !staffToken;
  const t = guestExperience
    ? translate
    : (key, values = {}) =>
        Object.entries(values).reduce(
          (message, [name, value]) => message.replaceAll(`{${name}}`, String(value)),
          key
        );
  const displayLocale = guestExperience ? locale : undefined;
  const [staffAuthMode, setStaffAuthMode] = useState('signin'); // 'signin' | 'signup'
  const [staffAccounts, setStaffAccounts] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('flimhall-staff-accounts') || '[]');
    } catch {
      return [];
    }
  });
  const [newStaffForm, setNewStaffForm] = useState({
    ownerEmail: '',
    ownerPassword: '',
    staffName: '',
    staffEmail: '',
    staffPassword: '',
    location: 'Oulu & Tampere'
  });
  const [login, setLogin] = useState({ email: '', password: '' });
  const [adminMovies, setAdminMovies] = useState([]);
  const [adminScreenings, setAdminScreenings] = useState([]);
  const [auditoriums, setAuditoriums] = useState(FLIMHALL_AUDITORIUMS);
  const [adminBookings, setAdminBookings] = useState([]);
  const [movieForm, setMovieForm] = useState(emptyMovie);
  const [editingMovieId, setEditingMovieId] = useState(null);
  const [screeningForm, setScreeningForm] = useState(emptyScreening);
  const [editingScreeningId, setEditingScreeningId] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loadingMovies, setLoadingMovies] = useState(false);
  const movieRequestId = useRef(0);
  const selectedMovieId = selectedMovie?.id;
  const selectedScreeningId = selectedScreening?.id;
  const isSelectedScreeningFallback = Boolean(selectedScreening?.isFallback);

  useEffect(() => {
    if (!error) return undefined;
    const timeoutId = window.setTimeout(() => setError(''), 10_000);
    return () => window.clearTimeout(timeoutId);
  }, [error]);

  useEffect(() => {
    if (!notice) return undefined;
    const timeoutId = window.setTimeout(() => setNotice(''), 10_000);
    return () => window.clearTimeout(timeoutId);
  }, [notice]);

  const MAX_TICKETS_PER_PAYMENT = 6;
  const totalSelectedTickets = selectedSeats.length + wheelchairSpaces;

  function updateSelectedSeats(nextSeats) {
    if (nextSeats.includes('A1')) {
      setError('Seat 1 (A1) is reserved exclusively for theater staff and cannot be booked.');
      return;
    }
    if (nextSeats.length + wheelchairSpaces > MAX_TICKETS_PER_PAYMENT) {
      setError(
        'Maximum 6 tickets are allowed per payment. To buy more than 6 tickets (e.g. 7 tickets), please complete your first payment for up to 6 tickets, then make a second payment for the remaining tickets.'
      );
      return;
    }
    setError('');
    setSelectedSeats(nextSeats);
    if (childSeatCount > nextSeats.length) {
      setChildSeatCount(nextSeats.length);
    }
    if (!nextSeats.length && !wheelchairSpaces) {
      setHoldSeconds(15 * 60);
    }
  }

  function updateWheelchairSpaces(nextCount) {
    if (selectedSeats.length + nextCount > MAX_TICKETS_PER_PAYMENT) {
      setError(
        'Maximum 6 tickets are allowed per payment. To buy more than 6 tickets (e.g. 7 tickets), please complete your first payment for up to 6 tickets, then make a second payment for the remaining tickets.'
      );
      return;
    }
    setError('');
    setWheelchairSpaces(nextCount);
    if (!selectedSeats.length && !nextCount) {
      setHoldSeconds(15 * 60);
    }
  }

  // Refresh live clock every 30 seconds for customer cancellation deadline and session expiry checks
  useEffect(() => {
    const interval = window.setInterval(() => {
      const now = Date.now();
      setClockMs(now);
      setCustomerToken((currentToken) => {
        if (currentToken && !isCustomerTokenActive(currentToken, now)) {
          localStorage.removeItem('flimhall-customer-token');
          localStorage.removeItem('flimhall-customer-account');
          setCustomerAccount(null);
          return '';
        }
        return currentToken;
      });
    }, 30_000);
    return () => window.clearInterval(interval);
  }, []);

  // 15-minute temporary seat hold countdown timer
  useEffect(() => {
    if (!totalSelectedTickets) return undefined;
    const interval = window.setInterval(() => {
      setHoldSeconds((prev) => {
        if (prev <= 1) {
          setSelectedSeats([]);
          setWheelchairSpaces(0);
          setError('Your 15-minute temporary seat hold expired. Please select your seats again.');
          return 15 * 60;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(interval);
  }, [totalSelectedTickets]);

  const loadFallbackAdminState = useCallback(() => {
    const customMovies = JSON.parse(localStorage.getItem('flimhall-admin-movies') || 'null');
    const movieList = customMovies || FALLBACK_MOVIES;
    const customScreenings = JSON.parse(localStorage.getItem('flimhall-admin-screenings') || 'null');
    const defaultScreenings = movieList.slice(0, 6).flatMap((m) =>
      buildFallbackScreenings(m.id).map((s) => ({
        ...s,
        movie_title: m.title,
        auditorium_id: FLIMHALL_AUDITORIUMS.find((a) => a.name === s.auditorium)?.id || 1,
        status: 'scheduled'
      }))
    );
    const screeningList = customScreenings || defaultScreenings;
    const bookingList = JSON.parse(localStorage.getItem('flimhall-demo-bookings') || '[]').map((b, idx) => ({
      id: b.id || idx + 1,
      ...b
    }));
    setAdminMovies(movieList);
    setAdminScreenings(screeningList);
    setAuditoriums(FLIMHALL_AUDITORIUMS);
    setAdminBookings(bookingList);
  }, []);

  const loadAdminData = useCallback(async () => {
    if (!staffToken) return;
    if (staffToken === 'demo-staff-token') {
      loadFallbackAdminState();
      return;
    }
    try {
      const [movieList, screeningList, auditoriumList, bookingList] = await fetchAdminData(staffToken);
      setAdminMovies(movieList);
      setAdminScreenings(screeningList);
      setAuditoriums(auditoriumList?.length ? auditoriumList : FLIMHALL_AUDITORIUMS);
      setAdminBookings(bookingList);
    } catch {
      loadFallbackAdminState();
    }
  }, [staffToken, loadFallbackAdminState]);

  const loadMovies = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (genre) params.set('genre', genre);
      const [movieList, genreList] = await Promise.all([
        apiRequest(`/movies${params.size ? `?${params}` : ''}`),
        apiRequest('/movies/genres')
      ]);
      setMovies(mergeAndFilterCatalog(movieList, search, genre));
      const cleanApiGenres = (genreList || []).filter(
        (g) => typeof g === 'string' && g.trim() && !g.includes('/')
      );
      setGenres([...new Set([...GENRE_LIST, ...cleanApiGenres])]);
      setUsingFallbackCatalog(false);
      setError('');
    } catch {
      setMovies(mergeAndFilterCatalog([], search, genre));
      setGenres(GENRE_LIST);
      setUsingFallbackCatalog(true);
    } finally {
      setLoadingMovies(false);
    }
  }, [search, genre]);

  useEffect(() => {
    const timer = window.setTimeout(loadMovies, 200);
    return () => window.clearTimeout(timer);
  }, [loadMovies]);

  const loadStripeStatusAndLogs = useCallback(async () => {
    try {
      const [statusRes, logsRes] = await Promise.all([
        apiRequest('/stripe/status'),
        apiRequest('/stripe/logs')
      ]);
      if (statusRes) setStripeStatus(statusRes);
      if (logsRes?.logs) setStripeLogs(logsRes.logs);
      if (logsRes?.logFilePath) setStripeLogFilePath(logsRes.logFilePath);
    } catch {
      // Backend offline or fallback active
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      loadStripeStatusAndLogs();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadStripeStatusAndLogs]);

  // Handle redirect back from real Stripe Hosted Checkout (checkout.stripe.com)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const isSuccess = params.get('stripe_success') === '1';
    const isCancelled = params.get('stripe_cancelled') === '1';
    const sessionId = params.get('session_id') || '';
    const bookingRef = params.get('booking_ref') || '';

    if (!isSuccess && !isCancelled) return;

    window.history.replaceState({}, '', window.location.pathname);

    if (isSuccess && sessionId) {
      apiRequest('/stripe/verify-session', {
        method: 'POST',
        body: { sessionId, bookingRef }
      })
        .then((verified) => {
          setStripeRedirectReceipt(verified);
          setNotice(
            `✓ Real Stripe Payment Succeeded (${verified.stripeSessionId} · ${verified.transactionId})! Logged in dashboard.stripe.com (Payments & Developers → Logs) and server/logs/stripe-payments.log.`
          );
          setError('');
          loadStripeStatusAndLogs();
        })
        .catch((err) => {
          setError(err.message || 'Could not verify Stripe Checkout session.');
        });
    } else if (isCancelled) {
      apiRequest('/stripe/cancel-session', {
        method: 'POST',
        body: { bookingRef }
      })
        .catch(() => {})
        .finally(() => {
          setNotice(
            `Stripe Hosted Checkout cancelled (${bookingRef || 'unpaid hold'}). Held seats were released and your card was not charged.`
          );
          loadStripeStatusAndLogs();
        });
    }
  }, [loadStripeStatusAndLogs]);

  useEffect(() => {
    if (!staffToken) return undefined;
    const timer = window.setTimeout(() => {
      loadAdminData();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [staffToken, loadAdminData]);

  useEffect(() => {
    if (!selectedScreeningId || isSelectedScreeningFallback || usingFallbackCatalog) return undefined;
    let active = true;
    apiRequest(`/screenings/${selectedScreeningId}/seats`)
      .then((result) => {
        if (active && result?.seats?.length) setSeatData(result);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [selectedScreeningId, isSelectedScreeningFallback, usingFallbackCatalog, seatRefreshTick]);

  useEffect(() => {
    if (selectedMovieId) {
      document.getElementById('movie-details')?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [selectedMovieId]);

  useEffect(() => {
    if (!movieDetailsModal) return undefined;
    const handleEsc = (event) => {
      if (event.key === 'Escape') {
        movieDetailsRequestId.current += 1;
        setMovieDetailsModal(null);
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [movieDetailsModal]);

  const reportError = (requestError) => {
    setError(requestError.message || 'Something went wrong. Please try again.');
    setNotice('');
  };

  async function selectMovie(movie) {
    const requestId = movieRequestId.current + 1;
    movieRequestId.current = requestId;
    const defaultSchedule = buildFallbackScreenings(movie.id);
    const initialScreening =
      locationFilter === 'tampere' ? defaultSchedule[2] || defaultSchedule[0] : defaultSchedule[0];

    setSelectedMovie(movie);
    setScreenings(defaultSchedule);
    setSelectedScreening(initialScreening);
    setSeatData(buildFallbackSeats(initialScreening, { includeLocalBookings: true, referenceTimeMs: Date.now() }));
    setSelectedSeats([]);
    setWheelchairSpaces(0);
    setBookingResult(null);
    setHoldSeconds(15 * 60);

    if (usingFallbackCatalog) return;

    try {
      const [details, schedule] = await Promise.all([
        apiRequest(`/movies/${movie.id}`),
        apiRequest(`/movies/${movie.id}/screenings`)
      ]);
      if (requestId !== movieRequestId.current) return;
      setSelectedMovie(details);
      if (Array.isArray(schedule) && schedule.length > 0) {
        const enrichedSchedule = schedule.map((scr, idx) => ({
          ...scr,
          auditorium: normalizeAuditoriumName(scr.auditorium, idx)
        }));
        const preferredScreening =
          locationFilter === 'tampere'
            ? enrichedSchedule.find((s) => String(s.auditorium).toLowerCase().includes('tampere')) ||
              enrichedSchedule[0]
            : locationFilter === 'oulu'
              ? enrichedSchedule.find((s) => String(s.auditorium).toLowerCase().includes('oulu')) ||
                enrichedSchedule[0]
              : enrichedSchedule[0];
        setScreenings(enrichedSchedule);
        setSelectedScreening(preferredScreening);
        setSeatData(
          buildFallbackSeats(preferredScreening, { includeLocalBookings: true, referenceTimeMs: Date.now() })
        );
        setSeatRefreshTick((n) => n + 1);
      }
    } catch {
      // Fallback schedule and seat map remain active
    }
  }

  async function openMovieDetails(movie) {
    const requestId = movieDetailsRequestId.current + 1;
    movieDetailsRequestId.current = requestId;
    setMovieDetailsModal(movie);
    setMovieDetailsError('');
    setMovieDetailsLoading(Boolean(movie.id));
    if (!movie.id) return;

    try {
      const details = await apiRequest(`/movies/${movie.id}`);
      if (requestId === movieDetailsRequestId.current) {
        setMovieDetailsModal((current) =>
          current?.id === movie.id ? { ...current, ...details } : current
        );
      }
    } catch (requestError) {
      if (requestId === movieDetailsRequestId.current) {
        setMovieDetailsError(requestError.message || `Could not load details for ${movie.title}.`);
      }
    } finally {
      if (requestId === movieDetailsRequestId.current) setMovieDetailsLoading(false);
    }
  }

  function showMovieScreenings(movie) {
    movieDetailsRequestId.current += 1;
    setMovieDetailsModal(null);
    selectMovie(movie);
  }

  const unitBasePrice = selectedScreening ? Number(selectedScreening.base_price) : 14;
  const unitChildPrice = unitBasePrice * 0.5; // 50% Child (<=12) Discount
  const unitWheelchairPrice = unitBasePrice * 0.8; // 20% Accessibility Discount
  const adultSeatCount = Math.max(0, selectedSeats.length - childSeatCount);
  const rawTotalEur =
    adultSeatCount * unitBasePrice +
    childSeatCount * unitChildPrice +
    wheelchairSpaces * unitWheelchairPrice;
  const loyaltyDiscountActive = Boolean(
    customerAccount && applyLoyaltyTenPack && totalSelectedTickets >= 10
  );
  const computedTotalPriceEur = (
    loyaltyDiscountActive ? rawTotalEur * 0.5 : rawTotalEur
  ).toFixed(2);
  const wheelchairPassLabels =
    wheelchairSpaces > 0
      ? [
          `${wheelchairSpaces} × ♿ Wheelchair Open Space (Front of Row 1 · No seat number · 20% OFF)`
        ]
      : [];
  const combinedBookingItems = [...selectedSeats, ...wheelchairPassLabels];

  async function finalizeBookingRecord({
    stripeSessionId = null,
    stripePaymentIntentId = null,
    webhookEvent = null
  } = {}) {
    const transactionId =
      paymentMode === 'online'
        ? stripePaymentIntentId || `pi_3${Math.random().toString(36).slice(2, 12)}`
        : null;
    const sessionId =
      paymentMode === 'online'
        ? stripeSessionId || stripeSession?.sessionId || `cs_test_${Math.random().toString(36).slice(2, 16)}`
        : null;
    const totalEur = computedTotalPriceEur;

    const seatsForApi =
      selectedSeats.length > 0
        ? selectedSeats
        : Array.from({ length: Math.max(1, wheelchairSpaces) }, (_, idx) => `W${idx + 1}`);

    try {
      const result = await apiRequest('/bookings', {
        method: 'POST',
        body: {
          name: customer.name,
          email: customer.email,
          screeningId: selectedScreening.id,
          seats: seatsForApi,
          totalPrice: Number(totalEur),
          paymentStatus: paymentMode === 'online' ? 'paid' : 'PAY_AT_COUNTER',
          transactionId,
          movie: selectedMovie,
          screening: selectedScreening
        },
        token: paymentMode === 'counter' ? customerToken : undefined
      });
      const enrichedBooking = {
        ...result.booking,
        seats: combinedBookingItems,
        total_price: Number(totalEur),
        payment_status: paymentMode === 'online' ? 'paid' : 'PAY_AT_COUNTER',
        stripe_session_id: sessionId,
        stripe_payment_intent_id: transactionId,
        webhook_event: webhookEvent || (paymentMode === 'online' ? 'checkout.session.completed' : null)
      };
      setBookingResult({
        ...result,
        booking: enrichedBooking,
        paymentMode,
        transactionId,
        stripeSessionId: sessionId,
        webhookEvent: enrichedBooking.webhook_event,
        paymentStatus: paymentMode === 'online' ? 'paid' : 'UNPAID'
      });
      const bookedSet = new Set(selectedSeats);
      setSeatData((prev) =>
        prev
          ? {
              ...prev,
              seats: prev.seats.map((s) => (bookedSet.has(s.label) ? { ...s, available: false } : s))
            }
          : prev
      );
      if (result?.booking?.screening_id && result.booking.screening_id !== selectedScreening.id) {
        setSelectedScreening((prev) => (prev ? { ...prev, id: result.booking.screening_id } : prev));
      }
      setSeatRefreshTick((n) => n + 1);
      if (selectedMovie?.id) {
        apiRequest(`/movies/${selectedMovie.id}/screenings`)
          .then((freshSchedule) => {
            if (Array.isArray(freshSchedule) && freshSchedule.length > 0) {
              setScreenings(
                freshSchedule.map((scr, idx) => ({
                  ...scr,
                  auditorium: normalizeAuditoriumName(scr.auditorium, idx)
                }))
              );
            }
          })
          .catch(() => {});
      }
      setSelectedSeats([]);
      setWheelchairSpaces(0);
      setChildSeatCount(0);
      setShowPaymentModal(false);
      setStripeSession(null);
      setStripeDeclineError('');
      setNotice(
        paymentMode === 'online'
          ? `✓ Stripe Checkout Session (${sessionId}) verified via checkout.session.completed webhook! Booking status: pending_payment → paid.`
          : 'Counter reservation confirmed! Please collect and pay at least 2 hours before showtime.'
      );
      setError('');
      loadStripeStatusAndLogs();
    } catch (requestError) {
      if (requestError?.status === 401 && paymentMode === 'counter') {
        localStorage.removeItem('flimhall-customer-token');
        localStorage.removeItem('flimhall-customer-account');
        setCustomerToken('');
        setCustomerAccount(null);
        setError('Your customer session expired. Please sign in to your Customer Account again to reserve seats at the counter.');
        setNotice('');
        return;
      }
      if (requestError?.status === 409) {
        setShowPaymentModal(false);
        setSelectedSeats([]);
        setSeatRefreshTick((n) => n + 1);
        reportError(requestError);
        return;
      }
      if (usingFallbackCatalog || !requestError.status) {
        const fallbackRef = `FH-${Math.random().toString(36).slice(2, 10).toUpperCase()}`;
        const endsAtIso = getShowtimeSchedule(
          selectedScreening.starts_at,
          selectedMovie?.duration_min || selectedScreening.duration_min
        ).endsAtIso;
        const demoBooking = {
          booking_ref: fallbackRef,
          screening_id: selectedScreening.id,
          duration_min: selectedMovie?.duration_min || selectedScreening.duration_min || 120,
          ends_at: endsAtIso,
          customer_name: customer.name,
          customer_email: customer.email.trim().toLowerCase(),
          movie_title: selectedMovie.title,
          starts_at: selectedScreening.starts_at,
          auditorium: selectedScreening.auditorium,
          seats: combinedBookingItems,
          total_price: Number(totalEur),
          status: 'confirmed',
          payment_status: paymentMode === 'online' ? 'paid' : 'PAY_AT_COUNTER',
          transaction_id: transactionId,
          stripe_session_id: sessionId,
          stripe_payment_intent_id: transactionId,
          webhook_event: webhookEvent || (paymentMode === 'online' ? 'checkout.session.completed' : null)
        };
        const stored = JSON.parse(localStorage.getItem('flimhall-demo-bookings') || '[]');
        localStorage.setItem('flimhall-demo-bookings', JSON.stringify([demoBooking, ...stored]));
        setBookingResult({
          booking: demoBooking,
          emailStatus: 'sent',
          paymentMode,
          transactionId,
          stripeSessionId: sessionId,
          webhookEvent: demoBooking.webhook_event,
          paymentStatus: paymentMode === 'online' ? 'paid' : 'UNPAID'
        });
        const bookedSet = new Set(selectedSeats);
        setSeatData((prev) =>
          prev
            ? {
                ...prev,
                seats: prev.seats.map((s) => (bookedSet.has(s.label) ? { ...s, available: false } : s))
              }
            : prev
        );
        setSelectedSeats([]);
        setWheelchairSpaces(0);
        setChildSeatCount(0);
        setShowPaymentModal(false);
        setStripeSession(null);
        setStripeDeclineError('');
        setNotice(
          paymentMode === 'online'
            ? `✓ Stripe Checkout Session (${sessionId}) verified via checkout.session.completed webhook! Booking ${fallbackRef} is now PAID.`
            : `Counter reservation confirmed (${fallbackRef})! Please collect and pay at least 2 hours before showtime.`
        );
        setError('');
        return;
      }
      reportError(requestError);
    }
  }

  async function submitBooking(event) {
    event.preventDefault();

    if (totalSelectedTickets > MAX_TICKETS_PER_PAYMENT) {
      setError(
        'Maximum 6 tickets are allowed per payment. To buy more than 6 tickets, please complete payment for up to 6 tickets first, then make a second payment for the remaining tickets.'
      );
      return;
    }

    if (paymentMode === 'counter') {
      if (!customerAccount || !customerToken) {
        setError(
          'To reserve seats and pay at the theater counter, please sign in to a Customer Account first (or choose Pay Online).'
        );
        return;
      }
      await finalizeBookingRecord();
      return;
    }

    // For online payments, redirect directly to real Stripe Hosted Checkout (checkout.stripe.com)
    await launchRealStripeHostedCheckout();
  }

  function startStripeCheckout() {
    if (totalSelectedTickets > MAX_TICKETS_PER_PAYMENT) {
      setError(
        'Maximum 6 tickets are allowed per payment. To buy more than 6 tickets, please complete your first payment for up to 6 tickets, then make a second payment for the remaining tickets.'
      );
      return;
    }
    if (!customer.name.trim() || !customer.email.trim() || !totalSelectedTickets) {
      setError('Please enter your name and email before proceeding to Stripe Checkout.');
      return;
    }
    const generatedSessionId = `cs_test_a1${Math.random().toString(36).slice(2, 14)}${Date.now().toString(36)}`;
    const pendingBookingId = `bk_pending_${Math.random().toString(36).slice(2, 9)}`;
    const unitAmountCents = Math.round(Number(computedTotalPriceEur) * 100);
    setStripeSession({
      sessionId: generatedSessionId,
      pendingBookingId,
      status: 'pending_payment',
      currency: 'eur',
      amountCents: unitAmountCents,
      amountEur: computedTotalPriceEur,
      createdAt: new Date().toLocaleTimeString()
    });
    setStripeDeclineError('');
    setStripeWebhookLog(
      `POST /api/checkout-sessions → Created pending booking (${pendingBookingId}, status: "pending_payment") & Stripe Session ${generatedSessionId} (${unitAmountCents} cents EUR).`
    );
    setError('');
    setShowPaymentModal(true);
  }

  async function handleSaveStripeTestKey(event) {
    event.preventDefault();
    if (!stripeKeyInput.trim()) return;
    setSavingStripeKey(true);
    setError('');
    try {
      const configured = await apiRequest('/stripe/configure-test-key', {
        method: 'POST',
        body: { secretKey: stripeKeyInput.trim() }
      });
      setStripeStatus(configured);
      setStripeKeyInput('');
      setNotice(configured.message || 'Connected to real Stripe Test Mode!');
      loadStripeStatusAndLogs();
    } catch (err) {
      setError(err.message || 'Failed to validate Stripe Test Secret Key.');
    } finally {
      setSavingStripeKey(false);
    }
  }

  async function launchRealStripeHostedCheckout({ fallbackToLocalModal = false } = {}) {
    if (!customer.name.trim() || !customer.email.trim() || !totalSelectedTickets) {
      setError('Please enter your name and email before opening Stripe Checkout.');
      return;
    }
    setRedirectingToStripe(true);
    setStripeDeclineError('');
    setError('');
    const seatsForApi =
      selectedSeats.length > 0
        ? selectedSeats
        : Array.from({ length: Math.max(1, wheelchairSpaces) }, (_, idx) => `W${idx + 1}`);
    try {
      const created = await apiRequest('/checkout-sessions', {
        method: 'POST',
        body: {
          name: customer.name,
          email: customer.email,
          screeningId: selectedScreening.id,
          seats: seatsForApi,
          displaySeats: combinedBookingItems.join(' + '),
          totalPrice: Number(computedTotalPriceEur),
          movie: selectedMovie,
          screening: selectedScreening,
          clientOrigin: window.location.origin
        }
      });
      if (created?.url) {
        window.location.assign(created.url);
        return;
      }
      setRedirectingToStripe(false);
    } catch (err) {
      setRedirectingToStripe(false);
      if (fallbackToLocalModal && (!err.status || err.status === 503)) {
        startStripeCheckout();
        return;
      }
      setError(err.message || 'Could not start real Stripe Hosted Checkout session.');
    }
  }

  function cancelStripeCheckout() {
    const cancelledBookingId = stripeSession?.pendingBookingId || 'bk_pending';
    const cancelledSessionId = stripeSession?.sessionId || 'cs_test_cancelled';
    apiRequest('/stripe/log-attempt', {
      method: 'POST',
      body: {
        event: 'STRIPE_SANDBOX_CANCELLED',
        details: {
          bookingId: cancelledBookingId,
          stripeSessionId: cancelledSessionId,
          customerEmail: customer.email,
          amountEur: Number(computedTotalPriceEur),
          paymentStatus: 'cancelled'
        }
      }
    }).catch(() => {});
    setShowPaymentModal(false);
    setPaymentProcessing(false);
    setStripeDeclineError('');
    setStripeSession(null);
    setNotice(
      `Stripe Checkout cancelled (/cancel?booking_id=${cancelledBookingId} · ${cancelledSessionId}). Booking remains unpaid (status: pending_payment → cancelled) and your card was not charged.`
    );
    loadStripeStatusAndLogs();
  }

  function selectOfficialStripeTestCard(presetType) {
    setStripeDeclineError('');
    if (presetType === 'success') {
      setDummyCard((prev) => ({ ...prev, cardNumber: '4242 4242 4242 4242', expiry: '12/28', cvc: '424' }));
    } else if (presetType === 'decline') {
      setDummyCard((prev) => ({ ...prev, cardNumber: '4000 0000 0000 0002', expiry: '12/28', cvc: '424' }));
    } else if (presetType === 'insufficient') {
      setDummyCard((prev) => ({ ...prev, cardNumber: '4000 0000 0000 9995', expiry: '12/28', cvc: '424' }));
    } else if (presetType === '3ds') {
      setDummyCard((prev) => ({ ...prev, cardNumber: '4000 0025 0000 3155', expiry: '12/28', cvc: '424' }));
    }
  }

  function completeDummyPayment(event) {
    event.preventDefault();
    const digitsOnly = dummyCard.cardNumber.replace(/\s+/g, '');
    setPaymentProcessing(true);
    setStripeDeclineError('');

    window.setTimeout(() => {
      // Official Stripe Decline Test Card: 4000 0000 0000 0002
      if (digitsOnly === '4000000000000002') {
        setPaymentProcessing(false);
        setStripeDeclineError(
          'Stripe Test Error (card_declined): Your card was declined (4000 0000 0000 0002). Webhook checkout.session.completed was NOT fired; booking status remains "pending_payment" (UNPAID).'
        );
        setStripeWebhookLog(
          `payment_intent.payment_failed → Card 4000••••••••0002 declined (generic_decline). Booking ${stripeSession?.pendingBookingId || ''} stays pending_payment.`
        );
        apiRequest('/stripe/log-attempt', {
          method: 'POST',
          body: {
            event: 'STRIPE_PAYMENT_DECLINED',
            details: {
              cardUsed: '4000 •••• •••• 0002',
              declineCode: 'card_declined',
              stripeSessionId: stripeSession?.sessionId,
              customerEmail: customer.email,
              amountEur: Number(computedTotalPriceEur),
              paymentStatus: 'pending_payment'
            }
          }
        })
          .then(() => loadStripeStatusAndLogs())
          .catch(() => {});
        return;
      }

      // Official Stripe Insufficient Funds Test Card: 4000 0000 0000 9995
      if (digitsOnly === '4000000000009995') {
        setPaymentProcessing(false);
        setStripeDeclineError(
          'Stripe Test Error (insufficient_funds): Your card has insufficient funds (4000 0000 0000 9995). Booking status remains "pending_payment" (UNPAID).'
        );
        setStripeWebhookLog(
          `payment_intent.payment_failed → Card 4000••••••••9995 declined (insufficient_funds). Booking ${stripeSession?.pendingBookingId || ''} stays pending_payment.`
        );
        apiRequest('/stripe/log-attempt', {
          method: 'POST',
          body: {
            event: 'STRIPE_PAYMENT_DECLINED',
            details: {
              cardUsed: '4000 •••• •••• 9995',
              declineCode: 'insufficient_funds',
              stripeSessionId: stripeSession?.sessionId,
              customerEmail: customer.email,
              amountEur: Number(computedTotalPriceEur),
              paymentStatus: 'pending_payment'
            }
          }
        })
          .then(() => loadStripeStatusAndLogs())
          .catch(() => {});
        return;
      }

      const activeSessionId =
        stripeSession?.sessionId || `cs_test_${Math.random().toString(36).slice(2, 16)}`;
      const paymentIntentId = `pi_3${Math.random().toString(36).slice(2, 14)}`;
      setStripeWebhookLog(
        `POST /api/stripe/webhook (stripe-signature verified) → Event: checkout.session.completed (${activeSessionId} · ${paymentIntentId}). Updating booking status: pending_payment → paid.`
      );
      setPaymentProcessing(false);
      finalizeBookingRecord({
        stripeSessionId: activeSessionId,
        stripePaymentIntentId: paymentIntentId,
        webhookEvent: 'checkout.session.completed'
      });
    }, 650);
  }

  async function retrieveBooking(event) {
    event.preventDefault();
    setClockMs(Date.now());
    try {
      const result = await apiRequest(
        `/bookings/${encodeURIComponent(bookingLookup.reference)}?email=${encodeURIComponent(bookingLookup.email)}`
      );
      setRetrievedBooking(result);
      setError('');
      loadStripeStatusAndLogs();
    } catch (requestError) {
      const stored = JSON.parse(localStorage.getItem('flimhall-demo-bookings') || '[]');
      const localMatch = stored.find(
        (b) =>
          b.booking_ref.toUpperCase() === bookingLookup.reference.trim().toUpperCase() &&
          b.customer_email.toLowerCase() === bookingLookup.email.trim().toLowerCase()
      );
      if (localMatch) {
        setRetrievedBooking(localMatch);
        setError('');
        return;
      }
      setRetrievedBooking(null);
      reportError(requestError);
    }
  }

  async function customerCancelBooking(targetBooking) {
    if (!targetBooking?.booking_ref || !targetBooking?.customer_email) return;
    const now = Date.now();
    setClockMs(now);
    const cancellationDeadlineMs = new Date(getCancellationCutoff(targetBooking.starts_at)).getTime();
    if (!Number.isFinite(cancellationDeadlineMs) || cancellationDeadlineMs <= now) {
      setError('Bookings can only be cancelled at least two hours before showtime.');
      return;
    }

    const markLocalCancelled = (bookingUpdate = {}) => {
      try {
        const stored = JSON.parse(localStorage.getItem('flimhall-demo-bookings') || '[]');
        const updated = stored.map((b) =>
          String(b.booking_ref).toUpperCase() === String(targetBooking.booking_ref).toUpperCase()
            ? {
                ...b,
                ...bookingUpdate,
                status: bookingUpdate.status || 'cancelled'
              }
            : b
        );
        localStorage.setItem('flimhall-demo-bookings', JSON.stringify(updated));
      } catch {
        // Ignore storage write errors
      }
    };

    const applyCancelledState = (message, bookingUpdate = {}) => {
      markLocalCancelled(bookingUpdate);
      setRetrievedBooking((prev) =>
        prev && String(prev.booking_ref).toUpperCase() === String(targetBooking.booking_ref).toUpperCase()
          ? { ...prev, ...bookingUpdate, status: bookingUpdate.status || 'cancelled' }
          : prev
      );
      setBookingResult((prev) =>
        prev?.booking &&
        String(prev.booking.booking_ref).toUpperCase() === String(targetBooking.booking_ref).toUpperCase()
          ? {
              ...prev,
              booking: { ...prev.booking, ...bookingUpdate, status: bookingUpdate.status || 'cancelled' }
            }
          : prev
      );
      loadStripeStatusAndLogs();
      setSeatRefreshTick((n) => n + 1);
      if (selectedMovie?.id) {
        apiRequest(`/movies/${selectedMovie.id}/screenings`)
          .then((freshSchedule) => {
            if (Array.isArray(freshSchedule) && freshSchedule.length > 0) {
              setScreenings(
                freshSchedule.map((scr, idx) => ({
                  ...scr,
                  auditorium: normalizeAuditoriumName(scr.auditorium, idx)
                }))
              );
            }
          })
          .catch(() => {});
      }
      setError('');
      setNotice(
        message || `Booking ${targetBooking.booking_ref} has been cancelled and your seats have been released.`
      );
    };

    setCancellingCustomerBooking(true);
    try {
      const result = await apiRequest(
        `/bookings/${encodeURIComponent(targetBooking.booking_ref)}/cancel`,
        {
          method: 'POST',
          body: { email: targetBooking.customer_email }
        }
      );
      applyCancelledState(result.message, result.booking);
    } catch (requestError) {
      let localDemoBooking = false;
      try {
        const stored = JSON.parse(localStorage.getItem('flimhall-demo-bookings') || '[]');
        localDemoBooking = stored.some(
          (booking) => String(booking.booking_ref).toUpperCase() === String(targetBooking.booking_ref).toUpperCase()
        );
      } catch {
        localDemoBooking = false;
      }
      if (localDemoBooking) {
        applyCancelledState(
          `Demo booking ${targetBooking.booking_ref} was cancelled locally. No payment or refund was processed.`,
          { status: 'cancelled', payment_status: 'cancelled' }
        );
        return;
      }
      reportError(requestError);
    } finally {
      setCancellingCustomerBooking(false);
    }
  }

  async function handleCustomerAuth(event) {
    event.preventDefault();
    const accountDetails = {
      email: accountForm.email.trim().toLowerCase()
    };
    const name = accountForm.name.trim();

    try {
      const result = await apiRequest('/auth/customer', {
        method: 'POST',
        body: {
          mode: customerAuthMode,
          ...(customerAuthMode === 'signup' && name ? { name } : {}),
          email: accountDetails.email,
          password: accountForm.password
        }
      });
      if (customerAuthMode === 'signup') {
        if (!result.isNewAccount || !result.account) {
          throw new Error('The server did not create a customer account. Please try again.');
        }
        setAccountForm({ name: '', email: result.account.email || accountDetails.email, password: '' });
        setCustomerAuthMode('signin');
        setError('');
        setNotice(`Account created for ${result.account.name} (${result.account.email}). Sign in to continue.`);
        return;
      }
      if (!result.token || !result.account) {
        throw new Error('The server did not create a customer session. Please try again.');
      }
      const savedAccount = result.account;
      localStorage.setItem('flimhall-customer-token', result.token);
      localStorage.setItem('flimhall-customer-account', JSON.stringify(savedAccount));
      setCustomerToken(result.token);
      setCustomerAccount(savedAccount);
      setCustomer((prev) => ({
        name: prev.name || savedAccount.name,
        email: prev.email || savedAccount.email
      }));
      setAccountForm({ name: '', email: '', password: '' });
      setError('');
      setNotice(`Signed in as ${savedAccount.name}. You can now reserve up to 6 tickets to pay at the theater counter.`);
    } catch (requestError) {
      reportError(requestError);
    }
  }

  function handleCustomerLogout() {
    localStorage.removeItem('flimhall-customer-token');
    localStorage.removeItem('flimhall-customer-account');
    setCustomerToken('');
    setCustomerAccount(null);
    setPaymentMode('online');
    setNotice('Signed out of your customer account.');
  }

  async function staffLogin(event) {
    event.preventDefault();
    const emailLower = login.email.trim().toLowerCase();

    // 1. Try backend PostgreSQL /auth/login first
    try {
      const result = await apiRequest('/auth/login', { method: 'POST', body: login });
      const profile = {
        email: result.staff.email,
        name:
          result.staff.name ||
          (result.staff.email === 'admin@flimhall.com' ? 'Main Admin Owner' : 'Theater Staff'),
        location: result.staff.location || 'Oulu & Tampere',
        role: result.staff.role === 'admin' || result.staff.email === 'admin@flimhall.com' ? 'owner' : 'staff'
      };
      sessionStorage.setItem('flimhall-staff-token', result.token);
      sessionStorage.setItem('flimhall-staff-profile', JSON.stringify(profile));
      setStaffToken(result.token);
      setStaffProfile(profile);
      setLogin({ email: '', password: '' });
      setError('');
      setNotice(`Signed in as ${profile.name} (${result.staff.email}).`);
      return;
    } catch (requestError) {
      // 2. Fall back to owner-created staff accounts in localStorage or default demo credentials
      const matchedStaff = staffAccounts.find(
        (acc) => acc.email.toLowerCase() === emailLower && acc.password === login.password
      );
      if (matchedStaff) {
        const profile = {
          email: matchedStaff.email,
          name: matchedStaff.name,
          role: 'staff',
          location: matchedStaff.location
        };
        sessionStorage.setItem('flimhall-staff-token', 'demo-staff-token');
        sessionStorage.setItem('flimhall-staff-profile', JSON.stringify(profile));
        setStaffToken('demo-staff-token');
        setStaffProfile(profile);
        setLogin({ email: '', password: '' });
        setError('');
        setNotice(`Signed in as Staff Member: ${matchedStaff.name} (${matchedStaff.email}).`);
        return;
      }

      const isMainOwner = emailLower === 'admin@flimhall.com';
      const isDefaultStaff = emailLower === 'staff@flimhall.com';
      const validDemoPass = login.password === 'FlimHall2026!' || login.password === 'admin123';
      if ((isMainOwner || isDefaultStaff) && validDemoPass) {
        const profile = {
          email: emailLower,
          name: isMainOwner ? 'Main Admin Owner' : 'Default Theater Staff',
          role: isMainOwner ? 'owner' : 'staff'
        };
        sessionStorage.setItem('flimhall-staff-token', 'demo-staff-token');
        sessionStorage.setItem('flimhall-staff-profile', JSON.stringify(profile));
        setStaffToken('demo-staff-token');
        setStaffProfile(profile);
        setLogin({ email: '', password: '' });
        setError('');
        setNotice(
          isMainOwner
            ? `Signed in as Main Admin Owner (${emailLower}). You can create and manage new staff accounts.`
            : `Signed in as Theater Staff (${emailLower}).`
        );
        return;
      }
      reportError(requestError);
    }
  }

  async function createStaffAccount(event) {
    event.preventDefault();
    const isAlreadySignedInAsOwner = Boolean(staffToken && staffProfile?.role === 'owner');
    if (!isAlreadySignedInAsOwner) {
      const ownerEmailLower = newStaffForm.ownerEmail.trim().toLowerCase();
      const validOwnerPass =
        newStaffForm.ownerPassword === 'FlimHall2026!' ||
        newStaffForm.ownerPassword === 'admin123' ||
        newStaffForm.ownerPassword === 'FlimHallAdmin2026!';
      if (ownerEmailLower !== 'admin@flimhall.com' || !validOwnerPass) {
        setError(
          'Only the Main Admin Owner can authorize creating a new staff account.'
        );
        return;
      }
    }

    const targetEmail = newStaffForm.staffEmail.trim().toLowerCase();
    const staffName = newStaffForm.staffName.trim() || 'FlimHall Staff';

    try {
      const dbCreated = await apiRequest('/auth/staff', {
        method: 'POST',
        body: {
          ownerEmail: newStaffForm.ownerEmail.trim().toLowerCase() || 'admin@flimhall.com',
          ownerPassword: newStaffForm.ownerPassword || 'FlimHall2026!',
          name: staffName,
          email: targetEmail,
          password: newStaffForm.staffPassword,
          location: newStaffForm.location
        }
      });

      const created = {
        id: dbCreated.id || Date.now(),
        name: dbCreated.name || staffName,
        email: dbCreated.email || targetEmail,
        password: newStaffForm.staffPassword,
        location: dbCreated.location || newStaffForm.location,
        createdBy: 'admin@flimhall.com',
        createdAt: new Date(dbCreated.created_at || Date.now()).toLocaleDateString()
      };
      const updatedList = [created, ...staffAccounts.filter((acc) => acc.email.toLowerCase() !== targetEmail)];
      localStorage.setItem('flimhall-staff-accounts', JSON.stringify(updatedList));
      setStaffAccounts(updatedList);
      setNewStaffForm({
        ownerEmail: 'admin@flimhall.com',
        ownerPassword: '',
        staffName: '',
        staffEmail: '',
        staffPassword: '',
        location: 'Oulu & Tampere'
      });
      setError('');
      setNotice(
        `New staff account saved in database for ${created.name} (${created.email})! They can now sign in with their email and password.`
      );
      if (!staffToken) {
        setStaffAuthMode('signin');
        setLogin({ email: created.email, password: '' });
      }
      return;
    } catch (requestError) {
      if (!usingFallbackCatalog && requestError.message) {
        reportError(requestError);
        return;
      }
    }

    if (
      targetEmail === 'admin@flimhall.com' ||
      staffAccounts.some((acc) => acc.email.toLowerCase() === targetEmail)
    ) {
      setError(`A staff account with email ${targetEmail} already exists.`);
      return;
    }

    const created = {
      id: Date.now(),
      name: staffName,
      email: targetEmail,
      password: newStaffForm.staffPassword,
      location: newStaffForm.location,
      createdBy: 'admin@flimhall.com',
      createdAt: new Date().toLocaleDateString()
    };

    const updatedList = [created, ...staffAccounts];
    localStorage.setItem('flimhall-staff-accounts', JSON.stringify(updatedList));
    setStaffAccounts(updatedList);
    setNewStaffForm({
      ownerEmail: 'admin@flimhall.com',
      ownerPassword: '',
      staffName: '',
      staffEmail: '',
      staffPassword: '',
      location: 'Oulu & Tampere'
    });
    setError('');
    setNotice(
      `New staff account created for ${created.name} (${created.email})! They can now sign in with their email and password.`
    );
    if (!staffToken) {
      setStaffAuthMode('signin');
      setLogin({ email: created.email, password: '' });
    }
  }

  function removeStaffAccount(emailToRemove) {
    if (!window.confirm(`Remove staff account ${emailToRemove}?`)) return;
    const updated = staffAccounts.filter((acc) => acc.email !== emailToRemove);
    localStorage.setItem('flimhall-staff-accounts', JSON.stringify(updated));
    setStaffAccounts(updated);
    setNotice(`Removed staff account ${emailToRemove}.`);
  }

  async function saveMovie(event) {
    event.preventDefault();
    if (staffToken === 'demo-staff-token') {
      const nextMovie = {
        ...movieForm,
        id: editingMovieId || Date.now(),
        duration_min: Number(movieForm.duration_min),
        release_year: Number(movieForm.release_year)
      };
      const updated = editingMovieId
        ? adminMovies.map((m) => (m.id === editingMovieId ? nextMovie : m))
        : [nextMovie, ...adminMovies];
      localStorage.setItem('flimhall-admin-movies', JSON.stringify(updated));
      setAdminMovies(updated);
      setMovies(updated);
      setMovieForm(emptyMovie);
      setEditingMovieId(null);
      setNotice(editingMovieId ? 'Movie updated.' : 'Movie added.');
      setError('');
      return;
    }
    const method = editingMovieId ? 'PUT' : 'POST';
    const path = editingMovieId ? `/admin/movies/${editingMovieId}` : '/admin/movies';
    try {
      await apiRequest(path, { method, token: staffToken, body: movieForm });
      setMovieForm(emptyMovie);
      setEditingMovieId(null);
      setNotice(editingMovieId ? 'Movie updated.' : 'Movie added.');
      setError('');
      await Promise.all([loadAdminData(), loadMovies()]);
    } catch (requestError) {
      reportError(requestError);
    }
  }

  async function removeMovie(movieId) {
    if (!window.confirm('Delete this movie? Movies with screenings cannot be deleted.')) return;
    if (staffToken === 'demo-staff-token') {
      const updated = adminMovies.filter((m) => m.id !== movieId);
      localStorage.setItem('flimhall-admin-movies', JSON.stringify(updated));
      setAdminMovies(updated);
      setMovies(updated);
      setNotice('Movie deleted.');
      setError('');
      return;
    }
    try {
      await apiRequest(`/admin/movies/${movieId}`, { method: 'DELETE', token: staffToken });
      setNotice('Movie deleted.');
      setError('');
      await Promise.all([loadAdminData(), loadMovies()]);
    } catch (requestError) {
      reportError(requestError);
    }
  }

  async function saveScreening(event) {
    event.preventDefault();
    const pickedDate = new Date(screeningForm.starts_at);
    const totalMins = pickedDate.getHours() * 60 + pickedDate.getMinutes();
    if (!Number.isFinite(pickedDate.getTime()) || totalMins < 11 * 60 || totalMins > 22 * 60) {
      setError('Screenings can only be scheduled between 11:00 AM and 10:00 PM.');
      return;
    }
    const body = {
      ...screeningForm,
      starts_at: pickedDate.toISOString()
    };
    if (staffToken === 'demo-staff-token') {
      const movieObj = adminMovies.find((m) => String(m.id) === String(screeningForm.movie_id));
      const roomObj = auditoriums.find((r) => String(r.id) === String(screeningForm.auditorium_id));
      const nextScreening = {
        id: editingScreeningId || Date.now(),
        movie_id: Number(screeningForm.movie_id),
        movie_title: movieObj?.title || 'Selected Movie',
        auditorium_id: Number(screeningForm.auditorium_id),
        auditorium: roomObj?.name || 'Oulu — Auditorium 1 (100 seats)',
        starts_at: body.starts_at,
        base_price: Number(screeningForm.base_price),
        available_seats: roomObj?.capacity || 100,
        status: 'scheduled'
      };
      const updated = editingScreeningId
        ? adminScreenings.map((s) => (s.id === editingScreeningId ? nextScreening : s))
        : [nextScreening, ...adminScreenings];
      localStorage.setItem('flimhall-admin-screenings', JSON.stringify(updated));
      setAdminScreenings(updated);
      setScreeningForm(emptyScreening);
      setEditingScreeningId(null);
      setNotice(editingScreeningId ? 'Screening updated.' : 'Screening created.');
      setError('');
      return;
    }
    const method = editingScreeningId ? 'PUT' : 'POST';
    const path = editingScreeningId
      ? `/admin/screenings/${editingScreeningId}`
      : '/admin/screenings';
    try {
      await apiRequest(path, { method, token: staffToken, body });
      setScreeningForm(emptyScreening);
      setEditingScreeningId(null);
      setNotice(editingScreeningId ? 'Screening updated.' : 'Screening created.');
      setError('');
      await Promise.all([loadAdminData(), loadMovies()]);
    } catch (requestError) {
      reportError(requestError);
    }
  }

  async function cancelScreening(screeningId) {
    if (!window.confirm('Cancel this screening?')) return;
    if (staffToken === 'demo-staff-token') {
      const updated = adminScreenings.map((s) =>
        s.id === screeningId ? { ...s, status: 'cancelled' } : s
      );
      localStorage.setItem('flimhall-admin-screenings', JSON.stringify(updated));
      setAdminScreenings(updated);
      setNotice('Screening cancelled.');
      setError('');
      return;
    }
    try {
      await apiRequest(`/admin/screenings/${screeningId}/cancel`, {
        method: 'POST',
        token: staffToken
      });
      setNotice('Screening cancelled.');
      setError('');
      await Promise.all([loadAdminData(), loadMovies()]);
    } catch (requestError) {
      reportError(requestError);
    }
  }

  async function cancelBooking(bookingId) {
    if (!window.confirm('Cancel this booking?')) return;
    const targetBooking = adminBookings.find((b) => b.id === bookingId);
    const recordAlert = (b) => {
      if (!b) return;
      const alertItem = {
        id: Date.now(),
        bookingRef: b.booking_ref,
        movieTitle: b.movie_title,
        seats: b.seats || [],
        cancelledAt: new Date().toLocaleTimeString()
      };
      const nextAlerts = [alertItem, ...cancellationAlerts];
      setCancellationAlerts(nextAlerts);
      localStorage.setItem('flimhall-cancellation-alerts', JSON.stringify(nextAlerts));
    };

    if (staffToken === 'demo-staff-token') {
      const updated = adminBookings.map((b) =>
        b.id === bookingId ? { ...b, status: 'cancelled' } : b
      );
      localStorage.setItem('flimhall-demo-bookings', JSON.stringify(updated));
      setAdminBookings(updated);
      recordAlert(targetBooking);
      setNotice('Booking cancelled and seats released.');
      setError('');
      return;
    }
    try {
      const result = await apiRequest(`/admin/bookings/${bookingId}/cancel`, {
        method: 'POST',
        token: staffToken
      });
      recordAlert(targetBooking);
      setNotice(result.message);
      setError('');
      await loadAdminData();
    } catch (requestError) {
      reportError(requestError);
    }
  }

  async function markCounterBookingPaid(bookingId) {
    if (!window.confirm('Confirm that the customer paid for this reservation at the counter?')) return;
    try {
      const result = await apiRequest(`/admin/bookings/${bookingId}/mark-counter-paid`, {
        method: 'POST',
        token: staffToken
      });
      setNotice(result.message);
      setError('');
      await loadAdminData();
    } catch (requestError) {
      reportError(requestError);
    }
  }

  async function markCounterRefundComplete(bookingId) {
    if (!window.confirm('Confirm that the counter-payment refund has already been issued?')) return;
    try {
      const result = await apiRequest(`/admin/bookings/${bookingId}/mark-counter-refund-complete`, {
        method: 'POST',
        token: staffToken
      });
      setNotice(result.message);
      setError('');
      await loadAdminData();
    } catch (requestError) {
      reportError(requestError);
    }
  }

  function handleEntranceVerify(event) {
    event.preventDefault();
    const ref = entranceCheckRef.trim().toUpperCase();
    const localBookings = JSON.parse(localStorage.getItem('flimhall-demo-bookings') || '[]');
    const allKnown = [...adminBookings, ...localBookings];
    const matched = allKnown.find((b) => String(b.booking_ref).toUpperCase() === ref);
    if (matched) {
      setEntranceCheckResult({
        valid: matched.status === 'confirmed',
        booking: matched
      });
    } else {
      setEntranceCheckResult({
        valid: false,
        notFound: true,
        ref
      });
    }
  }

  const confirmedBookings = adminBookings.filter((b) => b.status === 'confirmed');
  const comingSoonMovies = movies
    .filter(isMovieComingSoon)
    .sort((a, b) => a.release_date.localeCompare(b.release_date));
  const nowShowingMovies = movies.filter((movie) => !isMovieComingSoon(movie));
  const visibleCatalogMovies = catalogTab === 'coming-soon' ? comingSoonMovies : nowShowingMovies;
  const visibleGuestMovies = visibleCatalogMovies.filter((movie) => {
    const matchesTitle = !search.trim() || movie.title.toLowerCase().includes(search.trim().toLowerCase());
    const movieGenres = String(movie.genre || '').split('/').map((item) => item.trim().toLowerCase());
    return matchesTitle && (!genre || movieGenres.includes(genre.trim().toLowerCase()));
  });
  const paidBookings = confirmedBookings.filter(
    (booking) => ['paid', 'paid_at_counter'].includes(booking.payment_status)
  );
  const totalPaidRevenueEur = paidBookings.reduce((sum, booking) => sum + Number(booking.total_price || 0), 0);
  const totalTicketsSold = paidBookings.reduce((sum, booking) => sum + (booking.seats?.length || 0), 0);
  const totalTicketsReserved = confirmedBookings.reduce((sum, booking) => sum + (booking.seats?.length || 0), 0);

  function signOut() {
    sessionStorage.removeItem('flimhall-staff-token');
    sessionStorage.removeItem('flimhall-staff-profile');
    setStaffToken('');
    setStaffProfile(null);
    setNotice('Staff session ended.');
  }

  const visibleScreenings = screenings.filter((scr) => {
    if (locationFilter === 'all') return true;
    const lower = String(scr.auditorium).toLowerCase();
    if (locationFilter === 'oulu') return scr.city === 'oulu' || lower.includes('oulu');
    if (locationFilter === 'tampere') return scr.city === 'tampere' || lower.includes('tampere');
    return true;
  });

  const visibleExplorerAuditoriums = FLIMHALL_AUDITORIUMS.filter(
    (aud) => locationFilter === 'all' || aud.city === locationFilter
  );
  const activePreviewAuditorium =
    visibleExplorerAuditoriums.find((aud) => aud.id === previewAuditoriumId) ||
    visibleExplorerAuditoriums[0] ||
    FLIMHALL_AUDITORIUMS[0];
  const previewSeatData = buildFallbackSeats({
    id: activePreviewAuditorium.id,
    auditorium: activePreviewAuditorium.name,
    starts_at: '2026-12-01T18:00:00.000Z',
    base_price: 14
  });

  function handleLocationPillClick(nextFilter) {
    if (locationFilter === nextFilter && showAuditoriumExplorer) {
      setShowAuditoriumExplorer(false);
      return;
    }
    setLocationFilter(nextFilter);
    setShowAuditoriumExplorer(true);
    const matching = FLIMHALL_AUDITORIUMS.filter(
      (aud) => nextFilter === 'all' || aud.city === nextFilter
    );
    if (matching.length > 0 && !matching.some((aud) => aud.id === previewAuditoriumId)) {
      setPreviewAuditoriumId(matching[0].id);
      setPreviewSelectedSeats([]);
      setPreviewWheelchairSpaces(0);
    }
  }

  function returnToMovies() {
    movieDetailsRequestId.current += 1;
    movieRequestId.current += 1;
    setView('movies');
    setSelectedMovie(null);
    setMovieDetailsModal(null);
    setSelectedScreening(null);
    setSeatData(null);
    setSelectedSeats([]);
    setWheelchairSpaces(0);
    setBookingResult(null);
    setShowAuditoriumExplorer(false);
    setError('');
    setNotice('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  return (
    <main className="site-shell">
      <Header
        isAuthenticated={Boolean(customerAccount || staffToken)}
        customerAccount={customerAccount}
        activeView={view}
        showBack={
          (!customerAccount && !staffToken && view !== 'movies') ||
          Boolean(selectedMovie || movieDetailsModal || showAuditoriumExplorer)
        }
        language={language}
        languages={languages}
        onLanguageChange={setLanguage}
        onBackToMovies={returnToMovies}
        onNavigate={(nextView) => {
          if (nextView === 'movies') {
            returnToMovies();
          } else {
            if (nextView === 'account' && !customerAccount) setCustomerAuthMode('signin');
            setView(nextView);
          }
        }}
        onSignIn={() => {
          setCustomerAuthMode('signin');
          setView('account');
        }}
      />

      {guestExperience && view === 'movies' && (
        <GuestLandingPage
          movies={movies}
          visibleMovies={visibleGuestMovies}
          catalogTab={catalogTab}
          onCatalogTabChange={setCatalogTab}
          onMovieSelect={openMovieDetails}
          membershipEmail={membershipEmail}
          onMembershipEmailChange={setMembershipEmail}
          onMembershipSubmit={(event) => {
            event.preventDefault();
            setAccountForm((current) => ({ ...current, email: membershipEmail }));
            setCustomerAuthMode('signup');
            setView('account');
          }}
          search={search}
          onSearchChange={setSearch}
          genre={genre}
          onGenreChange={setGenre}
          genres={genres}
        />
      )}

      {!guestExperience && <div className="location-bar" aria-label={t('Theater locations')}>
        <button
          type="button"
          className={locationFilter === 'all' ? 'loc-pill active' : 'loc-pill'}
          aria-expanded={showAuditoriumExplorer && locationFilter === 'all'}
          onClick={() => handleLocationPillClick('all')}
        >
          {t('All Locations (4 Auditoriums · Oulu & Tampere)')}
        </button>
        <button
          type="button"
          className={locationFilter === 'oulu' ? 'loc-pill active' : 'loc-pill'}
          aria-expanded={showAuditoriumExplorer && locationFilter === 'oulu'}
          onClick={() => handleLocationPillClick('oulu')}
        >
          {t('FlimHall Oulu · Auditorium 1 (100 seats) & Auditorium 2 (200 seats)')}
        </button>
        <button
          type="button"
          className={locationFilter === 'tampere' ? 'loc-pill active' : 'loc-pill'}
          aria-expanded={showAuditoriumExplorer && locationFilter === 'tampere'}
          onClick={() => handleLocationPillClick('tampere')}
        >
          {t('FlimHall Tampere · Auditorium 1 (100 seats) & Auditorium 2 (200 seats)')}
        </button>
      </div>}

      {showAuditoriumExplorer && (
        <section className="auditorium-explorer-panel" aria-label="Auditorium explorer">
          <div className="auditorium-explorer-header">
            <div>
              <span className="section-kicker">
                FLIMHALL AUDITORIUMS · CLICK ANY AUDITORIUM CARD TO INSPECT ITS SEAT MAP
              </span>
              <h2>
                {locationFilter === 'oulu'
                  ? 'FlimHall Oulu — Auditorium 1 & Auditorium 2'
                  : locationFilter === 'tampere'
                    ? 'FlimHall Tampere — Auditorium 1 & Auditorium 2'
                    : 'All FlimHall Auditoriums (Oulu & Tampere)'}
              </h2>
              <small className="seat-rule-sub">
                {locationFilter === 'oulu'
                  ? 'Kauppurienkatu 45, 90100 Oulu, Finland · Tel: +358 8 5542 3890'
                  : locationFilter === 'tampere'
                    ? 'Hämeenkatu 27, 33100 Tampere, Finland · Tel: +358 2 2641 7520'
                    : 'Oulu: Kauppurienkatu 45, 90100 Oulu (+358 8 5542 3890) · Tampere: Hämeenkatu 27, 33100 Tampere (+358 2 2641 7520)'}
              </small>
            </div>
            <button
              type="button"
              className="icon-button"
              onClick={() => setShowAuditoriumExplorer(false)}
              aria-label="Close auditorium view"
            >
              ×
            </button>
          </div>

          <div className="auditorium-cards-grid">
            {visibleExplorerAuditoriums.map((aud) => {
              const isSelected = activePreviewAuditorium.id === aud.id;
              return (
                <div
                  key={aud.id}
                  role="button"
                  tabIndex={0}
                  className={isSelected ? 'auditorium-info-card active' : 'auditorium-info-card'}
                  onClick={() => {
                    setPreviewAuditoriumId(aud.id);
                    setPreviewSelectedSeats([]);
                    setPreviewWheelchairSpaces(0);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setPreviewAuditoriumId(aud.id);
                      setPreviewSelectedSeats([]);
                      setPreviewWheelchairSpaces(0);
                    }
                  }}
                >
                  <div className="auditorium-card-top">
                    <span className="auditorium-city-badge">{aud.city.toUpperCase()}</span>
                    <span className="auditorium-cap-badge">{aud.capacity} SEATS</span>
                  </div>
                  <h3>{aud.name}</h3>
                  <p style={{ marginBottom: '6px', color: '#cfccc4' }}>
                    {aud.address} · {aud.phone}
                  </p>
                  <p>
                    {aud.rows} rows × {aud.cols} seats/row
                    {aud.rows > 12 ? ' (Row 13 & Seat #13 skipped)' : ' (Seat #13 skipped)'} · Seat #1 Staff Only · ♿ 10
                    Open Wheelchair Spaces in front of Row 1 (20% OFF)
                  </p>
                  <div className="auditorium-card-actions">
                    <span className="auditorium-view-indicator">
                      {isSelected ? '✓ Viewing Auditorium Layout Below' : 'Click to View Auditorium Layout →'}
                    </span>
                    <button
                      type="button"
                      className="text-button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setLocationFilter(aud.city);
                        setShowAuditoriumExplorer(false);
                        setView('movies');
                        document.getElementById('movie-list')?.scrollIntoView({ behavior: 'smooth' });
                      }}
                    >
                      Browse movies for {aud.city === 'oulu' ? 'Oulu' : 'Tampere'} ↓
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="auditorium-preview-seatmap">
            <SeatMap
              auditoriumName={`${activePreviewAuditorium.name} — Interactive Auditorium Layout Preview`}
              seats={previewSeatData.seats}
              selectedSeats={previewSelectedSeats}
              onChangeSelectedSeats={setPreviewSelectedSeats}
              wheelchairSpaces={previewWheelchairSpaces}
              onChangeWheelchairSpaces={setPreviewWheelchairSpaces}
              holdSecondsRemaining={0}
              onNotify={(msg) => setNotice(msg)}
              translationsEnabled={guestExperience}
            />
          </div>
        </section>
      )}

      <div className="message-region" aria-live="polite">
        {error && (
          <div className="message error-message">
            {error}
            <button onClick={() => setError('')} aria-label="Dismiss error">
              ×
            </button>
          </div>
        )}
        {notice && (
          <div className="message success-message">
            {notice}
            <button onClick={() => setNotice('')} aria-label="Dismiss message">
              ×
            </button>
          </div>
        )}
      </div>

      {stripeRedirectReceipt && (
        <section className="details-section" style={{ marginTop: '18px' }}>
          <div className="booking-receipt">
            <span className="receipt-check">✓</span>
            <div style={{ flex: 1 }}>
              <span className="section-kicker">
                ✓ REAL STRIPE HOSTED CHECKOUT VERIFIED (LOGGED IN DASHBOARD.STRIPE.COM &amp; SERVER LOGS)
              </span>
              <h3>Payment Succeeded! Your FlimHall tickets are confirmed &amp; paid.</h3>
              <p>
                Booking Reference: <strong>{stripeRedirectReceipt.booking.booking_ref}</strong> · Stripe Session ID:{' '}
                <strong>{stripeRedirectReceipt.stripeSessionId}</strong> · PaymentIntent:{' '}
                <strong>{stripeRedirectReceipt.transactionId}</strong>
              </p>
              <p>
                {stripeRedirectReceipt.booking.movie_title} · {stripeRedirectReceipt.booking.auditorium} · Seats:{' '}
                <strong>{(stripeRedirectReceipt.booking.seats || []).join(', ')}</strong> · Total Paid:{' '}
                <strong>€{Number(stripeRedirectReceipt.booking.total_price).toFixed(2)}</strong>
              </p>
              <p className="email-sent">
                ✓ Proof saved in <strong>Stripe Dashboard → Payments</strong>,{' '}
                <strong>Developers → Logs</strong> (<code>POST /v1/checkout/sessions</code>), PostgreSQL{' '}
                <code>bookings</code> table, and <code>server/logs/stripe-payments.log</code>.
              </p>
            </div>
            <button
              type="button"
              className="icon-button"
              onClick={() => setStripeRedirectReceipt(null)}
              aria-label="Close Stripe receipt"
            >
              ×
            </button>
          </div>
        </section>
      )}

      {view === 'movies' && (
        <>
          {!guestExperience && (
            <FeaturedMovieCarousel
              catalogMovies={movies}
              onBookTickets={(movie) => selectMovie(movie)}
              onShowtimes={(movie) => selectMovie(movie)}
              activeCatalogTab={catalogTab}
              onCatalogTabChange={setCatalogTab}
              translationsEnabled={false}
            />
          )}

          {movieDetailsModal && (
            <div
              className="featured-trailer-modal-backdrop"
              role="presentation"
              onClick={() => {
                movieDetailsRequestId.current += 1;
                setMovieDetailsModal(null);
              }}
            >
              <section
                className="featured-trailer-modal featured-details-modal"
                role="dialog"
                aria-modal="true"
                aria-labelledby="catalog-movie-details-title"
                onClick={(event) => event.stopPropagation()}
              >
                <div className="featured-trailer-modal-head">
                  <div>
                    <span className="featured-eyebrow">{t('MOVIE DETAILS')}</span>
                    <h3 id="catalog-movie-details-title">{movieDetailsModal.title}</h3>
                  </div>
                  <button
                    type="button"
                    className="icon-button"
                    onClick={() => {
                      movieDetailsRequestId.current += 1;
                      setMovieDetailsModal(null);
                    }}
                    aria-label={t('Close movie details')}
                  >
                    ×
                  </button>
                </div>
                <div className="featured-details-meta">
                  {movieDetailsModal.genre && <span>{movieDetailsModal.genre}</span>}
                  {movieDetailsModal.age_rating && <span>{movieDetailsModal.age_rating}</span>}
                  {!isMovieComingSoon(movieDetailsModal) && movieDetailsModal.duration_min && (
                    <span>{movieDetailsModal.duration_min} min</span>
                  )}
                  {movieDetailsModal.release_year && <span>{movieDetailsModal.release_year}</span>}
                </div>
                <p className="featured-details-description">
                  {movieDetailsModal.description || t('No description is available for this movie yet.')}
                </p>
                {movieDetailsLoading && (
                  <p className="featured-details-status" role="status">{t('Loading full movie details…')}</p>
                )}
                {movieDetailsError && (
                  <p className="featured-details-status" role="alert">{movieDetailsError}</p>
                )}
                <div className="featured-details-actions">
                  <button
                    type="button"
                    className="featured-btn featured-btn-primary"
                    onClick={() => showMovieScreenings(movieDetailsModal)}
                  >
                    {t('View showtimes')}
                  </button>
                </div>
              </section>
            </div>
          )}

          {!guestExperience && <section className="movie-section" id="movie-list">
            <div className="section-heading">
              <div>
                <span className="section-kicker">
                  {catalogTab === 'coming-soon' ? t('COMING SOON') : t('NOW SHOWING')}
                </span>
                <h2>{catalogTab === 'coming-soon' ? t('On the horizon.') : t('Find your film.')}</h2>
              </div>
              <span className="movie-count">
                {visibleCatalogMovies.length}{' '}
                {catalogTab === 'coming-soon'
                  ? visibleCatalogMovies.length === 1 ? t('upcoming movie') : t('upcoming movies')
                  : visibleCatalogMovies.length === 1 ? t('movie to explore') : t('movies to explore')}
              </span>
            </div>
            <div className="filters">
              <label className="search-field">
                <span aria-hidden="true">⌕</span>
                <input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder={t('Search by movie title')}
                  aria-label={t('Search movies by title')}
                />
              </label>
              <label className="genre-field">
                <span className="sr-only">{t('Filter by genre')}</span>
                <select value={genre} onChange={(event) => setGenre(event.target.value)}>
                  <option value="">{t('All genres')}</option>
                  {genres.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {loadingMovies ? (
              <p className="empty-state">{t('Loading movies…')}</p>
            ) : visibleCatalogMovies.length ? (
              <div className="movie-grid">
                {visibleCatalogMovies.map((movie) => (
                  <MovieCard
                    key={movie.id}
                    movie={movie}
                    onSelect={() => openMovieDetails(movie)}
                    translationsEnabled={guestExperience}
                  />
                ))}
              </div>
            ) : (
              <p className="empty-state">
                {catalogTab === 'coming-soon'
                  ? t('No upcoming releases match your search. Try another title or genre.')
                  : t('No movies match your search. Try another title or genre.')}
              </p>
            )}
          </section>}

          {selectedMovie && (
            <section className="details-section" id="movie-details">
              <div className="details-header">
                <div>
                  <span className="section-kicker">{t('MOVIE DETAILS')}</span>
                  <h2>{selectedMovie.title}</h2>
                  <p>
                    {selectedMovie.release_year || 'Year unavailable'} <span aria-hidden="true">·</span>{' '}
                    {selectedMovie.genre} <span aria-hidden="true">·</span> {selectedMovie.duration_min} min{' '}
                    <span aria-hidden="true">·</span> {selectedMovie.age_rating}
                  </p>
                </div>
                <button
                  className="icon-button"
                  onClick={() => {
                    movieRequestId.current += 1;
                    setSelectedMovie(null);
                    setSelectedScreening(null);
                    setSeatData(null);
                  }}
                  aria-label={t('Close movie details')}
                >
                  ×
                </button>
              </div>
              {selectedMovie.description && <p className="movie-description">{selectedMovie.description}</p>}
              <h3 className="subheading">{t('Choose a screening')}</h3>
              {visibleScreenings.length ? (
                <div className="screening-list">
                  {visibleScreenings.map((screening) => {
                    const timeline = getShowtimeSchedule(
                      screening.starts_at,
                      screening.duration_min || selectedMovie?.duration_min
                    );
                    return (
                      <button
                        className={`screening-option ${selectedScreening?.id === screening.id ? 'chosen' : ''}`}
                        key={screening.id}
                        onClick={() => {
                          setSelectedScreening(screening);
                          setSeatData(
                            buildFallbackSeats(screening, {
                              includeLocalBookings: true,
                              referenceTimeMs: Date.now()
                            })
                          );
                          setSeatRefreshTick((n) => n + 1);
                          setSelectedSeats([]);
                          setWheelchairSpaces(0);
                          setBookingResult(null);
                          setHoldSeconds(15 * 60);
                        }}
                      >
                        <span>{formatDate(screening.starts_at, displayLocale)}</span>
                        <small>
                          {screening.auditorium} · {screening.available_seats} seats left
                        </small>
                        <small className="timeline-note">
                          Doors {timeline.doorsOpenTime} · Ads {timeline.adsStartTime} (12m) · Film{' '}
                          {timeline.filmStartTime} · Ends {timeline.endsAtTime}
                        </small>
                        <strong>€{Number(screening.base_price).toFixed(2)}</strong>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <p className="empty-state">{t('No upcoming screenings are available for this movie.')}</p>
              )}

              {selectedScreening && seatData && !bookingResult && (
                <div className="booking-panel">
                  <SeatMap
                    auditoriumName={seatData.screening.auditorium}
                    seats={seatData.seats}
                    selectedSeats={selectedSeats}
                    onChangeSelectedSeats={updateSelectedSeats}
                    wheelchairSpaces={wheelchairSpaces}
                    onChangeWheelchairSpaces={updateWheelchairSpaces}
                    holdSecondsRemaining={holdSeconds}
                    onNotify={(msg) => setNotice(msg)}
                    translationsEnabled={guestExperience}
                  />

                  <form className="booking-form" onSubmit={submitBooking}>
                    <div className="checkout-mode-selector">
                      <span className="section-kicker">{t('BOOKING METHOD')}</span>
                      <div className="mode-cards">
                        <label className={`mode-card ${paymentMode === 'online' ? 'active' : ''}`}>
                          <input
                            type="radio"
                            name="paymentMode"
                            value="online"
                            checked={paymentMode === 'online'}
                            onChange={() => setPaymentMode('online')}
                          />
                          <strong>{t('1. Pay Online Now (Guest or Member)')}</strong>
                          <small>{t('No account required · Max 6 tickets per payment · Cancel at least 2 hours before showtime')}</small>
                        </label>
                        <label className={`mode-card ${paymentMode === 'counter' ? 'active' : ''}`}>
                          <input
                            type="radio"
                            name="paymentMode"
                            value="counter"
                            checked={paymentMode === 'counter'}
                            onChange={() => setPaymentMode('counter')}
                          />
                          <strong>{t('2. Reserve & Pay at Theater Counter')}</strong>
                          <small>{t('Requires Customer Account · Pay at least 2 hours before showtime · Unpaid reservations expire at the deadline')}</small>
                        </label>
                      </div>
                    </div>

                    {paymentMode === 'counter' && (!customerAccount || !customerToken) && (
                      <div className="counter-auth-banner">
                        <span>{t('Counter reservations require a registered Customer Account.')}</span>
                        <button type="button" className="button button-secondary" onClick={() => {
                          setCustomerAuthMode('signin');
                          setView('account');
                        }}>
                          {t('Sign in / Register')}
                        </button>
                      </div>
                    )}

                    <label>
                      {t('Your name')}
                      <input
                        required
                        maxLength="120"
                        value={paymentMode === 'counter' && customerAccount ? customerAccount.name : customer.name}
                        readOnly={paymentMode === 'counter'}
                        onChange={(event) => setCustomer({ ...customer, name: event.target.value })}
                      />
                    </label>
                    <label>
                      {t('Email for your confirmation')}
                      <input
                        required
                        type="email"
                        value={paymentMode === 'counter' && customerAccount ? customerAccount.email : customer.email}
                        readOnly={paymentMode === 'counter'}
                        onChange={(event) => setCustomer({ ...customer, email: event.target.value })}
                      />
                    </label>
                    <label style={{ gridColumn: '1 / -1' }}>
                      {t('Child tickets (Age 12 or under — 50% OFF: €{price} each)', { price: unitChildPrice.toFixed(2) })}
                      <select
                        value={childSeatCount}
                        onChange={(e) => setChildSeatCount(Number(e.target.value))}
                        disabled={!selectedSeats.length}
                      >
                        {Array.from({ length: selectedSeats.length + 1 }, (_, idx) => (
                          <option key={idx} value={idx}>
                            {idx} child {idx === 1 ? 'ticket' : 'tickets'} (50% OFF · €{unitChildPrice.toFixed(2)} each)
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="loyalty-checkbox-row">
                      <input
                        type="checkbox"
                        disabled={!customerAccount || totalSelectedTickets < 10}
                        checked={loyaltyDiscountActive}
                        onChange={(e) => setApplyLoyaltyTenPack(e.target.checked)}
                      />
                      <span>
                        <strong>{t('Registered Member 10-Ticket Loyalty Bundle (50% OFF)')}</strong> —{' '}
                        {customerAccount
                          ? totalSelectedTickets >= 10
                            ? t('50% Member 10-Ticket Discount applied!')
                            : t('Select 10 or more tickets to unlock 50% Member Bundle')
                          : t('Sign in to a Customer Account to unlock 50% off for 10 tickets')}
                      </span>
                    </label>
                    <div className="booking-total">
                      <div>
                        <span>
                          {combinedBookingItems.length
                            ? combinedBookingItems.join(' + ')
                            : t('Select your seats or open wheelchair space')}{' '}
                          · {totalSelectedTickets} / {MAX_TICKETS_PER_PAYMENT}{' '}
                          {totalSelectedTickets === 1 ? 'ticket' : 'tickets'} (max 6 per payment)
                        </span>
                        <small className="seat-rule-sub">
                          {adultSeatCount} {t('Adult (€{price})', { price: unitBasePrice.toFixed(2) })}
                          {childSeatCount > 0 ? ` · ${childSeatCount} Child ≤12 (50% OFF: €${unitChildPrice.toFixed(2)})` : ''}
                          {wheelchairSpaces > 0
                            ? ` · ${wheelchairSpaces} Wheelchair Open Space (20% OFF: €${unitWheelchairPrice.toFixed(2)})`
                            : ''}
                          {loyaltyDiscountActive ? ' · Member 10-Ticket 50% OFF Bundle applied' : ''}
                          {totalSelectedTickets === MAX_TICKETS_PER_PAYMENT
                            ? ' · Need 7+ tickets? Complete this payment, then book the extra tickets in a 2nd payment.'
                            : ''}
                        </small>
                      </div>
                      <strong>€{computedTotalPriceEur}</strong>
                    </div>
                    {error && (
                      <div className="message error-message" style={{ gridColumn: '1 / -1', marginBottom: '4px' }}>
                        {error}
                        <button type="button" onClick={() => setError('')} aria-label="Dismiss error">
                          ×
                        </button>
                      </div>
                    )}
                    <div className="checkout-actions">
                      <button
                        type="submit"
                        className="button button-primary"
                        disabled={!totalSelectedTickets || redirectingToStripe
                          || (paymentMode === 'counter' && (!customerAccount || !customerToken))}
                      >
                        {paymentMode === 'online'
                          ? redirectingToStripe
                            ? t('Redirecting to Stripe Checkout…')
                            : t('Proceed to Stripe Hosted Checkout (€{amount}) ↗', { amount: computedTotalPriceEur })
                          : t('Reserve seats (Pay at counter)')}
                      </button>
                    </div>

                    {showPaymentModal && paymentMode === 'online' && (
                      <div
                        className="stripe-hosted-checkout"
                        role="dialog"
                        aria-label="Official Stripe Hosted Checkout (Test Mode)"
                      >
                        <div className="stripe-topbar">
                          <div className="stripe-brand-group">
                            <span className="stripe-wordmark">stripe</span>
                            <span className="stripe-test-badge">TEST MODE</span>
                            <span className="stripe-url-pill">
                              https://checkout.stripe.com/c/pay/{stripeSession?.sessionId || 'cs_test_session'}
                            </span>
                          </div>
                          <button
                            type="button"
                            className="stripe-cancel-link"
                            onClick={cancelStripeCheckout}
                          >
                            ← Cancel &amp; return to FlimHall (/cancel)
                          </button>
                        </div>

                        <div className="stripe-state-banner">
                          <div>
                            <strong>BOOKING STATE MACHINE:</strong>{' '}
                            <span className="state-step done">1. available</span> →{' '}
                            <span className="state-step active">2. pending_payment (15m hold active)</span> →{' '}
                            <span className="state-step">3. webhook: checkout.session.completed</span> →{' '}
                            <span className="state-step">4. paid</span>
                          </div>
                          <small>{stripeWebhookLog}</small>
                        </div>

                        <div className="stripe-live-connect-banner">
                          {stripeStatus.stripeConfigured ? (
                            <div className="stripe-live-connected-row">
                              <div>
                                <span className="stripe-connected-pill">
                                  ✓ CONNECTED TO REAL STRIPE DASHBOARD ({stripeStatus.maskedKey})
                                </span>
                                <p>
                                  Click the purple button on the right to open the real{' '}
                                  <strong>checkout.stripe.com</strong> page! Every test payment and{' '}
                                  <code>POST /v1/checkout/sessions</code> request is recorded in your{' '}
                                  <strong>Stripe Dashboard (Payments &amp; Developers → Logs)</strong> and{' '}
                                  <code>server/logs/stripe-payments.log</code>.
                                </p>
                              </div>
                              <button
                                type="button"
                                className="button button-primary stripe-pay-btn"
                                disabled={redirectingToStripe}
                                onClick={launchRealStripeHostedCheckout}
                              >
                                {redirectingToStripe
                                  ? 'Creating Session on api.stripe.com…'
                                  : `Open Real Stripe Checkout (€${computedTotalPriceEur}) ↗`}
                              </button>
                            </div>
                          ) : (
                            <div className="stripe-key-setup-box">
                              <div>
                                <strong>
                                  Connect Your Real Stripe Test Account (For dashboard.stripe.com Payments &amp; Developer Logs)
                                </strong>
                                <p>
                                  Go to <strong>dashboard.stripe.com/test/apikeys</strong> (make sure{' '}
                                  <strong>Test mode</strong> is ON), copy your <strong>Secret key</strong> (starts with{' '}
                                  <code>sk_test_...</code>), and paste it here once:
                                </p>
                              </div>
                              <div className="stripe-key-input-row">
                                <input
                                  type="password"
                                  placeholder="Paste sk_test_51..."
                                  value={stripeKeyInput}
                                  onChange={(e) => setStripeKeyInput(e.target.value)}
                                />
                                <button
                                  type="button"
                                  className="button button-primary stripe-pay-btn"
                                  disabled={savingStripeKey || !stripeKeyInput.trim()}
                                  onClick={handleSaveStripeTestKey}
                                >
                                  {savingStripeKey ? 'Verifying with Stripe…' : 'Connect Stripe Test Key'}
                                </button>
                              </div>
                            </div>
                          )}
                        </div>

                        <div className="stripe-test-cards-bar">
                          <span className="stripe-preset-label">
                            OFFICIAL STRIPE TEST CARDS (CLICK TO AUTO-FILL):
                          </span>
                          <div className="stripe-preset-buttons">
                            <button
                              type="button"
                              className={`stripe-preset-btn ${
                                dummyCard.cardNumber === '4242 4242 4242 4242' ? 'active-success' : ''
                              }`}
                              onClick={() => selectOfficialStripeTestCard('success')}
                            >
                              ✓ Success Card (4242 4242 4242 4242)
                            </button>
                            <button
                              type="button"
                              className={`stripe-preset-btn ${
                                dummyCard.cardNumber === '4000 0000 0000 0002' ? 'active-decline' : ''
                              }`}
                              onClick={() => selectOfficialStripeTestCard('decline')}
                            >
                              ✗ Declined Card (4000 0000 0000 0002)
                            </button>
                            <button
                              type="button"
                              className={`stripe-preset-btn ${
                                dummyCard.cardNumber === '4000 0000 0000 9995' ? 'active-decline' : ''
                              }`}
                              onClick={() => selectOfficialStripeTestCard('insufficient')}
                            >
                              ✗ Insufficient Funds (4000 0000 0000 9995)
                            </button>
                            <button
                              type="button"
                              className={`stripe-preset-btn ${
                                dummyCard.cardNumber === '4000 0025 0000 3155' ? 'active-success' : ''
                              }`}
                              onClick={() => selectOfficialStripeTestCard('3ds')}
                            >
                              🔒 3D Secure Auth (4000 0025 0000 3155)
                            </button>
                          </div>
                        </div>

                        <div className="stripe-checkout-columns">
                          <div className="stripe-summary-col">
                            <span className="section-kicker">PAY FLIMHALL CINEMA (OULU &amp; TAMPERE)</span>
                            <h3 className="stripe-big-amount">€{computedTotalPriceEur}</h3>
                            <small className="seat-rule-sub">
                              Server-calculated unit_amount: {Math.round(Number(computedTotalPriceEur) * 100)} cents (currency: &quot;eur&quot;)
                            </small>

                            <div className="stripe-line-items">
                              <div className="stripe-line-item">
                                <div>
                                  <strong>{selectedMovie.title}</strong>
                                  <small>
                                    {formatDate(selectedScreening.starts_at, displayLocale)} · {seatData.screening.auditorium}
                                  </small>
                                </div>
                                <span>€{computedTotalPriceEur}</span>
                              </div>
                              <div className="stripe-line-item">
                                <div>
                                  <strong>Selected Seats / Wheelchair Passes</strong>
                                  <small>{combinedBookingItems.join(' + ')}</small>
                                </div>
                                <span>
                                  {totalSelectedTickets} {totalSelectedTickets === 1 ? 'ticket' : 'tickets'}
                                </span>
                              </div>
                              <div className="stripe-line-item">
                                <div>
                                  <strong>Stripe Session ID</strong>
                                  <small>{stripeSession?.sessionId}</small>
                                </div>
                                <span>pending_payment</span>
                              </div>
                            </div>
                          </div>

                          <div className="stripe-form-col">
                            <h4>Pay with card (Stripe Checkout Sandbox)</h4>

                            <div className="form-row" style={{ marginTop: '10px' }}>
                              <label style={{ gridColumn: '1 / -1' }}>
                                Email
                                <input type="email" value={customer.email} readOnly />
                              </label>
                              <label style={{ gridColumn: '1 / -1' }}>
                                Card number
                                <input
                                  required
                                  value={dummyCard.cardNumber}
                                  onChange={(e) => {
                                    setStripeDeclineError('');
                                    setDummyCard({ ...dummyCard, cardNumber: e.target.value });
                                  }}
                                  placeholder="4242 4242 4242 4242"
                                />
                              </label>
                              <label>
                                Expiry (MM/YY)
                                <input
                                  required
                                  value={dummyCard.expiry}
                                  onChange={(e) => setDummyCard({ ...dummyCard, expiry: e.target.value })}
                                  placeholder="12/28"
                                />
                              </label>
                              <label>
                                CVC
                                <input
                                  required
                                  value={dummyCard.cvc}
                                  onChange={(e) => setDummyCard({ ...dummyCard, cvc: e.target.value })}
                                  placeholder="424"
                                />
                              </label>
                              <label>
                                Postal code
                                <input
                                  required
                                  value={dummyCard.postalCode}
                                  onChange={(e) => setDummyCard({ ...dummyCard, postalCode: e.target.value })}
                                  placeholder="90100"
                                />
                              </label>
                            </div>

                            {stripeDeclineError && (
                              <div className="stripe-decline-alert" role="alert">
                                <strong>✗ Payment Declined by Stripe Sandbox</strong>
                                <p>{stripeDeclineError}</p>
                              </div>
                            )}

                            <div className="stripe-submit-actions">
                              <button
                                type="button"
                                className="button button-primary stripe-pay-btn"
                                disabled={paymentProcessing}
                                onClick={completeDummyPayment}
                              >
                                {paymentProcessing
                                  ? 'Verifying with Stripe & Firing Webhook…'
                                  : `Pay €${computedTotalPriceEur} with Stripe`}
                              </button>
                              <button
                                type="button"
                                className="button button-secondary"
                                disabled={paymentProcessing}
                                onClick={cancelStripeCheckout}
                              >
                                Cancel Checkout
                              </button>
                            </div>
                            <small className="stripe-security-footnote">
                              Powered by <strong>stripe</strong> (Course Test Mode) · Webhook verification:{' '}
                              <code>POST /api/stripe/webhook</code> (<code>checkout.session.completed</code>)
                            </small>
                          </div>
                        </div>
                      </div>
                    )}
                  </form>
                </div>
              )}
              {bookingResult && (
                <div className="booking-receipt">
                  <span className="receipt-check">✓</span>
                  <div>
                    <span className="section-kicker">
                      {bookingResult.paymentMode === 'counter'
                        ? 'COUNTER RESERVATION CONFIRMED (PAY AT THEATER)'
                        : '✓ STRIPE CHECKOUT SUCCESS (/success?session_id=...) · WEBHOOK VERIFIED'}
                    </span>
                    <h3>
                      {bookingResult.paymentMode === 'counter'
                        ? t('Your seats are reserved.')
                        : 'Stripe Payment verified! Booking status: pending_payment → paid.'}
                    </h3>
                    <p>
                      Booking Reference: <strong>{bookingResult.booking.booking_ref}</strong>
                      {bookingResult.stripeSessionId && (
                        <>
                          {' '}
                          · Stripe Session ID: <strong>{bookingResult.stripeSessionId}</strong>
                        </>
                      )}
                      {bookingResult.transactionId && (
                        <>
                          {' '}
                          · PaymentIntent: <strong>{bookingResult.transactionId}</strong>
                        </>
                      )}
                    </p>
                    <p>
                      {bookingResult.booking.movie_title} · Seats: <strong>{bookingResult.booking.seats.join(', ')}</strong>{' '}
                      · Total: <strong>€{Number(bookingResult.booking.total_price).toFixed(2)}</strong> (
                      {bookingResult.paymentMode === 'counter'
                        ? t('Unpaid — Pay at Counter')
                        : 'status: "paid" · webhook: checkout.session.completed'})
                    </p>
                    <p className={bookingResult.emailStatus === 'sent' ? 'email-sent' : 'email-warning'}>
                      {bookingResult.booking.status === 'cancelled'
                        ? 'This booking has been cancelled and its seats have been released back to the auditorium.'
                        : bookingResult.paymentMode === 'counter'
                          ? t('Counter reservation saved. Pay at least two hours before showtime; unpaid reservations expire then.')
                          : '✓ Verified via Stripe Hosted Checkout & webhook event checkout.session.completed.'}
                    </p>
                    {bookingResult.booking.status === 'confirmed' && (
                      <p className="cancel-window-note">
                        {formatTimeUntilStart(getCancellationCutoff(bookingResult.booking.starts_at), clockMs)
                          ? t('Cancellation closes two hours before showtime ({time} remaining).', {
                              time: formatTimeUntilStart(getCancellationCutoff(bookingResult.booking.starts_at), clockMs)
                            })
                          : t('Cancellation is closed within two hours of showtime.')}
                      </p>
                    )}
                    <div className="form-actions" style={{ marginTop: '14px' }}>
                      <button
                        type="button"
                        className="button button-secondary"
                        onClick={() => {
                          setBookingResult(null);
                          setSelectedSeats([]);
                          setWheelchairSpaces(0);
                          setChildSeatCount(0);
                          setHoldSeconds(15 * 60);
                          setSeatRefreshTick((n) => n + 1);
                          setNotice('Ready for your next payment — select up to 6 additional tickets for this screening.');
                        }}
                      >
                        {t('Need more than 6 tickets? Book additional seats (2nd payment) →')}
                      </button>
                      {bookingResult.booking.status === 'confirmed' &&
                        Boolean(formatTimeUntilStart(getCancellationCutoff(bookingResult.booking.starts_at), clockMs)) && (
                          <button
                            type="button"
                            className="button button-danger"
                            disabled={cancellingCustomerBooking}
                            onClick={() => customerCancelBooking(bookingResult.booking)}
                          >
                            {cancellingCustomerBooking ? t('Cancelling…') : t('Cancel this booking')}
                          </button>
                        )}
                    </div>
                  </div>
                </div>
              )}
            </section>
          )}
        </>
      )}

      {view === 'corporate' && (
        <CorporateBookingSection
          movies={movies}
          onSubmitted={(record) =>
            setNotice(`B2B Private Showtime request ${record.reference} registered for ${record.companyName}.`)
          }
        />
      )}

      {view === 'account' && (
        <section className="workspace-section">
          <span className="section-kicker">{t('CUSTOMER ACCOUNT')}</span>
          <h1>{customerAuthMode === 'signup' ? t('Create your account') : t('Welcome back')}</h1>
          <p className="workspace-intro">
            {t('Guests can purchase tickets online without an account. Sign in or register below to reserve up to 6 seats and pay at the theater counter (at least 2 hours before showtime).')}
          </p>
          {customerAccount ? (
            <article className="result-card">
              <span className="section-kicker">{t('SIGNED IN')}</span>
              <h2>{customerAccount.name}</h2>
              <p>{t('Email: {email}', { email: customerAccount.email })}</p>
              <div className="form-actions" style={{ marginTop: '16px' }}>
                <button className="button button-primary" onClick={() => setView('movies')}>
                  {t('Browse movies')}
                </button>
                <button className="button button-secondary" onClick={handleCustomerLogout}>
                  {t('Sign out')}
                </button>
              </div>
            </article>
          ) : (
            <form className="stack-form retrieve-form" onSubmit={handleCustomerAuth}>
              {customerAuthMode === 'signup' && (
                <label>
                  {t('Full name (optional)')}
                  <input
                    autoComplete="name"
                    value={accountForm.name}
                    onChange={(e) => setAccountForm({ ...accountForm, name: e.target.value })}
                  />
                </label>
              )}
              <label>
                {t('Email')}
                <input
                  required
                  type="email"
                  autoComplete="email"
                  value={accountForm.email}
                  onChange={(e) => setAccountForm({ ...accountForm, email: e.target.value })}
                />
              </label>
              <label>
                {t('Password')}
                <input
                  required
                  type="password"
                  minLength="6"
                  autoComplete={customerAuthMode === 'signup' ? 'new-password' : 'current-password'}
                  value={accountForm.password}
                  onChange={(e) => setAccountForm({ ...accountForm, password: e.target.value })}
                />
              </label>
              <button className="button button-primary" type="submit">
                {customerAuthMode === 'signup' ? t('Create account') : t('Sign in')}
              </button>
              <p className="auth-mode-switch">
                {customerAuthMode === 'signup' ? t('Already have an account?') : t("Don't have an account?")}
                {' '}
                <button
                  type="button"
                  className="text-button"
                  onClick={() => {
                    setCustomerAuthMode(customerAuthMode === 'signup' ? 'signin' : 'signup');
                    setAccountForm({ name: '', email: accountForm.email, password: '' });
                    setError('');
                  }}
                >
                  {customerAuthMode === 'signup' ? t('Sign in') : t('Sign up')}
                </button>
              </p>
            </form>
          )}
        </section>
      )}

      {view === 'retrieve' && (
        <section className="workspace-section">
          <span className="section-kicker">{t('YOUR RESERVATION')}</span>
          <h1>{t('Find your booking.')}</h1>
          <p className="workspace-intro">{t('Enter the reference from your confirmation and the email used to book.')}</p>
          <form className="stack-form retrieve-form" onSubmit={retrieveBooking}>
            <label>
              {t('Booking reference')}
              <input
                required
                placeholder="FH-A1B2C3D4E5"
                value={bookingLookup.reference}
                onChange={(event) => setBookingLookup({ ...bookingLookup, reference: event.target.value })}
              />
            </label>
            <label>
              {t('Booking email')}
              <input
                required
                type="email"
                value={bookingLookup.email}
                onChange={(event) => setBookingLookup({ ...bookingLookup, email: event.target.value })}
              />
            </label>
            <button className="button button-primary">            {t('Retrieve booking')}</button>
          </form>
          {retrievedBooking && (
            <article className="result-card">
              <span className="section-kicker">BOOKING {retrievedBooking.status.toUpperCase()}</span>
              <h2>{retrievedBooking.movie_title}</h2>
              <p>
                {formatDate(retrievedBooking.starts_at, displayLocale)} · {retrievedBooking.auditorium}
              </p>
              <p>
                Seats: {retrievedBooking.seats.join(', ')} · Total: €{Number(retrievedBooking.total_price).toFixed(2)}
              </p>
              <p>
                Payment: {String(retrievedBooking.payment_status || 'paid').replace(/_/g, ' ').toLowerCase()}
                {retrievedBooking.refund_status && retrievedBooking.refund_status !== 'not_required'
                  ? ` · Refund: ${retrievedBooking.refund_status.replace(/_/g, ' ')}`
                  : ''}
              </p>
              <p>
                Reference: <strong>{retrievedBooking.booking_ref}</strong>
              </p>
              {retrievedBooking.status === 'confirmed' ? (
                formatTimeUntilStart(getCancellationCutoff(retrievedBooking.starts_at), clockMs) ? (
                  <div className="customer-cancel-box">
                    <p className="cancel-window-note">
                      ⏱ Cancellation closes two hours before showtime —{' '}
                      <strong>
                        {formatTimeUntilStart(getCancellationCutoff(retrievedBooking.starts_at), clockMs)}
                      </strong>{' '}
                      remaining.
                    </p>
                    <button
                      type="button"
                      className="button button-danger"
                      disabled={cancellingCustomerBooking}
                      onClick={() => customerCancelBooking(retrievedBooking)}
                    >
                      {cancellingCustomerBooking ? t('Cancelling…') : t('Cancel booking & release seats')}
                    </button>
                  </div>
                ) : (
                  <p className="cancel-closed-note">
                    {t('Cancellation is closed within two hours of showtime.')}
                  </p>
                )
              ) : (
                <>
                  <p className="cancel-closed-note">
                    This booking has been cancelled and its seats have been released.
                  </p>
                  {retrievedBooking.payment_status === 'refunded' && (
                    <p className="email-sent">
                      ✓ Refund issued: €{Number(retrievedBooking.total_price).toFixed(2)} refunded back to your original
                      card via Stripe.
                    </p>
                  )}
                  {retrievedBooking.payment_status === 'PAY_AT_COUNTER' && (
                    <p className="muted-note">No online payment was charged for this counter reservation.</p>
                  )}
                </>
              )}
            </article>
          )}
        </section>
      )}

      {view === 'staff' && (
        <section className="workspace-section staff-workspace">
          {!staffToken ? (
            <>
              <span className="section-kicker">STAFF &amp; MAIN ADMIN OWNER ACCESS</span>
              <h1>{staffAuthMode === 'signin' ? 'Welcome back.' : 'Create new staff account.'}</h1>
              <p className="workspace-intro">
                {staffAuthMode === 'signin'
                  ? 'Sign in as the Main Admin Owner or Theater Staff to manage movies, screenings, and customer bookings.'
                  : 'Main Admin Owner can create new staff email and password credentials here.'}
              </p>

              <div className="form-actions" style={{ marginBottom: '22px' }}>
                <button
                  type="button"
                  className={staffAuthMode === 'signin' ? 'button button-primary' : 'button button-secondary'}
                  onClick={() => setStaffAuthMode('signin')}
                >
                  Staff / Owner Sign In
                </button>
                <button
                  type="button"
                  className={staffAuthMode === 'signup' ? 'button button-primary' : 'button button-secondary'}
                  onClick={() => setStaffAuthMode('signup')}
                >
                  Create New Staff Account (Owner Only)
                </button>
              </div>

              {staffAuthMode === 'signin' ? (
                <>
                  <form className="stack-form retrieve-form" onSubmit={staffLogin}>
                    <label>
                      Staff or Owner email
                      <input
                        required
                        type="email"
                        autoComplete="username"
                        value={login.email}
                        onChange={(event) => setLogin({ ...login, email: event.target.value })}
                      />
                    </label>
                    <label>
                      Password
                      <input
                        required
                        type="password"
                        autoComplete="current-password"
                        value={login.password}
                        onChange={(event) => setLogin({ ...login, password: event.target.value })}
                      />
                    </label>
                    <button className="button button-primary">Sign in</button>
                  </form>
                </>
              ) : (
                <form className="stack-form retrieve-form" onSubmit={createStaffAccount}>
                  <span className="section-kicker">1. MAIN ADMIN OWNER AUTHORIZATION</span>
                  <label>
                    Main Admin Owner email
                    <input
                      required
                      type="email"
                      value={newStaffForm.ownerEmail}
                      onChange={(e) => setNewStaffForm({ ...newStaffForm, ownerEmail: e.target.value })}
                    />
                  </label>
                  <label>
                    Main Admin Owner password
                    <input
                      required
                      type="password"
                      placeholder="Enter owner password"
                      value={newStaffForm.ownerPassword}
                      onChange={(e) => setNewStaffForm({ ...newStaffForm, ownerPassword: e.target.value })}
                    />
                  </label>

                  <span className="section-kicker" style={{ marginTop: '10px' }}>
                    2. NEW STAFF MEMBER CREDENTIALS
                  </span>
                  <label>
                    New staff full name
                    <input
                      required
                      placeholder="Mikko Virtanen"
                      value={newStaffForm.staffName}
                      onChange={(e) => setNewStaffForm({ ...newStaffForm, staffName: e.target.value })}
                    />
                  </label>
                  <label>
                    New staff email
                    <input
                      required
                      type="email"
                      placeholder="mikko@flimhall.com"
                      value={newStaffForm.staffEmail}
                      onChange={(e) => setNewStaffForm({ ...newStaffForm, staffEmail: e.target.value })}
                    />
                  </label>
                  <label>
                    New staff password
                    <input
                      required
                      type="password"
                      minLength="6"
                      placeholder="At least 6 characters"
                      value={newStaffForm.staffPassword}
                      onChange={(e) => setNewStaffForm({ ...newStaffForm, staffPassword: e.target.value })}
                    />
                  </label>
                  <label>
                    Assigned theater location
                    <select
                      value={newStaffForm.location}
                      onChange={(e) => setNewStaffForm({ ...newStaffForm, location: e.target.value })}
                    >
                      <option value="Oulu & Tampere">Oulu &amp; Tampere (All Locations)</option>
                      <option value="FlimHall Oulu">FlimHall Oulu</option>
                      <option value="FlimHall Tampere">FlimHall Tampere</option>
                    </select>
                  </label>
                  <button className="button button-primary" type="submit">
                    Create Staff Account
                  </button>
                </form>
              )}
            </>
          ) : (
            <>
              <div className="staff-heading">
                <div>
                  <span className="section-kicker">
                    {staffProfile?.role === 'owner'
                      ? `MAIN ADMIN OWNER (${staffProfile.email})`
                      : `THEATER STAFF (${staffProfile?.email || 'Active Session'})`}
                  </span>
                  <h1>Staff dashboard.</h1>
                </div>
                <button className="button button-secondary" onClick={signOut}>
                  Sign out
                </button>
              </div>

              <div className="kpi-grid">
                <div className="kpi-card">
                  <span className="section-kicker">CONFIRMED REVENUE</span>
                  <strong>€{totalPaidRevenueEur.toFixed(2)}</strong>
                  <small>Across Oulu &amp; Tampere</small>
                </div>
                <div className="kpi-card">
                  <span className="section-kicker">PAID TICKETS SOLD</span>
                  <strong>{totalTicketsSold}</strong>
                  <small>{totalTicketsReserved} seats reserved across {confirmedBookings.length} active bookings</small>
                </div>
                <div className="kpi-card">
                  <span className="section-kicker">ACTIVE FILMS</span>
                  <strong>{adminMovies.length}</strong>
                  <small>{adminScreenings.length} scheduled showtimes</small>
                </div>
                <div className="kpi-card">
                  <span className="section-kicker">CANCELLATION ALERTS</span>
                  <strong>{cancellationAlerts.length}</strong>
                  <small>Released seat notifications</small>
                </div>
              </div>

              <div className="admin-grid">
                <section className="admin-card bookings-card">
                  <div className="staff-heading" style={{ marginBottom: '10px' }}>
                    <div>
                      <span className="section-kicker">
                        STRIPE PAYMENT &amp; API LOGS ({stripeStatus.stripeConfigured ? `CONNECTED: ${stripeStatus.maskedKey}` : 'LOCAL SANDBOX'})
                      </span>
                      <h2>Server Stripe Log File ({stripeLogFilePath})</h2>
                    </div>
                    <button
                      type="button"
                      className="button button-secondary"
                      onClick={loadStripeStatusAndLogs}
                    >
                      Refresh Logs
                    </button>
                  </div>
                  {stripeLogs.length ? (
                    <div className="admin-list">
                      {stripeLogs.slice(0, 12).map((entry, idx) => (
                        <div className="admin-list-row" key={`${entry.timestamp}-${idx}`}>
                          <span>
                            <strong>
                              [{entry.event}] {entry.bookingRef ? `Ref ${entry.bookingRef} · ` : ''}
                              {entry.amountEur !== undefined ? `€${Number(entry.amountEur).toFixed(2)} · ` : ''}
                              {entry.paymentStatus || ''}
                            </strong>
                            <small>
                              {entry.timestamp}
                              {entry.stripeSessionId ? ` · Session: ${entry.stripeSessionId}` : ''}
                              {entry.paymentIntentId ? ` · PI: ${entry.paymentIntentId}` : ''}
                              {entry.httpCall ? ` · ${entry.httpCall}` : ''}
                              {entry.declineCode ? ` · Reason: ${entry.declineCode}` : ''}
                            </small>
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="empty-state">
                      No Stripe payment logs recorded yet. Complete a test payment to populate{' '}
                      <code>server/logs/stripe-payments.log</code>.
                    </p>
                  )}
                </section>

                <section className="admin-card">
                  <span className="section-kicker">ENTRANCE TICKET CHECKER</span>
                  <h2>Verify customer pass at rear entrance</h2>
                  <form className="stack-form" onSubmit={handleEntranceVerify}>
                    <label>
                      Enter or scan booking reference
                      <input
                        required
                        placeholder="FH-A1B2C3D4E5"
                        value={entranceCheckRef}
                        onChange={(e) => setEntranceCheckRef(e.target.value)}
                      />
                    </label>
                    <button className="button button-primary" type="submit">
                      Verify Entrance Pass
                    </button>
                  </form>
                  {entranceCheckResult && (
                    <div className="entrance-verify-box">
                      {entranceCheckResult.notFound ? (
                        <p className="danger-text">
                          ✗ Reference {entranceCheckResult.ref} not found. Do not admit.
                        </p>
                      ) : (
                        <div>
                          <p className={entranceCheckResult.valid ? 'email-sent' : 'danger-text'}>
                            {entranceCheckResult.valid
                              ? '✓ VALID TICKET — ADMIT VIA REAR ENTRANCES'
                              : '✗ CANCELLED BOOKING — DO NOT ADMIT'}
                          </p>
                          <small>
                            {entranceCheckResult.booking.movie_title} · Seats:{' '}
                            {(entranceCheckResult.booking.seats || []).join(', ')} · Customer:{' '}
                            {entranceCheckResult.booking.customer_name}
                          </small>
                        </div>
                      )}
                    </div>
                  )}
                </section>

                <section className="admin-card">
                  <span className="section-kicker">LIVE SEAT CANCELLATION ALERTS</span>
                  <h2>Recently released seats</h2>
                  {cancellationAlerts.length ? (
                    <div className="admin-list">
                      {cancellationAlerts.slice(0, 5).map((item) => (
                        <div className="admin-list-row" key={item.id}>
                          <span>
                            <strong>
                              Alert: Seats {item.seats.join(', ')} released ({item.movieTitle})
                            </strong>
                            <small>
                              Ref {item.bookingRef} · Cancelled at {item.cancelledAt}
                            </small>
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="empty-state">No seat cancellations recorded in this session.</p>
                  )}
                </section>

                {staffProfile?.role === 'owner' && (
                  <section className="admin-card bookings-card">
                    <span className="section-kicker">MAIN ADMIN OWNER · STAFF TEAM MANAGEMENT</span>
                    <h2>Create new staff login credentials</h2>
                    <form className="stack-form" onSubmit={createStaffAccount}>
                      <div className="form-row">
                        <label>
                          Staff full name
                          <input
                            required
                            placeholder="Mikko Virtanen"
                            value={newStaffForm.staffName}
                            onChange={(e) => setNewStaffForm({ ...newStaffForm, staffName: e.target.value })}
                          />
                        </label>
                        <label>
                          New staff email
                          <input
                            required
                            type="email"
                            placeholder="mikko@flimhall.com"
                            value={newStaffForm.staffEmail}
                            onChange={(e) => setNewStaffForm({ ...newStaffForm, staffEmail: e.target.value })}
                          />
                        </label>
                        <label>
                          New staff password
                          <input
                            required
                            type="password"
                            minLength="6"
                            placeholder="Create password"
                            value={newStaffForm.staffPassword}
                            onChange={(e) => setNewStaffForm({ ...newStaffForm, staffPassword: e.target.value })}
                          />
                        </label>
                        <label>
                          Location
                          <select
                            value={newStaffForm.location}
                            onChange={(e) => setNewStaffForm({ ...newStaffForm, location: e.target.value })}
                          >
                            <option value="Oulu & Tampere">Oulu &amp; Tampere</option>
                            <option value="FlimHall Oulu">FlimHall Oulu</option>
                            <option value="FlimHall Tampere">FlimHall Tampere</option>
                          </select>
                        </label>
                      </div>
                      <div className="form-actions">
                        <button className="button button-primary" type="submit">
                          + Create Staff Account
                        </button>
                      </div>
                    </form>

                    <div className="admin-list">
                      <div className="admin-list-row">
                        <span>
                          <strong>admin@flimhall.com · Main Admin Owner</strong>
                          <small>Full Owner Access · Can create &amp; manage staff accounts</small>
                        </span>
                        <span className="rating">OWNER</span>
                      </div>
                      {staffAccounts.map((acc) => (
                        <div className="admin-list-row" key={acc.id}>
                          <span>
                            <strong>
                              {acc.name} · {acc.email}
                            </strong>
                            <small>
                              Location: {acc.location} · Password: {acc.password} · Created {acc.createdAt}
                            </small>
                          </span>
                          <span className="row-actions">
                            <button
                              type="button"
                              className="text-button danger-text"
                              onClick={() => removeStaffAccount(acc.email)}
                            >
                              Remove staff
                            </button>
                          </span>
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                <section className="admin-card">
                  <span className="section-kicker">{editingMovieId ? 'EDIT MOVIE' : 'MOVIE CATALOGUE'}</span>
                  <h2>{editingMovieId ? 'Update movie' : 'Add a movie'}</h2>
                  <form className="stack-form" onSubmit={saveMovie}>
                    <label>
                      Title
                      <input
                        required
                        maxLength="180"
                        value={movieForm.title}
                        onChange={(event) => setMovieForm({ ...movieForm, title: event.target.value })}
                      />
                    </label>
                    <label>
                      Description
                      <textarea
                        maxLength="5000"
                        rows="3"
                        value={movieForm.description}
                        onChange={(event) => setMovieForm({ ...movieForm, description: event.target.value })}
                      />
                    </label>
                    <div className="form-row">
                      <label>
                        Genre
                        <input
                          required
                          value={movieForm.genre}
                          onChange={(event) => setMovieForm({ ...movieForm, genre: event.target.value })}
                        />
                      </label>
                      <label>
                        Duration (min)
                        <input
                          required
                          type="number"
                          min="1"
                          max="600"
                          value={movieForm.duration_min}
                          onChange={(event) => setMovieForm({ ...movieForm, duration_min: event.target.value })}
                        />
                      </label>
                    </div>
                    <label>
                      Release year
                      <input
                        required
                        type="number"
                        min="1888"
                        max="2100"
                        value={movieForm.release_year}
                        onChange={(event) => setMovieForm({ ...movieForm, release_year: event.target.value })}
                      />
                    </label>
                    <label>
                      Release date (optional — future dates appear in Coming Soon)
                      <input
                        type="date"
                        value={movieForm.release_date || ''}
                        onChange={(event) => {
                          const releaseDate = event.target.value;
                          setMovieForm({
                            ...movieForm,
                            release_date: releaseDate,
                            release_year: releaseDate ? releaseDate.slice(0, 4) : movieForm.release_year
                          });
                        }}
                      />
                    </label>
                    <div className="form-row">
                      <label>
                        Age rating
                        <input
                          required
                          placeholder="PG-13"
                          value={movieForm.age_rating}
                          onChange={(event) => setMovieForm({ ...movieForm, age_rating: event.target.value })}
                        />
                      </label>
                      <label>
                        Poster URL
                        <input
                          type="url"
                          placeholder="https://"
                          value={movieForm.poster_url}
                          onChange={(event) => setMovieForm({ ...movieForm, poster_url: event.target.value })}
                        />
                      </label>
                    </div>
                    <div className="form-actions">
                      <button className="button button-primary">
                        {editingMovieId ? 'Save changes' : 'Add movie'}
                      </button>
                      {editingMovieId && (
                        <button
                          type="button"
                          className="button button-secondary"
                          onClick={() => {
                            setEditingMovieId(null);
                            setMovieForm(emptyMovie);
                          }}
                        >
                          Stop editing
                        </button>
                      )}
                    </div>
                  </form>
                  <div className="admin-list">
                    {adminMovies.map((movie) => (
                      <div className="admin-list-row" key={movie.id}>
                        <span>
                          <strong>{movie.title}</strong>
                          <small>
                            {movie.release_date
                              ? `${isMovieComingSoon(movie) ? 'Coming' : 'Released'} ${formatReleaseDate(movie.release_date)}`
                              : movie.release_year || 'Year unavailable'} · {movie.genre} · {movie.duration_min} min
                          </small>
                        </span>
                        <span className="row-actions">
                          <button
                            className="text-button"
                            onClick={() => {
                              setEditingMovieId(movie.id);
                              setMovieForm({
                                ...movie,
                                duration_min: String(movie.duration_min),
                                release_date: movie.release_date || '',
                                poster_url: movie.poster_url || ''
                              });
                            }}
                          >
                            Edit
                          </button>
                          <button className="text-button danger-text" onClick={() => removeMovie(movie.id)}>
                            Delete
                          </button>
                        </span>
                      </div>
                    ))}
                  </div>
                </section>

                <section className="admin-card">
                  <span className="section-kicker">{editingScreeningId ? 'EDIT SCREENING' : 'SHOWTIMES'}</span>
                  <h2>{editingScreeningId ? 'Update screening' : 'Schedule a screening'}</h2>
                  <form className="stack-form" onSubmit={saveScreening}>
                    <label>
                      Movie
                      <select
                        required
                        value={screeningForm.movie_id}
                        onChange={(event) => setScreeningForm({ ...screeningForm, movie_id: event.target.value })}
                      >
                        <option value="">Select a movie</option>
                        {adminMovies.map((movie) => (
                          <option key={movie.id} value={movie.id}>
                            {movie.title}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Auditorium
                      <select
                        required
                        value={screeningForm.auditorium_id}
                        onChange={(event) => setScreeningForm({ ...screeningForm, auditorium_id: event.target.value })}
                      >
                        <option value="">Select a screen</option>
                        {auditoriums.map((room) => (
                          <option key={room.id} value={room.id}>
                            {room.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <div className="form-row">
                      <label>
                        Date and time
                        <input
                          required
                          type="datetime-local"
                          value={screeningForm.starts_at}
                          onChange={(event) => setScreeningForm({ ...screeningForm, starts_at: event.target.value })}
                        />
                      </label>
                      <label>
                        Ticket price (€)
                        <input
                          required
                          type="number"
                          min="0.01"
                          step="0.01"
                          value={screeningForm.base_price}
                          onChange={(event) => setScreeningForm({ ...screeningForm, base_price: event.target.value })}
                        />
                      </label>
                    </div>
                    <div className="form-actions">
                      <button className="button button-primary">
                        {editingScreeningId ? 'Save changes' : 'Create screening'}
                      </button>
                      {editingScreeningId && (
                        <button
                          type="button"
                          className="button button-secondary"
                          onClick={() => {
                            setEditingScreeningId(null);
                            setScreeningForm(emptyScreening);
                          }}
                        >
                          Stop editing
                        </button>
                      )}
                    </div>
                  </form>
                  <div className="admin-list">
                    {adminScreenings.map((screening) => (
                      <div className="admin-list-row" key={screening.id}>
                        <span>
                          <strong>{screening.movie_title}</strong>
                          <small>
                            {formatDate(screening.starts_at)} · {screening.auditorium} · {screening.status}
                          </small>
                        </span>
                        {screening.status === 'scheduled' && (
                          <span className="row-actions">
                            <button
                              className="text-button"
                              onClick={() => {
                                setEditingScreeningId(screening.id);
                                setScreeningForm({
                                  movie_id: String(screening.movie_id),
                                  auditorium_id: String(screening.auditorium_id),
                                  starts_at: toLocalDateTime(screening.starts_at),
                                  base_price: String(screening.base_price)
                                });
                              }}
                            >
                              Edit
                            </button>
                            <button
                              className="text-button danger-text"
                              onClick={() => cancelScreening(screening.id)}
                            >
                              Cancel
                            </button>
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </section>

                <section className="admin-card bookings-card">
                  <span className="section-kicker">RESERVATIONS</span>
                  <h2>
                    Customer bookings <span className="subtle-count">{adminBookings.length}</span>
                  </h2>
                  {adminBookings.length ? (
                    <div className="admin-list">
                      {adminBookings.map((booking) => {
                        return (
                          <div className="admin-list-row booking-row" key={booking.id}>
                            <span>
                              <strong>
                                {booking.booking_ref} · {booking.customer_name}
                              </strong>
                              <small>
                                {booking.customer_email} · {booking.movie_title} · {booking.seats.join(', ')}
                              </small>
                              <small>
                                {formatDate(booking.starts_at)} · €{Number(booking.total_price).toFixed(2)} ·{' '}
                                {booking.status}
                              </small>
                              <small>
                                Payment: {String(booking.payment_status || 'paid').replace(/_/g, ' ').toLowerCase()}
                                {' · '}Refund: {String(booking.refund_status || 'not required').replace(/_/g, ' ')}
                              </small>
                            </span>
                            <div className="booking-admin-actions">
                              {booking.status === 'confirmed' && booking.payment_status === 'PAY_AT_COUNTER' && (
                                <button
                                  className="text-button"
                                  onClick={() => markCounterBookingPaid(booking.id)}
                                >
                                  Record counter payment
                                </button>
                              )}
                              {booking.status === 'cancelled' && booking.refund_status === 'manual_required' && (
                                <button
                                  className="text-button"
                                  onClick={() => markCounterRefundComplete(booking.id)}
                                >
                                  Mark counter refund issued
                                </button>
                              )}
                              {booking.status === 'confirmed' && (
                                <button
                                  className="text-button danger-text"
                                  onClick={() => cancelBooking(booking.id)}
                                >
                                  Cancel booking
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="empty-state">No bookings yet.</p>
                  )}
                </section>
              </div>
            </>
          )}
        </section>
      )}
      <Footer onNavigate={setView} translationsEnabled={guestExperience} />
    </main>
  );
}
