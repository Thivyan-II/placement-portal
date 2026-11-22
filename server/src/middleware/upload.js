'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const env = require('../config/env');
const ApiError = require('../utils/ApiError');

const resumeDir = path.resolve(env.uploadDir, 'resumes');
fs.mkdirSync(resumeDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, resumeDir),
  // Never trust the client's filename for the stored path.
  filename: (req, file, cb) => cb(null, `${crypto.randomUUID()}.pdf`),
});

/** Resume upload: single PDF, size-capped, MIME type checked. */
const resumeUpload = multer({
  storage,
  limits: { fileSize: env.maxResumeBytes, files: 1 },
  fileFilter: (req, file, cb) => {
    if (file.mimetype !== 'application/pdf') {
      return cb(new ApiError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Resume must be a PDF (application/pdf)'));
    }
    cb(null, true);
  },
}).single('resume');

/**
 * The declared MIME type is client-controlled, so after multer writes the file
 * the magic bytes are checked too. A renamed .exe will not start with %PDF-.
 */
function verifyPdfSignature(req, res, next) {
  if (!req.file) return next(ApiError.unprocessable('A file field named "resume" is required', 'FILE_REQUIRED'));
  const fd = fs.openSync(req.file.path, 'r');
  const buf = Buffer.alloc(5);
  fs.readSync(fd, buf, 0, 5, 0);
  fs.closeSync(fd);
  if (buf.toString('latin1') !== '%PDF-') {
    fs.unlink(req.file.path, () => {});
    return next(new ApiError(415, 'UNSUPPORTED_MEDIA_TYPE', 'File content is not a valid PDF'));
  }
  next();
}

module.exports = { resumeUpload, verifyPdfSignature, resumeDir };
