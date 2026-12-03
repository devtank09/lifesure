import multer from 'multer';
import { ValidationError } from '@lifesure/common';
import { ALLOWED_MIME_TYPES, MAX_UPLOAD_BYTES } from '@lifesure/storage';

/** multipart/form-data with a single `file` field, kept in memory (max 5 MB, PDF/JPEG/PNG). */
export const singleFile = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 },
  fileFilter: (_req, file, cb) =>
    ALLOWED_MIME_TYPES.includes(file.mimetype)
      ? cb(null, true)
      : cb(new ValidationError('Only PDF, JPEG or PNG files are allowed')),
}).single('file');

export function requireFile(req, _res, next) {
  if (!req.file) return next(new ValidationError('A file is required (form field "file")'));
  next();
}

/** Streams a stored file to the client. */
export function sendFile(res, { doc, stream, contentType, contentLength }) {
  res.setHeader('Content-Type', contentType || doc.mimeType);
  if (contentLength) res.setHeader('Content-Length', contentLength);
  res.setHeader('Content-Disposition', `inline; filename="${doc.fileName}"`);
  res.setHeader('Cache-Control', 'private, no-store');
  stream.on('error', () => res.destroy());
  stream.pipe(res);
}
