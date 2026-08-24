/**
 * Attendance photo upload.
 *
 * memoryStorage is a deliberate privacy decision: multer's disk storage
 * would write the selfie to the filesystem, where it could be recovered
 * or backed up. In memory the buffer lives only for the request, and
 * photoVerificationService zeroes it as soon as verification finishes.
 */
const multer = require('multer');
const config = require('../config');
const { AppError, CODES } = require('../utils/AppError');

const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: config.photoVerification.maxUploadBytes,
    files: 1,
    fields: 10,
  },
  fileFilter: (req, file, cb) => {
    if (!ALLOWED_MIME.has(file.mimetype)) {
      return cb(new AppError(CODES.PHOTO_REQUIRED, 'Unsupported image format.', 400));
    }
    cb(null, true);
  },
});

const singlePhoto = upload.single('photo');

/** Wraps multer so its errors become our standard API error shape. */
function handlePhotoUpload(req, res, next) {
  singlePhoto(req, res, (err) => {
    if (err) {
      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          return next(new AppError(CODES.PHOTO_TOO_LARGE, 'The attendance photo is too large.', 413));
        }
        return next(new AppError(CODES.PHOTO_REQUIRED, 'Invalid photo upload.', 400));
      }
      return next(err);
    }
    next();
  });
}

module.exports = { handlePhotoUpload };
