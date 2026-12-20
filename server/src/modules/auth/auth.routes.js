const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { pool } = require('../../config/db');
const { authenticate } = require('../../middleware/auth');

const router = express.Router();

router.post('/login', async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) return res.status(400).json({ message: 'Email and password are required' });
  if (!process.env.JWT_SECRET) return res.status(503).json({ message: 'Authentication is not configured' });
  try {
    const [rows] = await pool.query(
      `SELECT u.user_id, u.name, u.email, u.password_hash, u.status, r.name AS role
       FROM users u JOIN roles r ON r.role_id=u.role_id WHERE u.email=? LIMIT 1`,
      [email]
    );
    if (!rows.length) return res.status(401).json({ message: 'Invalid credentials' });
    const user = rows[0];
    if (user.status !== 'active') return res.status(403).json({ message: 'Account is inactive' });
    if (!/^\$2[aby]\$\d{2}\$/.test(user.password_hash)) {
      return res.status(503).json({ message: 'This account has a placeholder password. Create a bcrypt hash and update the existing user record only after approval.' });
    }
    if (!(await bcrypt.compare(password, user.password_hash))) {
      return res.status(401).json({ message: 'Invalid credentials' });
    }
    const token = jwt.sign(
      { userId: user.user_id, role: user.role, name: user.name, email: user.email },
      process.env.JWT_SECRET,
      { expiresIn: '8h' }
    );
    res.json({ token, user: { id: user.user_id, name: user.name, email: user.email, role: user.role } });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ message: 'Unable to authenticate' });
  }
});

router.get('/me', authenticate, (req, res) => res.json({ user: req.user }));
router.put('/change-password', authenticate, async (req, res) => {
  const { currentPassword, newPassword, confirmPassword } = req.body || {};
  if (typeof currentPassword !== 'string' || !currentPassword) {
    return res.status(400).json({ message: 'Current password is required', code: 'CURRENT_PASSWORD_REQUIRED' });
  }
  if (typeof newPassword !== 'string' || newPassword.length < 8 || Buffer.byteLength(newPassword, 'utf8') > 72) {
    return res.status(400).json({ message: 'New password must be at least 8 characters and at most 72 UTF-8 bytes', code: 'INVALID_PASSWORD' });
  }
  if (newPassword !== confirmPassword) {
    return res.status(400).json({ message: 'New password and confirmation must match', code: 'PASSWORD_MISMATCH' });
  }
  if (newPassword === currentPassword) {
    return res.status(400).json({ message: 'New password must differ from the current password', code: 'PASSWORD_UNCHANGED' });
  }
  try {
    const [rows] = await pool.execute(
      'SELECT user_id, password_hash, status FROM users WHERE user_id = ? LIMIT 1',
      [req.user.userId]
    );
    if (!rows.length) return res.status(404).json({ message: 'User account not found', code: 'USER_NOT_FOUND' });
    if (rows[0].status !== 'active') return res.status(403).json({ message: 'Account is inactive', code: 'INACTIVE_ACCOUNT' });
    if (!/^\$2[aby]\$\d{2}\$/.test(rows[0].password_hash)) {
      return res.status(503).json({ message: 'This account does not have a usable bcrypt password', code: 'PASSWORD_FORMAT_NOT_SUPPORTED' });
    }
    if (!(await bcrypt.compare(currentPassword, rows[0].password_hash))) {
      return res.status(401).json({ message: 'Current password is incorrect', code: 'CURRENT_PASSWORD_INCORRECT' });
    }
    const hash = await bcrypt.hash(newPassword, 12);
    await pool.execute('UPDATE users SET password_hash = ? WHERE user_id = ?', [hash, req.user.userId]);
    res.json({ message: 'Password changed successfully' });
  } catch (error) {
    console.error('Change password error:', error);
    res.status(500).json({ message: 'Unable to change password', code: 'PASSWORD_CHANGE_FAILED' });
  }
});
module.exports = router;
