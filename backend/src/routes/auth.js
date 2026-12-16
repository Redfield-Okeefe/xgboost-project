import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { User } from '../models/index.js';
import { auth, signToken } from '../middleware/auth.js';
import { wrap } from '../services/utils.js';
const router = Router();
const expose = u => ({ id: u._id, name: u.name, email: u.email });
router.post('/register', wrap(async (req, res) => {
  const { name, email, password } = req.body || {};
  if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 80 ||
      typeof email !== 'string' || email.trim().length>254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) || typeof password !== 'string' || password.length < 8 || Buffer.byteLength(password,'utf8')>72) {
    return res.status(400).json({ message: 'Nama, email valid, dan password minimal 8 karakter (maksimal 72 byte) wajib diisi.' });
  }
  const cleanEmail = String(email).trim().toLowerCase();
  if (await User.exists({ email: cleanEmail })) return res.status(409).json({ message: 'Email sudah terdaftar.' });
  const user = await User.create({ name: name.trim(), email: cleanEmail, passwordHash: await bcrypt.hash(password, 12) });
  res.status(201).json({ token: signToken(user), user: expose(user) });
}));
router.post('/login', wrap(async (req, res) => {
  const { email, password } = req.body || {};
  if (typeof email !== 'string' || !email.trim() || typeof password !== 'string' || !password) return res.status(400).json({ message: 'Email dan password wajib diisi.' });
  const user = await User.findOne({ email: email.trim().toLowerCase() });
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) return res.status(401).json({ message: 'Email atau password salah.' });
  res.json({ token: signToken(user), user: expose(user) });
}));
router.get('/me', auth, wrap(async (req, res) => {
  const user = await User.findById(req.userId);
  if (!user) return res.status(401).json({ message: 'Pengguna tidak ditemukan.' });
  res.json({ user: expose(user) });
}));
export default router;
