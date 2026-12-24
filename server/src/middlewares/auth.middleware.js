import jwt from 'jsonwebtoken';
import { ApiError } from '../utils/apiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import prisma from '../config/db.js';
import { resumeDemo } from '../services/demo.service.js';
import { demoGuard } from './demo.middleware.js';
import { setContextUser } from './context.middleware.js';
import { writeLimit } from './limits.middleware.js';

/**
 * Resolve an access token to an active user. Shared by HTTP requests and the Socket.IO handshake.
 */
export const verifyAccessToken = async (token) => {
  if (!token) {
    throw new ApiError(401, 'Authentication token missing or invalid');
  }

  let decoded;
  try {
    decoded = jwt.verify(token, process.env.JWT_ACCESS_SECRET, { algorithms: ['HS256'] });
  } catch (error) {
    throw new ApiError(401, error.name === 'TokenExpiredError' ? 'Access token has expired' : 'Invalid access token');
  }

  if (decoded.demo) return resumeDemo(decoded);

  const user = await prisma.user.findUnique({
    where: { id: decoded.id },
    select: { id: true, uuid: true, name: true, email: true, role: true, status: true, departmentId: true, sessionVersion: true },
  });

  if (!user) {
    throw new ApiError(401, 'User associated with this token does not exist');
  }
  if (user.status !== 'ACTIVE') {
    throw new ApiError(403, 'Your account is deactivated. Please contact administration.');
  }
  const { sessionVersion, ...profile } = user;
  if ((decoded.v ?? 0) !== sessionVersion) {
    throw new ApiError(401, 'This session has ended. Log in again.');
  }
  return profile;
};

/**
 * Authentication middleware to verify JWT access tokens.
 */
export const authenticateToken = asyncHandler(async (req, res, next) => {
  const token = req.headers?.authorization?.split(' ')[1];
  req.user = await verifyAccessToken(token);
  setContextUser(req.user);
  if (req.user.demo) await demoGuard(req);
  return writeLimit(req, res, next);
});

/**
 * Authorization middleware to check if user has the required roles.
 * @param {...string} roles - The permitted user roles.
 */
export const authorizeRoles = (...roles) => {
  return (req, res, next) => {
    if (!req.user) {
      throw new ApiError(401, 'Unauthorized access');
    }

    if (!roles.includes(req.user.role)) {
      throw new ApiError(403, `Access denied. Requires role: ${roles.join(' or ')}`);
    }

    next();
  };
};
