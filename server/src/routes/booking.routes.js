import { Router } from 'express';
import { getAvailability, getBookings, getBookingById, createBooking, rescheduleBooking, cancelBooking, deleteBooking } from '../controllers/booking.controller.js';
import { authenticateToken } from '../middlewares/auth.middleware.js';

const router = Router();

router.use(authenticateToken);

router.get('/', getBookings);
router.get('/availability', getAvailability);
router.get('/:id', getBookingById);
router.post('/', createBooking);
router.patch('/:id', rescheduleBooking);
router.patch('/:id/cancel', cancelBooking);
router.delete('/:id', deleteBooking);

export default router;
