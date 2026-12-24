import { randomUUID } from 'node:crypto';
import path from 'node:path';
import multer from 'multer';
import prisma from '../config/db.js';
import { ApiError } from '../utils/apiError.js';

/** Photos and documents live in the database, so they survive on hosts that wipe the disk. */

const TYPES = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.pdf': 'application/pdf' };
const extension = (file) => path.extname(file.originalname).toLowerCase();

const acceptFile = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 10, fieldSize: 10_000 },
  fileFilter: (_req, file, cb) => (TYPES[extension(file)] && Object.values(TYPES).includes(file.mimetype)
    ? cb(null, true)
    : cb(new ApiError(400, 'Upload failed: Only JPEG, JPG, PNG, WEBP and PDF files up to 5MB are allowed!'))),
}).single('file');

export default acceptFile;

/** Saves the file, then runs `use` with its address. The file is removed again if `use` fails. */
export const withUpload = async (file, use) => {
  if (!file) return use(null);
  // The address works without signing in, like any image link, so it must not be guessable
  const name = `${randomUUID()}${extension(file)}`;
  await prisma.uploadedFile.create({ data: { name, mimeType: TYPES[extension(file)], data: file.buffer } });
  try {
    return await use(`/uploads/assets/${name}`);
  } catch (error) {
    await prisma.uploadedFile.delete({ where: { name } });
    throw error;
  }
};

/** Files saved on disk by older versions are served by the next handler. */
export const sendUpload = async (req, res, next) => {
  const file = await prisma.uploadedFile.findUnique({ where: { name: req.params.name } });
  if (!file) return next();
  return res.set({ 'Content-Type': file.mimeType, 'Cache-Control': 'private, max-age=31536000, immutable' }).send(Buffer.from(file.data));
};
