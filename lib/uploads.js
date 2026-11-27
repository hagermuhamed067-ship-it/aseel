// File uploads (multer): product photos & videos (UC-23), damage photos (UC-56), funding documents and voice notes (UC-22, UC-29).
// Files are saved under public/uploads/<folder>/ with a random name; only the allowed types are accepted.
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');

// UPLOADS_DIR lets the tests write their uploads to a temporary folder instead of public/uploads.
const ROOT = process.env.UPLOADS_DIR || path.join(__dirname, '..', 'public', 'uploads');
const TYPES = {
  image: ['image/jpeg', 'image/png', 'image/webp'],
  video: ['video/mp4', 'video/webm', 'video/quicktime'],
  audio: ['audio/mpeg', 'audio/mp4', 'audio/webm', 'audio/ogg', 'audio/wav', 'audio/x-wav', 'audio/x-m4a'],
  document: ['application/pdf', 'image/jpeg', 'image/png'],
};
const EXT = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'video/mp4': '.mp4', 'video/webm': '.webm', 'video/quicktime': '.mov', 'audio/mpeg': '.mp3', 'audio/mp4': '.m4a', 'audio/x-m4a': '.m4a', 'audio/webm': '.webm', 'audio/ogg': '.ogg', 'audio/wav': '.wav', 'audio/x-wav': '.wav', 'application/pdf': '.pdf' };

// fields: { fieldName: ['image', 'video'] } — which kinds each field accepts.
// counts: optional { fieldName: maxCount } — how many files each field may carry (default maxFiles).
function uploader(folder, fields, { maxSizeMb = 25, maxFiles = 10, counts = {} } = {}) {
  const storage = multer.diskStorage({
    destination: path.join(ROOT, folder),
    filename: (req, file, cb) => cb(null, crypto.randomBytes(12).toString('hex') + (EXT[file.mimetype.split(';')[0]] || '')),
  });
  return multer({
    storage,
    limits: { fileSize: maxSizeMb * 1024 * 1024, files: maxFiles },
    fileFilter: (req, file, cb) => {
      const kinds = fields[file.fieldname] || [];
      const ok = kinds.some((k) => TYPES[k].includes(file.mimetype.split(';')[0]));
      if (!ok) {
        req.uploadErrors = (req.uploadErrors || []).concat('“' + file.originalname + '” is not an accepted file type.');
        return cb(null, false);
      }
      return cb(null, true);
    },
  }).fields(Object.keys(fields).map((name) => ({ name, maxCount: counts[name] || maxFiles })));
}

// Wraps multer so a too-large file shows a friendly message instead of a crash.
function handleUpload(mw) {
  return (req, res, next) => mw(req, res, (err) => {
    if (err) {
      const msg = err.code === 'LIMIT_FILE_SIZE' ? 'A file is too large.'
        : err.code === 'LIMIT_UNEXPECTED_FILE' || err.code === 'LIMIT_FILE_COUNT' ? 'Too many files were chosen.' : 'The upload failed: ' + err.message;
      req.uploadErrors = (req.uploadErrors || []).concat(msg);
    }
    next();
  });
}

const publicUrl = (folder, file) => '/uploads/' + folder + '/' + file.filename;
const kindOf = (file) => (TYPES.video.includes(file.mimetype) ? 'video' : TYPES.audio.includes(file.mimetype) ? 'audio' : 'image');

module.exports = { uploader, handleUpload, publicUrl, kindOf };
