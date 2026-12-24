import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import cookieParser from 'cookie-parser';
import authRoutes from './routes/auth.routes.js';
import departmentRoutes from './routes/department.routes.js';
import categoryRoutes from './routes/category.routes.js';
import employeeRoutes from './routes/employee.routes.js';
import assetRoutes from './routes/asset.routes.js';
import allocationRoutes from './routes/allocation.routes.js';
import homeRoutes from './routes/home.routes.js';
import lookupRoutes from './routes/lookup.routes.js';
import resourceRoutes from './routes/resource.routes.js';
import bookingRoutes from './routes/booking.routes.js';
import maintenanceRoutes from './routes/maintenance.routes.js';
import auditRoutes from './routes/audit.routes.js';
import activityRoutes from './routes/activity.routes.js';
import notificationRoutes from './routes/notification.routes.js';
import reportRoutes from './routes/report.routes.js';
import assistantRoutes from './routes/assistant.routes.js';
import { kitRoutes, offboardingRoutes, onboardingRoutes, scheduleRoutes } from './routes/operations.routes.js';
import { sendUpload } from './services/upload.service.js';
import { asyncHandler } from './utils/asyncHandler.js';
import { requestContextMiddleware } from './middlewares/context.middleware.js';
import { errorHandler } from './middlewares/error.middleware.js';
import { z } from 'zod';
import { ApiResponse } from './utils/apiResponse.js';

const app = express();

// A missing field reads "Required" instead of naming its type
z.config({ customError: (issue) => (issue.code === 'invalid_type' && issue.input === undefined ? 'Required' : undefined) });

// How many proxies stand in front, so that rate limits count each visitor and not the proxy
if (process.env.TRUST_PROXY) app.set('trust proxy', Number(process.env.TRUST_PROXY));

// Security Middlewares
app.use(helmet());

app.use(
  cors({
    origin: process.env.CORS_ORIGIN || 'http://localhost:5173',
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    exposedHeaders: ['Content-Disposition'], // the name of a downloaded report
  })
);

// Request logger (dev mode)
if (!['production', 'test'].includes(process.env.NODE_ENV)) {
  app.use((req, _res, next) => {
    if (req.path.startsWith('/api')) {
      console.log(`[${new Date().toISOString()}] ${req.method} ${req.path}`, 
        Object.keys(req.body || {}).length ? `body keys: ${Object.keys(req.body).join(', ')}` : ''
      );
    }
    next();
  });
}

// Rate limits, per IP address
const limitAttempts = (options) => rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many authentication attempts. Please try again after 15 minutes.',
  },
  ...options,
});

// Parsers
app.use(express.json({ limit: '16kb' }));
app.use(express.urlencoded({ extended: true, limit: '16kb' }));
app.use(cookieParser());
app.use(requestContextMiddleware);
// Photos are embedded by the client, which may be served from another origin.
app.use('/uploads', helmet.crossOriginResourcePolicy({ policy: 'cross-origin' }));
app.get('/uploads/assets/:name', asyncHandler(sendUpload));
app.use('/uploads', express.static('uploads'));

// Answers depend on who asks, so nothing between the server and the browser may keep a copy
app.use('/api', (_req, res, next) => { res.set('Cache-Control', 'private, no-store'); next(); });

// Limit password guessing only. Every page load calls /me and /refresh, so counting those
// would lock out ordinary users, especially several behind one office address.
app.use('/api/auth/login', limitAttempts({ skipSuccessfulRequests: true }));
app.use('/api/auth/signup', limitAttempts());
app.use('/api/auth/forgot-password', limitAttempts({ max: 20 }));
app.use('/api/auth/reset-password', limitAttempts({ max: 20 }));

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/departments', departmentRoutes);
app.use('/api/categories', categoryRoutes);
app.use('/api/employees', employeeRoutes);
app.use('/api/assets', assetRoutes);
app.use('/api/allocations', allocationRoutes);
app.use('/api/home', homeRoutes);
app.use('/api/lookups', lookupRoutes);
app.use('/api/resources', resourceRoutes);
app.use('/api/bookings', bookingRoutes);
app.use('/api/maintenance', maintenanceRoutes);
app.use('/api/audit-cycles', auditRoutes);
app.use('/api/activity', activityRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/assistant', assistantRoutes);
app.use('/api/schedules', scheduleRoutes);
app.use('/api/kits', kitRoutes);
app.use('/api/onboarding', onboardingRoutes);
app.use('/api/offboarding', offboardingRoutes);

// Health Check Route
app.get('/health', (req, res) => {
  res.status(200).json(new ApiResponse(200, { uptime: process.uptime() }, 'Server is healthy and running'));
});

// Catch-all 404 Route
app.use('*', (req, res) => {
  res.status(404).json({
    success: false,
    message: `Resource not found: ${req.originalUrl}`,
  });
});

// Centralized Error Handler
app.use(errorHandler);

export default app;
