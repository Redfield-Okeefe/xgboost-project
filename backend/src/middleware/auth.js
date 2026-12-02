import jwt from 'jsonwebtoken';
export function auth(req, res, next) {
  const token = (req.headers.authorization || '').match(/^Bearer (.+)$/i)?.[1];
  if (!token) return res.status(401).json({ message: 'Silakan login terlebih dahulu.' });
  try {
    const data = jwt.verify(token, process.env.JWT_SECRET);
    req.userId = data.sub;
    return next();
  } catch {
    return res.status(401).json({ message: 'Sesi berakhir, silakan login kembali.' });
  }
}
export function signToken(user) {
  return jwt.sign({ sub: String(user._id) }, process.env.JWT_SECRET, { expiresIn: '8h' });
}
