import { Server } from 'socket.io';
import { contextStore } from '../utils/contextStore.js';
import { verifyAccessToken } from '../middlewares/auth.middleware.js';

let io = null;
const MAX_TABS = 20;

const roomFor = (userUuid) => `user:${userUuid}`;

export const initSocket = (server) => {
  io = new Server(server, {
    maxHttpBufferSize: 10_000, // browsers only listen, so they never need to send much
    cors: {
      origin: process.env.CORS_ORIGIN || process.env.CLIENT_URL || 'http://localhost:5173',
      methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE'],
      credentials: true,
    },
  });

  // The server decides who this is from the access token; the browser cannot choose.
  io.use(async (socket, next) => {
    try {
      const user = await contextStore.run({}, () => verifyAccessToken(socket.handshake.auth?.token));
      if ((io.sockets.adapter.rooms.get(roomFor(user.uuid))?.size ?? 0) >= MAX_TABS) throw new Error('Too many tabs');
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
