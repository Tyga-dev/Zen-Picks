// api/analyze.js
import { getFirebaseAdmin } from './_firebaseAdmin.js';

const GEMINI_URL =
  'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent';
const BETLOY_DECODE_URL = 'https://betloy.com/api/v1/tools/decode';

const DAILY_FREE_LIMIT = 5;
const CREDIT_PACK_PRICE_NGN = 1000;
const CREDIT_PACK_AMOUNT = 10;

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

function extractJsonObject(raw) {
  const cleaned = String(raw || '')
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```$/i, '')
    .trim();

  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start !== -1 && end !== -1 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1));
    }
    throw new Error(`Invalid JSON from model: ${cleaned.slice(0, 180)}`);
  }
}

function getWatDayKey(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Lagos',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

async function checkQuota(db, uid) {
  const dayKey = getWatDayKey();
  const snap = await db.collection('users').doc(uid).get();
  const data = snap.exists ? snap.data() : {};
  const dailyFreeUsed = data.dailyFreeDay === dayKey ? Number(data.dailyFreeUsed || 0) : 0;
  const paidCredits = Number(data.paidCredits || 0);

  return {
    allowed: dailyFreeUsed < DAILY_FREE_LIMIT || paidCredits >= 1,
    dailyFreeRemaining: Math.max(0, DAILY_FREE_LIMIT - dailyFreeUsed),
    paidCredits,
    pack: {
      priceNgn: CREDIT_PACK_PRICE_NGN,
      credits: CREDIT_PACK_AMOUNT,
      label: '₦1,000 for 10 credits',
    },
  };
}

async function consumeQuota(db, uid) {
  const dayKey = getWatDayKey();
  const userRef = db.collection('users').doc(uid);

  return db.runTransaction(async (tx) => {
    const snap = await tx.get(userRef);
    const data = snap.exists ? snap.data() : {};

    const dailyFreeUsed = data.dailyFreeDay === dayKey ? Number(data.dailyFreeUsed || 0) : 0;
    const paidCredits = Number(data.paidCredits || 0);

    if (dailyFreeUsed < DAILY_FREE_LIMIT) {
      const nextUsed = dailyFreeUsed + 1;
      tx.set(
        userRef,
        {
          dailyFreeDay: dayKey,
          dailyFreeUsed: nextUsed,
          paidCredits,
        },
        { merge: true }
      );
      return {
        allowed: true,
        source: 'daily_free',
        dailyFreeRemaining: DAILY_FREE_LIMIT - nextUsed,
        paidCredits,
      };
    }

    if (paidCredits >= 1) {
      const nextCredits = paidCredits - 1;
      tx.set(
        userRef,
        {
          dailyFreeDay: dayKey,
          dailyFreeUsed,
          paidCredits: nextCredits,
        },
        { merge: true }
      );
      return {
        allowed: true,
        source: 'paid_credits',
        dailyFreeRemaining: 0,
        paidCredits: nextCredits,
      };
    }

    return {
      allowed: false,
      dailyFreeRemaining: 0,
      paidCredits: 0,
      pack: {
        priceNgn: CREDIT_PACK_PRICE_NGN,
        credits: CREDIT_PACK_AMOUNT,
        label: '₦1,000 for 10 credits',
      },
    };
  });
}

async function callGemini(geminiKey, payload) {
  const res = await fetch(GEMINI_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': geminiKey,
    },
    body: JSON.stringify(payload),
  });

  const json = await res.json().catch(() => ({}));
  return { res, json };
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const geminiKey = String(process.env.GEMINI_API_KEY || '').trim();
  const betloyKey = String(process.env.BETLOY_API_KEY || '').trim();

  if (!geminiKey || !betloyKey) {
    return res.status(500).json({
      error: 'Missing GEMINI_API_KEY or BETLOY_API_KEY in Vercel environment variables.',
    });
  }

  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Please sign in to use Zen AI.' });
  }

  let auth;
  let db;
  try {
    ({ auth, db } = getFirebaseAdmin());
  } catch (e) {
    return res.status(500).json({ error: errText(e, 'Firebase Admin initialization failed.') });
  }

  let uid;
  try {
    const idToken = authHeader.slice(7).trim();
    const decodedToken = await auth.verifyIdToken(idToken);
    uid = decodedToken.uid;
  } catch {
    return res.status(401).json({ error: 'Session expired. Please sign in again.' });
  }

  const preQuota = await checkQuota(db, uid);
  if (!preQuota.allowed) {
    return res.status(402).json({
      code: 'QUOTA_EXHAUSTED',
      error: `You've used all ${DAILY_FREE_LIMIT} free analyses for today. Buy 10 credits for ₦1,000 or wait until tomorrow.`,
      dailyFreeRemaining: preQuota.dailyFreeRemaining,
      paidCredits: preQuota.paidCredits,
      pack: preQuota.pack,
    });
  }

  const { code, book, image } = req.body || {};
  const manualCode = code ? String(code).trim().toUpperCase() : '';
  if (!manualCode && !image) {
    return res.status(400).json({ error: 'Provide a booking code or a screenshot.' });
  }

  const bookieIds = {
    sportybet: process.env.BETLOY_SPORTYBET_ID,
    footballcom: process.env.BETLOY_FOOTBALLCOM_ID,
  };

  async function decodeBetloy(bookingCode, bookmakerLabel) {
    const cleanCode = String(bookingCode || '').trim().toUpperCase();
    if (!cleanCode) {
      return { ok: false, status: 400, error: 'Booking code is empty.' };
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
      betloyRes = await fetch(BETLOY_DECODE_URL, {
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
      return { ok: false, status: 502, error: `Betloy request failed (${detail}).` };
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
    let resolvedCode = manualCode;
    let resolvedBook = book || 'SportyBet';
    let slipText = '';
    let imagePart = null;
    let usedOcrCode = false;

    if (image) {
      const match = String(image).match(/^data:(image\/\w+);base64,(.+)$/);
      const mimeType = match ? match[1] : 'image/jpeg';
      const data = match ? match[2] : image;
      imagePart = { inlineData: { mimeType, data } };
    }

    if (!resolvedCode && imagePart) {
      const { res: ocrRes, json: ocrJson } = await callGemini(geminiKey, {
        contents: [
          {
            parts: [
              {
                text: 'Extract JSON only: {"bookingCode":"","bookmaker":"","hasLegs":false}. Set hasLegs to true if match fixtures/markets are visible; set hasLegs to false if it is a booking-code share card.',
              },
              imagePart,
            ],
          },
        ],
        generationConfig: {
          responseMimeType: 'application/json',
          maxOutputTokens: 512,
        },
      });

      if (!ocrRes.ok) {
        return res.status(502).json({
          error: errText(ocrJson?.error?.message || ocrJson?.error, 'Gemini OCR failed.'),
        });
      }

      const ocrRaw = ocrJson.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
      const ocr = extractJsonObject(ocrRaw);
      const extractedCode = String(ocr?.bookingCode || '').trim().toUpperCase();

      if (!ocr?.hasLegs && extractedCode) {
        resolvedCode = extractedCode;
        usedOcrCode = true;
        if (ocr.bookmaker) resolvedBook = String(ocr.bookmaker).trim();
      }
    }

    if (resolvedCode) {
      const decoded = await decodeBetloy(resolvedCode, resolvedBook);
      if (!decoded.ok) {
        return res.status(decoded.status).json({
          error: usedOcrCode
            ? `Found booking code ${resolvedCode} in the screenshot, but ${decoded.error}`
            : decoded.error,
        });
      }
      slipText = JSON.stringify(decoded.data);
    }

    const systemPrompt = `You are Zen AI, a sharp football betting slip analyst.
Keep every field concise so the response never truncates.
Analyze the provided betting slip or screenshot and return ONLY valid JSON matching this structure:
{
  "overallRisk": "low" | "medium" | "high",
  "summary": "1-2 sentence overview.",
  "legs": [
    {
      "match": "Team A vs Team B",
      "market": "Market",
      "selection": "Selection",
      "odds": "1.50",
      "risk": "low" | "medium" | "high",
      "form": "Short form note",
      "value": "Short value note",
      "reason": "1 short sentence"
    }
  ],
  "recommendation": "Closing verdict starting with 'So I would recommend...' — name the safest/strongest leg(s) to keep, the riskiest leg to drop or hedge, and stake discipline.",
  "sources": [],
  "searchHtml": ""
}`;

    const parts = [{ text: systemPrompt }];
    if (slipText) {
      parts.push({
        text: `Booking code (${resolvedCode}, ${resolvedBook}) decoded data:\n${slipText}`,
      });
    }
    if (imagePart && !usedOcrCode) {
      parts.push(imagePart);
    }

    const { res: geminiRes, json: geminiJson } = await callGemini(geminiKey, {
      contents: [{ parts }],
      generationConfig: {
        responseMimeType: 'application/json',
        maxOutputTokens: 8192,
      },
    });

    if (!geminiRes.ok) {
      return res.status(502).json({
        error: errText(
          geminiJson?.error?.message || geminiJson?.error,
          'Gemini failed to analyse the slip.'
        ),
      });
    }

    const rawText = geminiJson.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
    const parsed = extractJsonObject(rawText);
    const recommendation =
      parsed.recommendation ||
      'So I would recommend keeping only the lowest-risk legs, trimming high-variance picks, and staking strictly what you can afford to lose.';

    const quota = await consumeQuota(db, uid);
    if (!quota.allowed) {
      return res.status(402).json({
        code: 'QUOTA_EXHAUSTED',
        error: `You've used all ${DAILY_FREE_LIMIT} free analyses for today. Buy 10 credits for ₦1,000 or wait until tomorrow.`,
        dailyFreeRemaining: quota.dailyFreeRemaining,
        paidCredits: quota.paidCredits,
        pack: quota.pack,
      });
    }

    return res.status(200).json({
      overallRisk: parsed.overallRisk || 'medium',
      summary: parsed.summary || 'Analysis completed.',
      legs: Array.isArray(parsed.legs) ? parsed.legs : [],
      recommendation,
      sources: Array.isArray(parsed.sources) ? parsed.sources : [],
      searchHtml: parsed.searchHtml || '',
      quota: {
        source: quota.source,
        dailyFreeRemaining: quota.dailyFreeRemaining,
        paidCredits: quota.paidCredits,
      },
    });
  } catch (err) {
    return res.status(500).json({
      error: errText(err?.message || err, 'Server error while analysing slip.'),
    });
  }
}
