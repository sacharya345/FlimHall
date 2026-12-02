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
  updateMovie,
  updateScreening
} from '../controllers/adminController.js';
import { requireAdmin, requireStaff } from '../middleware/auth.js';

const router = Router();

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

router.post('/bookings', createBooking);
router.get('/bookings/:reference', retrieveBooking);
router.post('/bookings/:reference/cancel', cancelCustomerBooking);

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
router.get('/admin/staff', requireAdmin, listStaffAccounts);
router.post('/admin/staff', requireAdmin, createStaffAccount);

export default router;
