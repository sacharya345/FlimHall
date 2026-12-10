import { Router } from 'express';
import { getHealth } from '../controllers/healthController.js';
import { customerAuth, login, registerStaff } from '../controllers/authController.js';
import {
  getMovie,
  getSeats,
  listFeaturedMovies,
  listGenres,
  listMovies,
  listScreenings
} from '../controllers/movieController.js';
import { cancelCustomerBooking, createBooking, retrieveBooking } from '../controllers/bookingController.js';
import {
  cancelCheckoutSession,
  configureStripeTestKey,
  createCheckoutSession,
  getStripeLogs,
  getStripeStatus,
  logSandboxStripeEvent,
  verifyCheckoutSession
} from '../controllers/stripeController.js';
import {
  cancelBooking,
  cancelScreening,
  createMovie,
  createScreening,
  createStaffAccount,
  deleteMovie,
  listAdminMovies,
  listAdminScreenings,
  listAuditoriums,
  listBookings,
  listStaffAccounts,
  markCounterBookingPaid,
  markCounterRefundComplete,
  updateMovie,
  updateScreening
} from '../controllers/adminController.js';
import { requireAdmin, requireCustomer, requireStaff } from '../middleware/auth.js';

const router = Router();
function requireCustomerForCounterBooking(req, res, next) {
  if (String(req.body?.paymentStatus || '').trim() !== 'PAY_AT_COUNTER') return next();
  return requireCustomer(req, res, next);
}

router.get('/health', getHealth);
router.post('/auth/login', login);
router.post('/auth/customer', customerAuth);
router.post('/auth/staff', registerStaff);

router.get('/movies/genres', listGenres);
router.get('/movies/featured', listFeaturedMovies);
router.get('/movies', listMovies);
router.get('/movies/:id/screenings', listScreenings);
router.get('/movies/:id', getMovie);
router.get('/screenings/:id/seats', getSeats);

router.post('/bookings', requireCustomerForCounterBooking, createBooking);
router.get('/bookings/:reference', retrieveBooking);
router.post('/bookings/:reference/cancel', cancelCustomerBooking);

router.get('/stripe/status', getStripeStatus);
router.post('/stripe/configure-test-key', configureStripeTestKey);
router.post('/checkout-sessions', createCheckoutSession);
router.post('/stripe/verify-session', verifyCheckoutSession);
router.post('/stripe/cancel-session', cancelCheckoutSession);
router.post('/stripe/log-attempt', logSandboxStripeEvent);
router.get('/stripe/logs', getStripeLogs);

router.use('/admin', requireStaff);
router.get('/admin/movies', listAdminMovies);
router.post('/admin/movies', createMovie);
router.put('/admin/movies/:id', updateMovie);
router.delete('/admin/movies/:id', deleteMovie);
router.get('/admin/auditoriums', listAuditoriums);
router.get('/admin/screenings', listAdminScreenings);
router.post('/admin/screenings', createScreening);
router.put('/admin/screenings/:id', updateScreening);
router.post('/admin/screenings/:id/cancel', cancelScreening);
router.get('/admin/bookings', listBookings);
router.post('/admin/bookings/:id/cancel', cancelBooking);
router.post('/admin/bookings/:id/mark-counter-paid', markCounterBookingPaid);
router.post('/admin/bookings/:id/mark-counter-refund-complete', markCounterRefundComplete);
router.get('/admin/staff', requireAdmin, listStaffAccounts);
router.post('/admin/staff', requireAdmin, createStaffAccount);

export default router;
