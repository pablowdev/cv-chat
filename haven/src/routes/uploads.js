// Attachments: image and file uploads for messages.

const fs = require('fs');
const path = require('path');
const { verifyToken } = require('../auth');
const storage = require('../storage');
const { blockedUploadType } = require('../uploadBlocklist');

module.exports = function registerUploads(deps) {
  const { uploadDiskGuard, app, recordUploadOwnership, uploadScopeFromRequest, uploadCapMb, verifyAdminFromDb, userHasPermission, upload, fileUpload, uploadLimiter } = deps;
  // ── Image upload (authenticated + not banned) ────────────
  app.post('/api/upload', uploadLimiter, uploadDiskGuard, (req, res) => {
    const token = req.headers.authorization?.split(' ')[1];
    const user = token ? verifyToken(token) : null;
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    // Check if user is banned
    const { getDb } = require('../database');
    const ban = getDb().prepare('SELECT id FROM bans WHERE user_id = ?').get(user.id);
    if (ban) return res.status(403).json({ error: 'Banned users cannot upload' });

    // Enforce upload_files permission (admin always allowed)
    if (!verifyAdminFromDb(user) && !userHasPermission(user.id, 'upload_files')) {
      return res.status(403).json({ error: 'You don\'t have permission to upload files' });
    }

    upload.single('image')(req, res, async (err) => {
      if (err) return res.status(400).json({ error: err.message, code: err.code });
      if (!req.file) return res.status(400).json({ error: 'No file uploaded' });

      // Enforce the upload cap: the server setting, raised by any role that says so
      const capMb = uploadCapMb(user);
      if (req.file.size > capMb * 1024 * 1024) {
        fs.unlinkSync(req.file.path);
        return res.status(400).json({ error: `Image too large (max ${capMb} MB)` });
      }

      // Validate file magic bytes (don't trust MIME type alone)
      try {
        const fd = fs.openSync(req.file.path, 'r');
        const hdr = Buffer.alloc(12);
        fs.readSync(fd, hdr, 0, 12, 0);
        fs.closeSync(fd);
        let validMagic = false;
        if (req.file.mimetype === 'image/jpeg') validMagic = hdr[0] === 0xFF && hdr[1] === 0xD8 && hdr[2] === 0xFF;
        else if (req.file.mimetype === 'image/png') validMagic = hdr[0] === 0x89 && hdr[1] === 0x50 && hdr[2] === 0x4E && hdr[3] === 0x47;
        else if (req.file.mimetype === 'image/gif') validMagic = hdr.slice(0, 6).toString().startsWith('GIF8');
        else if (req.file.mimetype === 'image/webp') validMagic = hdr.slice(0, 4).toString() === 'RIFF' && hdr.slice(8, 12).toString() === 'WEBP';
        if (!validMagic) {
          fs.unlinkSync(req.file.path);
          return res.status(400).json({ error: 'File content does not match image type' });
        }
      } catch {
        try { fs.unlinkSync(req.file.path); } catch { /* rejected temp upload may already be gone */ }
        return res.status(400).json({ error: 'Failed to validate file' });
      }

      // Force safe extension based on validated mimetype (prevent HTML/SVG upload)
      const mimeToExt = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/gif': '.gif', 'image/webp': '.webp' };
      const safeExt = mimeToExt[req.file.mimetype];
      if (!safeExt) {
        fs.unlinkSync(req.file.path);
        return res.status(400).json({ error: 'Invalid file type' });
      }
      // Rename file to use safe extension if it doesn't already match
      const currentExt = path.extname(req.file.filename).toLowerCase();
      let finalName = req.file.filename;
      if (currentExt !== safeExt) {
        finalName = req.file.filename.replace(/\.[^.]+$/, '') + safeExt;
        fs.renameSync(req.file.path, path.join(path.dirname(req.file.path), finalName));
      }
      try { await storage.admitUpload(req.file, finalName); } catch { return res.status(500).json({ error: 'Failed to store the upload' }); }
      recordUploadOwnership(user.id, finalName, req.file.size, uploadScopeFromRequest(req));
      res.json({ url: `/uploads/${finalName}` });
    });
  });

  // ── General file upload (authenticated + not banned) ─────
  app.post('/api/upload-file', uploadLimiter, uploadDiskGuard, (req, res) => {
    const token = req.headers.authorization?.split(' ')[1];
    const user = token ? verifyToken(token) : null;
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    const { getDb } = require('../database');
    const ban = getDb().prepare('SELECT id FROM bans WHERE user_id = ?').get(user.id);
    if (ban) return res.status(403).json({ error: 'Banned users cannot upload' });

    // Enforce upload_files permission (admin always allowed)
    if (!verifyAdminFromDb(user) && !userHasPermission(user.id, 'upload_files')) {
      return res.status(403).json({ error: 'You don\'t have permission to upload files' });
    }

    fileUpload.single('file')(req, res, async (err) => {
      if (err) return res.status(400).json({ error: err.message, code: err.code });
      if (!req.file) return res.status(400).json({ error: 'No file uploaded' });

      // Enforce the upload cap: the server setting, raised by any role that says so
      const capMb = uploadCapMb(user);
      if (req.file.size > capMb * 1024 * 1024) {
        fs.unlinkSync(req.file.path);
        return res.status(400).json({ error: `File too large (max ${capMb} MB)` });
      }

      const isImage = /^image\//.test(req.file.mimetype);
      // multer passes the raw bytes from the multipart header as a latin1 string;
      // browsers encode filenames as UTF-8 bytes, so re-decode to recover the
      // original text (fixes garbled Chinese/emoji/non-ASCII filenames).
      const originalName = Buffer.from(req.file.originalname || 'file', 'latin1').toString('utf8');
      const fileSize = req.file.size;

      // File types the admin refuses, such as exe or bat (#5833)
      const blockedList = getDb().prepare("SELECT value FROM server_settings WHERE key = 'blocked_upload_extensions'").get()?.value;
      const blockedType = blockedUploadType(originalName, blockedList) || blockedUploadType(req.file.filename, blockedList);
      if (blockedType) {
        fs.unlinkSync(req.file.path);
        return res.status(400).json({ error: `.${blockedType} files can't be uploaded on this server` });
      }

      try { await storage.admitUpload(req.file); } catch { return res.status(500).json({ error: 'Failed to store the upload' }); }
      recordUploadOwnership(user.id, req.file.filename, fileSize, uploadScopeFromRequest(req));
      // CV Chat: un video para el foro (foroPuente.cliente.js manda foro=1): su tapa queda hecha antes de publicarlo
      if (req.body?.foro === '1') { try { await require('../foroVideo').preparar(req.file.filename); } catch { /* sin tapa se ve igual */ } }

      res.json({
        url: `/uploads/${req.file.filename}`,
        originalName,
        fileSize,
        isImage,
        mimetype: req.file.mimetype
      });
    });
  });

  // ── Held-back upload status ──────────────────────────────
  // An older file the privacy pass could not clean is held back from
  // uploads/, so its message shows a note instead of a broken picture.
  app.get('/api/upload-status', (req, res) => {
    const token = req.headers.authorization?.split(' ')[1];
    if (!token || !verifyToken(token)) return res.status(401).json({ error: 'Unauthorized' });
    const rel = String(req.query.path || '').replace(/^\/?uploads\//, '');
    res.json({ state: require('../privacyPass').heldState(rel) });
  });

};
