// api/buy-credits.js
export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Please sign in first.' });
  }

  // TODO: Wire up Firebase Admin SDK here to safely verify the token,
  // check wallet balance, deduct PACK.price, and increment `ai` credits in Firestore.
  return res.status(501).json({
    error: 'Credit purchases require Firebase Admin SDK setup in api/buy-credits.js.',
  });
}
