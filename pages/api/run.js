// A demo email cannot establish ownership of private runs.
export default function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.status(403).json({ error: 'Private runs are paused during the demo.' });
}
