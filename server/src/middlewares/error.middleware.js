import { ZodError } from 'zod';
import { ApiError } from '../utils/apiError.js';

// "MaintenanceRequest" -> "Maintenance request", "serialNumber" -> "serial number"
const words = (name) => name.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
const capitalise = (text) => text.charAt(0).toUpperCase() + text.slice(1);

const fromUniqueViolation = (err) => {
  const target = [].concat(err.meta?.target ?? []);
  const model = err.meta?.modelName;
  if (model === 'Allocation') {
    return new ApiError(409, 'This asset is already allocated to someone.');
  }
  const field = target.length ? words(target[0]) : 'value';
  return new ApiError(409, `${capitalise(words(model || 'record'))} with this ${field} already exists`);
};

/**
 * Centralized Error handling middleware.
 */
const errorHandler = (err, _req, res, _next) => {
  let error = err;

  // If the error is not an instance of ApiError, normalize it
  if (!(error instanceof ApiError)) {
    const statusCode = error.statusCode || (['ValidationError', 'MulterError'].includes(error.name) ? 400 : 500);
    // An unexpected error can name tables, queries or files, so it goes to the log and not to the user
    const message = statusCode < 500 && error.message ? error.message : 'Something went wrong on the server';
    
    // Check for Prisma unique constraints / DB errors
    if (err instanceof ZodError) {
      error = new ApiError(400, 'Validation Error', err.issues);
    } else if (err.code === 'P2002') {
      error = fromUniqueViolation(err);
    } else if (err.name === 'PrismaClientValidationError') {
      error = new ApiError(400, 'One of the values is not valid'); // an unknown status or a date that is not a date
    } else if (err.message?.includes('bookings_no_overlap')) {
      error = new ApiError(409, 'This resource is already booked.');
    } else {
      error = new ApiError(statusCode, message, err.errors || [], err.stack);
    }
  }

  if (error.statusCode >= 500) console.error('[Error]', err);

  const response = {
    success: false,
    message: error.message,
    errors: error.errors,
    ...(process.env.NODE_ENV === 'development' ? { stack: error.stack } : {}),
  };

  return res.status(error.statusCode).json(response);
};

export { errorHandler };
