// api/analyze.js
function errText(val, fallback = 'Unknown error') {
  if (!val) return fallback;
  if (typeof val === 'string') return val;
  if (typeof val === 'object') {
    return (
      errText(val.message, '') ||
      errText(val.error, '') ||
      errText(val.code, '') ||
      JSON.stringify(val)
    );
  }
  return String(val);
}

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

  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Please sign in to use Zen AI.' });
  }

  const { code, book, image } = req.body || {};
  if (!code && !image) {
    return res.status(400).json({ error: 'Provide a booking code or a screenshot.' });
  }

  const bookieIds = {
    sportybet: process.env.BETLOY_SPORTYBET_ID,
    footballcom: process.env.BETLOY_FOOTBALLCOM_ID,
  };

  async function decodeBetloy(bookingCode, bookmakerLabel) {
    const cleanCode = String(bookingCode || '').trim().toUpperCase();
    if (!cleanCode) {
      return {
        ok: false,
        status: 400,
        error: 'Booking code is empty.',
      };
    }

    const key = String(bookmakerLabel || 'SportyBet')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');

    const rawId = bookieIds[key] || bookieIds.sportybet;
    if (!rawId) {
      return {
        ok: false,
        status: 500,
        error: `Missing bookie_id environment variable for ${bookmakerLabel || 'SportyBet'}.`,
      };
    }

    const trimmedId = String(rawId).trim();
    const bookieId = /^\d+$/.test(trimmedId) ? Number(trimmedId) : trimmedId;

    let betloyRes;
    try {
      betloyRes = await fetch('https://betloy.com/api/v1/tools/decode', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-API-Key': betloyKey,
        },
        body: JSON.stringify({
          code: cleanCode,
          booking_code: cleanCode,
          bookie_id: bookieId,
          bookmaker_id: bookieId,
        }),
      });
    } catch (e) {
      const detail = errText(e?.cause?.code || e?.cause?.message || e?.message, 'network error');
      return {
        ok: false,
        status: 502,
        error: `Betloy request failed (${detail}).`,
      };
    }

    const rawBody = await betloyRes.text().catch(() => '');
    let betloyData = {};
    try {
      betloyData = rawBody ? JSON.parse(rawBody) : {};
    } catch {
      betloyData = { message: rawBody };
    }

    if (!betloyRes.ok) {
      return {
        ok: false,
        status: betloyRes.status,
        error: errText(
          betloyData?.error || betloyData?.message || betloyData?.detail || rawBody,
          `Betloy decode failed (HTTP ${betloyRes.status}).`
        ),
      };
    }

    return { ok: true, data: betloyData };
  }

  try {
    let resolvedCode = code ? String(code).trim().toUpperCase() : '';
    let resolvedBook = book || 'SportyBet';
    let slipText = '';
    let imagePart = null;

    if (image) {
      const match = String(image).match(/^data:(image\/\w+);base64,(.+)$/);
      const mimeType = match ? match[1] : 'image/jpeg';
      const data = match ? match[2] : image;
      imagePart = { inlineData: { mimeType, data } };
    }

    // If only an image was sent, check whether it is a share card with a booking code and no legs.
    if (!resolvedCode && imagePart) {
      const ocrRes = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${geminiKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [
              {
                parts: [
                  {
                    text: 'Extract JSON only: {"bookingCode":"","bookmaker":"","hasLegs":false}. If the image is a share card with a booking code and no match list, set hasLegs to false.',
                  },
                  imagePart,
                ],
              },
            ],
            generationConfig: { responseMimeType: 'application/json' },
          }),
        }
      );

      const ocrJson = await ocrRes.json().catch(() => ({}));
      if (!ocrRes.ok) {
        return res.status(502).json({
          error: errText(ocrJson?.error?.message || ocrJson?.error, 'Gemini OCR failed.'),
        });
      }

      const ocrText = (ocrJson.candidates?.[0]?.content?.parts?.[0]?.text || '')
        .replace(/^```json\s*/i, '')
        .replace(/```$/i, '')
        .trim();
      const ocr = JSON.parse(ocrText || '{}');

      if (!ocr.hasLegs && ocr.bookingCode) {
        resolvedCode = String(ocr.bookingCode).trim().toUpperCase();
        if (ocr.bookmaker) resolvedBook = ocr.bookmaker;
      }
    }

    // Decode via Betloy whenever a booking code is available.
    if (resolvedCode) {
      const decoded = await decodeBetloy(resolvedCode, resolvedBook);
      if (!decoded.ok) {
        return res.status(decoded.status).json({
          error: imagePart
            ? `Found booking code ${resolvedCode} in the screenshot, but ${decoded.error}`
            : decoded.error,
        });
      }
      slipText = JSON.stringify(decoded.data);
    }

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
      parts.push({
        text: `Booking code (${resolvedCode || 'manual'}, ${resolvedBook}) decoded data:\n${slipText}`,
      });
    }
    if (imagePart && !resolvedCode) {
      parts.push(imagePart);
    }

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

    const geminiJson = await geminiRes.json().catch(() => ({}));
    if (!geminiRes.ok) {
      return res.status(502).json({
        error: errText(
          geminiJson?.error?.message || geminiJson?.error,
          'Gemini failed to analyse the slip.'
        ),
      });
    }

    const rawText = (geminiJson.candidates?.[0]?.content?.parts?.[0]?.text || '{}')
      .replace(/^```json\s*/i, '')
      .replace(/```$/i, '')
      .trim();
    const parsed = JSON.parse(rawText);

    return res.status(200).json({
      overallRisk: parsed.overallRisk || 'medium',
      summary: parsed.summary || 'Analysis completed.',
      legs: Array.isArray(parsed.legs) ? parsed.legs : [],
      sources: Array.isArray(parsed.sources) ? parsed.sources : [],
      searchHtml: parsed.searchHtml || '',
    });
  } catch (err) {
    return res.status(500).json({
      error: errText(err?.message || err, 'Server error while analysing slip.'),
    });
  }
}
