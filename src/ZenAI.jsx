import { useEffect, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { auth, db } from './firebase';
import { DAILY_FREE_LIMIT } from './limits';
import './zenai.css';

function getWatDayKey(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Lagos',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

function normalizeQuota(raw = {}) {
  const limit = Number(raw.dailyFreeLimit ?? DAILY_FREE_LIMIT ?? 5);
  const remaining =
    raw.dailyFreeRemaining !== undefined
      ? Number(raw.dailyFreeRemaining)
      : Math.max(0, limit - Number(raw.dailyFreeUsed ?? 0));

  return {
    dailyFreeLimit: limit,
    dailyFreeRemaining: Math.max(0, remaining),
    paidCredits: Math.max(0, Number(raw.paidCredits ?? 0)),
  };
}

export default function ZenAI({ user: propUser, onOpenPaywall }) {
  const [user, setUser] = useState(propUser ?? auth.currentUser ?? null);
  const [slipText, setSlipText] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const [quota, setQuota] = useState(() => normalizeQuota({}));

  useEffect(() => {
    if (propUser !== undefined) {
      setUser(propUser);
      return;
    }
    return auth.onAuthStateChanged((nextUser) => setUser(nextUser));
  }, [propUser]);

  useEffect(() => {
    if (!user?.uid) {
      setQuota(normalizeQuota({}));
      return;
    }

    const userRef = doc(db, 'users', user.uid);
    const unsub = onSnapshot(
      userRef,
      (snap) => {
        if (!snap.exists()) return;
        const data = snap.data() || {};
        const todayKey = getWatDayKey();
        const usedToday =
          data.dailyFreeDay === todayKey ? Number(data.dailyFreeUsed ?? 0) : 0;

        setQuota(
          normalizeQuota({
            dailyFreeLimit: DAILY_FREE_LIMIT,
            dailyFreeUsed: usedToday,
            paidCredits: data.paidCredits ?? 0,
          })
        );
      },
      () => {
        // Keep last known server quota if client snapshot is restricted
      }
    );

    return () => unsub();
  }, [user?.uid]);

  async function handleAnalyze(e) {
    e?.preventDefault?.();
    setError('');

    const trimmed = slipText.trim();
    if (!trimmed) {
      setError('Paste or enter a bet slip first.');
      return;
    }

    setLoading(true);
    try {
      const currentUser = auth.currentUser || user;
      const headers = { 'Content-Type': 'application/json' };

      if (currentUser) {
        const idToken = await currentUser.getIdToken();
        headers.Authorization = `Bearer ${idToken}`;
      }

      const res = await fetch('/api/analyze', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          slip: trimmed,
          uid: currentUser?.uid,
        }),
      });

      const data = await res.json().catch(() => ({}));

      if (data?.quota) {
        setQuota(normalizeQuota(data.quota));
      } else if (
        data?.dailyFreeRemaining !== undefined ||
        data?.paidCredits !== undefined
      ) {
        setQuota(normalizeQuota(data));
      }

      if (res.status === 402 || data?.code === 'QUOTA_EXHAUSTED') {
        setQuota((prev) =>
          normalizeQuota({
            ...prev,
            dailyFreeRemaining: data?.dailyFreeRemaining ?? 0,
            paidCredits: data?.paidCredits ?? prev.paidCredits,
          })
        );
        setError(data?.error || 'Daily free analyses and credits are exhausted.');
        onOpenPaywall?.(data);
        return;
      }

      if (!res.ok) {
        setError(data?.error || data?.message || 'The server had a problem.');
        return;
      }

      setResult(data);
    } catch (err) {
      setError(err?.message || 'The server had a problem.');
    } finally {
      setLoading(false);
    }
  }

  const recommendationText =
    result?.recommendation ||
    result?.verdict ||
    result?.advice ||
    result?.analysis?.recommendation ||
    '';

  const legs = Array.isArray(result?.legs)
    ? result.legs
    : Array.isArray(result?.analysis?.legs)
      ? result.analysis.legs
      : [];

  return (
    <section className="zenai-wrap">
      <header className="zenai-header">
        <div>
          <h2>Zen AI</h2>
          <p className="zenai-sub">Slip risk breakdown &amp; verdict</p>
        </div>

        <div className="zenai-quota-pill" aria-live="polite">
          <span>
            {quota.dailyFreeRemaining} of {quota.dailyFreeLimit} free left
          </span>
          {quota.paidCredits > 0 && (
            <span className="zenai-credits"> · {quota.paidCredits} credits</span>
          )}
        </div>
      </header>

      <form onSubmit={handleAnalyze} className="zenai-form">
        <textarea
          className="zenai-input"
          rows={5}
          placeholder="Paste your bet slip legs, odds, or booking code notes..."
          value={slipText}
          onChange={(e) => setSlipText(e.target.value)}
          disabled={loading}
        />

        <div className="zenai-actions">
          <button type="submit" className="zenai-btn" disabled={loading}>
            {loading ? 'Analysing...' : 'Analyze Slip'}
          </button>

          {onOpenPaywall && (
            <button
              type="button"
              className="zenai-btn-secondary"
              onClick={() => onOpenPaywall(quota)}
            >
              Buy 10 Credits (₦1,000)
            </button>
          )}
        </div>
      </form>

      {error && (
        <div className="zenai-error" role="alert">
          {error}
        </div>
      )}

      {result && (
        <div className="zenai-results">
          {(result.overallRisk || result.riskLevel) && (
            <div className="zenai-risk">
              <strong>Risk:</strong> {result.overallRisk || result.riskLevel}
            </div>
          )}

          {result.summary && (
            <div className="zenai-summary">
              <strong>Summary</strong>
              <p>{result.summary}</p>
            </div>
          )}

          {legs.length > 0 && (
            <ul className="zenai-legs">
              {legs.map((leg, idx) => (
                <li key={leg.id || idx} className="zenai-leg">
                  <span>{leg.selection || leg.match || leg.name || `Leg ${idx + 1}`}</span>
                  {leg.risk && <small>{leg.risk}</small>}
                  {leg.note && <p>{leg.note}</p>}
                </li>
              ))}
            </ul>
          )}

          <div className="zenai-recommendation">
            <strong>Recommendation</strong>
            <p>
              {recommendationText ||
                'No recommendation text was returned in the API response.'}
            </p>
          </div>
        </div>
      )}
    </section>
  );
}
