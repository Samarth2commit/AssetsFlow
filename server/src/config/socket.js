import { Server } from 'socket.io';
import { verifyAccessToken } from '../middlewares/auth.middleware.js';

let io = null;

const roomFor = (userUuid) => `user:${userUuid}`;

export const initSocket = (server) => {
  io = new Server(server, {
    cors: {
      origin: process.env.CORS_ORIGIN || process.env.CLIENT_URL || 'http://localhost:5173',
      methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE'],
      credentials: true,
    },
  });

  // The server decides who this is from the access token; the browser cannot choose.
  io.use(async (socket, next) => {
    try {
      const user = await verifyAccessToken(socket.handshake.auth?.token);
      socket.join(roomFor(user.uuid)); // one room per user, so every open tab is reached
      next();
    } catch {
      next(new Error('Unauthorized'));
    }
  });

  return io;
};

/** Close every live connection the user has. */
export const disconnectUser = (userId) => io?.in(roomFor(userId)).disconnectSockets(true);

/**
 * Push a notification to every tab the user has open. It is already saved, so being offline loses nothing.
 */
export const sendRealtimeNotification = (userId, notification) => {
  io?.to(roomFor(userId)).emit('notification', notification);
};
