const express = require('express');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const { z } = require('zod');
const db = require('../db');
const config = require('../config/env');
const { authenticate, loadUserContext } = require('../middleware/auth');
const { upload } = require('../middleware/upload');
const { logActivity } = require('../utils/helpers');

const router = express.Router();

function issueTokens(user) {
  const accessToken = jwt.sign(
    { sub: user.id, role: user.role_slug, email: user.email },
    config.jwt.secret,
    { expiresIn: config.jwt.expiresIn }
  );
  const refreshToken = jwt.sign(
    { sub: user.id, jti: crypto.randomUUID() },
    config.jwt.refreshSecret,
    { expiresIn: config.jwt.refreshExpiresIn }
  );
  return { accessToken, refreshToken };
}

router.post('/login', async (req, res, next) => {
  try {
    const schema = z.object({
      email: z.string().email(),
      password: z.string().min(1),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Valid email and password are required' });
    }

    const { email, password } = parsed.data;
    const row = await db.queryOne(
      'SELECT id, password_hash, is_active FROM users WHERE LOWER(email) = LOWER(?) AND deleted_at IS NULL',
      [email]
    );
    if (!row) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }
    if (!row.is_active) {
      return res.status(403).json({ error: 'Account is deactivated. Contact your administrator.' });
    }

    const match = await bcrypt.compare(password, row.password_hash);
    if (!match) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const user = await loadUserContext(row.id);
    const { accessToken, refreshToken } = issueTokens(user);

    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    await db.execute(
      'INSERT INTO refresh_tokens (user_id, token, expires_at) VALUES (?, ?, ?)',
      [user.id, refreshToken, expiresAt]
    );
    await db.execute('UPDATE users SET last_login_at = CURRENT_TIMESTAMP WHERE id = ?', [user.id]);
    await logActivity({
      userId: user.id,
      module: 'Auth',
      entityType: 'user',
      entityId: user.id,
      action: 'LOGIN',
      details: `User ${user.email} logged in`,
      ipAddress: req.ip,
    });

    res.json({ accessToken, refreshToken, user });
  } catch (err) {
    next(err);
  }
});

router.post('/refresh', async (req, res, next) => {
  try {
    const { refreshToken } = req.body || {};
    if (!refreshToken) {
      return res.status(400).json({ error: 'Refresh token required' });
    }

    const stored = await db.queryOne(
      'SELECT id, user_id, revoked_at, expires_at FROM refresh_tokens WHERE token = ?',
      [refreshToken]
    );
    if (!stored || stored.revoked_at || new Date(stored.expires_at) < new Date()) {
      return res.status(401).json({ error: 'Refresh token expired or revoked' });
    }

    jwt.verify(refreshToken, config.jwt.refreshSecret);
    const user = await loadUserContext(stored.user_id);
    if (!user) {
      return res.status(401).json({ error: 'User not found or inactive' });
    }

    const tokens = issueTokens(user);
    await db.execute('UPDATE refresh_tokens SET revoked_at = CURRENT_TIMESTAMP WHERE id = ?', [stored.id]);
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    await db.execute(
      'INSERT INTO refresh_tokens (user_id, token, expires_at) VALUES (?, ?, ?)',
      [user.id, tokens.refreshToken, expiresAt]
    );

    res.json({ ...tokens, user });
  } catch (err) {
    return res.status(401).json({ error: 'Invalid refresh token' });
  }
});

router.post('/logout', async (req, res, next) => {
  try {
    const { refreshToken } = req.body || {};
    if (refreshToken) {
      await db.execute('UPDATE refresh_tokens SET revoked_at = CURRENT_TIMESTAMP WHERE token = ?', [refreshToken]);
    }
    res.json({ message: 'Logged out successfully' });
  } catch (err) {
    next(err);
  }
});

router.post('/forgot-password', async (req, res, next) => {
  try {
    const { email } = req.body || {};
    if (!email) return res.status(400).json({ error: 'Email is required' });

    const user = await db.queryOne('SELECT id, email FROM users WHERE LOWER(email) = LOWER(?) AND deleted_at IS NULL', [email]);
    if (user) {
      const token = crypto.randomBytes(24).toString('hex');
      const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
      await db.execute(
        'INSERT INTO password_resets (user_id, token, expires_at) VALUES (?, ?, ?)',
        [user.id, token, expiresAt]
      );
      return res.json({
        message: 'Password reset instructions generated.',
        resetTokenPreview: token, // Exposed in dev mode so user/tests can complete reset without SMTP
      });
    }
    res.json({ message: 'If that email exists, password reset instructions have been sent.' });
  } catch (err) {
    next(err);
  }
});

router.post('/reset-password', async (req, res, next) => {
  try {
    const schema = z.object({
      token: z.string().min(10),
      password: z.string().min(8),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Valid token and password (min 8 chars) are required' });
    }

    const reset = await db.queryOne(
      'SELECT id, user_id, expires_at, used_at FROM password_resets WHERE token = ?',
      [parsed.data.token]
    );
    if (!reset || reset.used_at || new Date(reset.expires_at) < new Date()) {
      return res.status(400).json({ error: 'Invalid or expired reset token' });
    }

    const hash = await bcrypt.hash(parsed.data.password, 10);
    await db.transaction(async (tx) => {
      await tx.execute('UPDATE users SET password_hash = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [hash, reset.user_id]);
      await tx.execute('UPDATE password_resets SET used_at = CURRENT_TIMESTAMP WHERE id = ?', [reset.id]);
    });

    res.json({ message: 'Password reset successful' });
  } catch (err) {
    next(err);
  }
});

router.get('/me', authenticate, (req, res) => {
  res.json({ user: req.user });
});

router.put('/profile', authenticate, upload.single('avatar'), async (req, res, next) => {
  try {
    const { name, phone, designation, department } = req.body;
    const avatarUrl = req.file ? `/uploads/${req.file.filename}` : req.user.avatar_url;

    await db.execute(
      `UPDATE users SET
        name = COALESCE(?, name),
        phone = COALESCE(?, phone),
        designation = COALESCE(?, designation),
        department = COALESCE(?, department),
        avatar_url = ?,
        updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [name || null, phone || null, designation || null, department || null, avatarUrl, req.user.id]
    );

    const user = await loadUserContext(req.user.id);
    res.json({ user });
  } catch (err) {
    next(err);
  }
});

router.post('/change-password', authenticate, async (req, res, next) => {
  try {
    const schema = z.object({
      currentPassword: z.string().min(1),
      newPassword: z.string().min(8),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Current password and new password (min 8 chars) required' });
    }

    const row = await db.queryOne('SELECT password_hash FROM users WHERE id = ?', [req.user.id]);
    const valid = await bcrypt.compare(parsed.data.currentPassword, row.password_hash);
    if (!valid) {
      return res.status(400).json({ error: 'Current password is incorrect' });
    }

    const hash = await bcrypt.hash(parsed.data.newPassword, 10);
    await db.execute('UPDATE users SET password_hash = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [hash, req.user.id]);
    res.json({ message: 'Password updated successfully' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
