// api/analyze.js
export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const geminiKey = process.env.GEMINI_API_KEY;
  const betloyKey = process.env.BETLOY_API_KEY;

  if (!geminiKey || !betloyKey) {
    return res.status(500).json({
      error: 'Missing GEMINI_API_KEY or BETLOY_API_KEY in Vercel environment variables.',
    });
  }

  // Ensure the request came from a signed-in Firebase user
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Please sign in to use Zen AI.' });
  }

  const { code, book, image } = req.body || {};
  if (!code && !image) {
    return res.status(400).json({ error: 'Provide a booking code or a screenshot.' });
  }

  try {
    let slipText = '';

    // 1. If a booking code was pasted, fetch the slip from Betloy
    if (code) {
      const betloyRes = await fetch('https://api.betloy.com/v1/convert', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${betloyKey}`,
          'x-api-key': betloyKey,
        },
        body: JSON.stringify({ code: code.trim().toUpperCase(), bookmaker: book || 'SportyBet' }),
      });

      const betloyData = await betloyRes.json().catch(() => ({}));
      if (!betloyRes.ok) {
        return res.status(400).json({
          error: betloyData.error || betloyData.message || `Could not read booking code from ${book || 'bookmaker'}.`,
        });
      }
      slipText = JSON.stringify(betloyData);
    }

    // 2. Build the Gemini prompt asking for the exact JSON shape ZenAI.jsx renders
    const systemPrompt = `You are Zen AI, a football betting slip analyst.
Analyze the provided betting slip or screenshot and return ONLY valid JSON matching this exact structure (no markdown fences, no extra text):
{
  "overallRisk": "low" | "medium" | "high",
  "summary": "Brief 1-2 sentence overview of the slip risk.",
  "legs": [
    {
      "match": "Team A vs Team B",
      "market": "Market name",
      "selection": "Selection",
      "odds": "1.50",
      "risk": "low" | "medium" | "high",
      "form": "Short recent form note",
      "value": "Short value assessment",
      "reason": "Why this pick is risky or solid"
    }
  ],
  "sources": [],
  "searchHtml": ""
}`;

    const parts = [{ text: systemPrompt }];
    if (slipText) {
      parts.push({ text: `Booking code (${book || 'SportyBet'}) data:\n${slipText}` });
    }
    if (image) {
      // Supports data URLs (data:image/jpeg;base64,...) or raw base64
      const match = String(image).match(/^data:(image\/\w+);base64,(.+)$/);
      const mimeType = match ? match[1] : 'image/jpeg';
      const data = match ? match[2] : image;
      parts.push({ inlineData: { mimeType, data } });
    }

    // 3. Call Gemini from the server using your hidden GEMINI_API_KEY
    const geminiRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${geminiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts }],
          generationConfig: { responseMimeType: 'application/json' },
        }),
      }
    );

    const geminiJson = await geminiRes.json();
    if (!geminiRes.ok) {
      return res.status(502).json({
        error: geminiJson.error?.message || 'Gemini failed to analyse the slip.',
      });
    }

    const rawText = geminiJson.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
    const parsed = JSON.parse(rawText);

    return res.status(200).json({
      overallRisk: parsed.overallRisk || 'medium',
      summary: parsed.summary || 'Analysis completed.',
      legs: Array.isArray(parsed.legs) ? parsed.legs : [],
      sources: Array.isArray(parsed.sources) ? parsed.sources : [],
      searchHtml: parsed.searchHtml || '',
    });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Server error while analysing slip.' });
  }
}
