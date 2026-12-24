import { createHash, randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import prisma from '../config/db.js';
import { disconnectUser } from '../config/socket.js';
import { ApiError } from '../utils/apiError.js';
import { ROLES, USER_STATUS } from '../constants/roles.js';

const RESET_MINUTES = 30;
const hashToken = (token) => createHash('sha256').update(token).digest('hex');
const publicUser = ({ password, sessionVersion, ...user }) => user;

/** There is no email service yet. In development the link goes to the server console. */
const deliverResetLink = (user, token) => {
  if (process.env.NODE_ENV === 'production') {
    console.warn('[Auth] A password reset was requested, but email is not set up, so no link was sent.');
    return;
  }
  // After the #, the token is never sent to a server or written to its logs
  const link = `${process.env.CORS_ORIGIN || 'http://localhost:5173'}/reset-password#token=${token}`;
  console.log(`[Auth] Password reset link for ${user.email} (valid for ${RESET_MINUTES} minutes):\n${link}`);
};

class AuthService {
  /**
   * Register a new user in the database.
   * Forces role to EMPLOYEE.
   * @param {Object} userData 
   */
  async registerUser({ name, email, password }) {
    // Check if user already exists
    const existingUser = await prisma.user.findUnique({
      where: { email },
    });

    if (existingUser) {
      throw new ApiError(409, 'User with this email already exists');
    }

    // Hash the password
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    // Create the user (role defaults to EMPLOYEE in schema, but we enforce it here explicitly too)
    const user = await prisma.user.create({
      data: {
        name,
        email,
        password: hashedPassword,
        role: ROLES.EMPLOYEE,
        status: USER_STATUS.ACTIVE,
      },
    });

    // Remove password from returned object
    const userWithoutPassword = publicUser(user);
    return userWithoutPassword;
  }

  /**
   * Login user and generate access/refresh tokens.
   * @param {Object} credentials
   */
  async loginUser({ email, password }) {
    const user = await prisma.user.findUnique({
      where: { email },
    });

    if (!user) {
      throw new ApiError(401, 'Invalid email or password');
    }

    if (user.status !== USER_STATUS.ACTIVE) {
      throw new ApiError(403, 'Your account is deactivated. Please contact administration.');
    }

    // Verify password
    const isPasswordValid = await bcrypt.compare(password, user.password);
    if (!isPasswordValid) {
      throw new ApiError(401, 'Invalid email or password');
    }

    // Generate tokens
    const accessToken = this.generateAccessToken(user);
    const refreshToken = this.generateRefreshToken(user);

    const userWithoutPassword = publicUser(user);

    return {
      user: userWithoutPassword,
      accessToken,
      refreshToken,
    };
  }

  /**
   * Rotate access and refresh tokens using a valid refresh token.
   * @param {string} token 
   */
  async refreshUserTokens(token) {
    try {
      const decoded = jwt.verify(token, process.env.JWT_REFRESH_SECRET);
      
      const user = await prisma.user.findUnique({
        where: { id: decoded.id },
      });

      if (!user) {
        throw new ApiError(401, 'Invalid refresh token: user not found');
      }

      if (user.status !== USER_STATUS.ACTIVE) {
        throw new ApiError(403, 'Your account is deactivated.');
      }

      if ((decoded.v ?? 0) !== user.sessionVersion) {
        throw new ApiError(401, 'This session has ended');
      }

      // Generate new tokens
      const accessToken = this.generateAccessToken(user);
      const refreshToken = this.generateRefreshToken(user);

      const userWithoutPassword = publicUser(user);

      return {
        user: userWithoutPassword,
        accessToken,
        refreshToken,
      };
    } catch (error) {
      throw new ApiError(401, 'Invalid or expired refresh token');
    }
  }

  /**
   * Create a reset link if the account exists. Callers must answer the same way whatever happens here.
   */
  async requestPasswordReset(email) {
    const user = await prisma.user.findUnique({ where: { email } });
    if (user?.status !== USER_STATUS.ACTIVE) return;

    const token = randomBytes(32).toString('base64url');
    await prisma.passwordResetToken.create({
      data: { userId: user.id, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + RESET_MINUTES * 60_000) },
    });
    deliverResetLink(user, token);
  }

  /**
   * Set a new password with a reset token. Uses up every link the user has and ends all their sessions.
   */
  async resetPassword({ token, password }) {
    const hashedPassword = await bcrypt.hash(password, 10);
    const now = new Date();
    const user = await prisma.$transaction(async (tx) => {
      const tokenHash = hashToken(token);
      // One conditional write, so two requests with the same link cannot both succeed
      const { count } = await tx.passwordResetToken.updateMany({
        where: { tokenHash, usedAt: null, expiresAt: { gt: now }, user: { status: USER_STATUS.ACTIVE } },
        data: { usedAt: now },
      });
      if (count === 0) throw new ApiError(400, 'This link has expired or was already used. Ask for a new one.');

      const { userId } = await tx.passwordResetToken.findUnique({ where: { tokenHash } });
      await tx.passwordResetToken.updateMany({ where: { userId, usedAt: null }, data: { usedAt: now } });
      return tx.user.update({ where: { id: userId }, data: { password: hashedPassword, sessionVersion: { increment: 1 } } });
    });
    disconnectUser(user.uuid);
  }

  /**
   * Helper to generate access tokens.
   */
  generateAccessToken(user) {
    return jwt.sign(
      { id: user.id, uuid: user.uuid, role: user.role, v: user.sessionVersion },
      process.env.JWT_ACCESS_SECRET,
      { expiresIn: process.env.JWT_ACCESS_EXPIRY }
    );
  }

  /**
   * Helper to generate refresh tokens.
   */
  generateRefreshToken(user) {
    return jwt.sign(
      { id: user.id, v: user.sessionVersion },
      process.env.JWT_REFRESH_SECRET,
      { expiresIn: process.env.JWT_REFRESH_EXPIRY }
    );
  }
}

export default new AuthService();
