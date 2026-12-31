import { useEffect, useRef, useState } from 'react';
import { api, useFreeLeft } from './wallet';
import { shrink } from './data';
import { FREE_PER_DAY, PACK } from './limits';
import './zenai.css';

// Put your own logo at public/robot.png and it replaces the drawn robot everywhere.
function Robot({ size }) {
  const [own, setOwn] = useState(true);
  if (own) {
    return (
      <img
        src="/robot.png"
        alt=""
        width={size}
        height={size}
        style={{ objectFit: 'contain' }}
        onError={() => setOwn(false)}
      />
    );
  }
  return (
    <svg className="zbot" viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">
      <path d="M32 6v10" stroke="#b3a6ff" strokeWidth="3" />
      <circle className="ztip" cx="32" cy="6" r="4" fill="#b3a6ff" />
      <rect x="10" y="16" width="44" height="36" rx="14" fill="#fff" />
      <rect x="16" y="23" width="32" height="20" rx="9" fill="#17142b" />
      <g className="zeyes" fill="#8ff0ff">
        <circle cx="25" cy="32" r="4" />
        <circle cx="39" cy="32" r="4" />
      </g>
      <path d="M27 38q5 3 10 0" fill="none" stroke="#8ff0ff" strokeWidth="2" strokeLinecap="round" />
      <rect x="4" y="28" width="6" height="14" rx="3" fill="#b3a6ff" />
      <rect x="54" y="28" width="6" height="14" rx="3" fill="#b3a6ff" />
      <rect x="22" y="54" width="20" height="7" rx="3.5" fill="#b3a6ff" />
    </svg>
  );
}

const quiet = {
  get: () => {
    try {
      return sessionStorage.getItem('zp-quiet');
    } catch {
      return null;
    }
  },
  set: () => {
    try {
      sessionStorage.setItem('zp-quiet', '1');
    } catch {}
  },
};

export default function ZenAI({ uid, money, credits, onSignUp, onWallet }) {
  const [open, setOpen] = useState(false);
  const [peek, setPeek] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [out, setOut] = useState(null);
  const [code, setCode] = useState('');
  const [book, setBook] = useState('SportyBet');
  const [quota, setQuota] = useState(null);

  const hookFree = useFreeLeft(uid);
  const end = useRef(null);

  const freeLeft = quota?.dailyFreeRemaining ?? hookFree;
  const paidLeft = quota?.paidCredits ?? credits ?? 0;

  useEffect(() => {
    if (open) return;
    let hide;
    const show = () => {
      if (quiet.get() || document.hidden) return;
      setPeek(true);
      hide = setTimeout(() => setPeek(false), 10000);
    };
    const first = setTimeout(show, 6000);
    const again = setInterval(show, 180000);
    return () => {
      clearTimeout(first);
      clearTimeout(hide);
      clearInterval(again);
    };
  }, [open]);

  useEffect(() => {
    const esc = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    addEventListener('keydown', esc);
    return () => removeEventListener('keydown', esc);
  }, []);

  useEffect(() => {
    if (!open) return;
    const away = (e) => {
      if (!e.target.closest('.zsheet,.zfab')) setOpen(false);
    };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);

  useEffect(() => {
    end.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [busy, error, out]);

  useEffect(() => {
    setOut(null);
    setError('');
    setCode('');
    setQuota(null);
  }, [uid]);

  const toggle = () => {
    quiet.set();
    setPeek(false);
    setOpen((o) => !o);
  };

  const run = async (buildBody) => {
    setBusy(true);
    setError('');
    setOut(null);
    try {
      const res = await api('analyze', await buildBody());
      if (res?.quota) setQuota(res.quota);
      setOut(res);
    } catch (e) {
      if (e?.quota) setQuota(e.quota);
      setError(e?.message || 'Request failed');
    } finally {
      setBusy(false);
    }
  };

  const paste = (e) => {
    e.preventDefault();
    if (code.trim()) run(async () => ({ code: code.trim(), book }));
  };

  const upload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    run(async () => ({ image: await shrink(file, 2000, 0.85) }));
  };

  const buy = async () => {
    if (money < PACK.price) {
      setOpen(false);
      return onWallet?.();
    }
    if (!confirm(`Buy ${PACK.credits} checks for ₦${PACK.price} from your wallet?`)) return;
    setBusy(true);
    setError('');
    try {
      const res = await api('buy-credits', {});
      if (res?.quota) setQuota(res.quota);
    } catch (e) {
      setError(e?.message || 'Purchase failed');
    } finally {
      setBusy(false);
    }
  };

  const stuck = Boolean(uid) && freeLeft <= 0 && paidLeft <= 0;

  return (
    <>
      {peek && !open && (
        <div className="zpeek" role="status">
          <button
            className="zpeek-x"
            aria-label="Dismiss"
            onClick={() => {
              quiet.set();
              setPeek(false);
            }}
          >
            ×
          </button>
          <button className="zpeek-main" onClick={toggle}>
            <b>Hi, I’m Zen AI</b>
            <span>Need help analysing a code? Just paste it here, I can help you out.</span>
          </button>
        </div>
      )}

      {open && (
        <section className="zsheet" role="dialog" aria-label="Zen AI">
          <div className="zhead">
            <Robot size={84} />
            <b>Zen AI</b>
            {uid && (
              <span className="m">
                {freeLeft} of {FREE_PER_DAY} free checks left today
                {paidLeft > 0 && `, plus ${paidLeft} credits`}
              </span>
            )}
          </div>

          <div className="zmsg">
            Hi, I’m Zen AI. Need help analysing a code? Just paste it here, I can help you out.
          </div>

          {!uid ? (
            <button
              className="pri"
              onClick={() => {
                setOpen(false);
                onSignUp?.();
              }}
            >
              Sign up for {FREE_PER_DAY} free checks a day
            </button>
          ) : (
            <>
              {busy && (
                <div className="zmsg zdots" role="status">
                  Working on it<i>.</i>
                  <i>.</i>
                  <i>.</i>
                </div>
              )}

              {error && (
                <div className="zmsg" role="alert">
                  {error}
                </div>
              )}

              {out && (
                <>
                  <div className="zmsg">
                    <span className={'tag ' + out.overallRisk}>{out.overallRisk} risk overall</span>
                    <br />
                    {out.summary}
                  </div>

                  {out.legs?.map((l, i) => (
                    <article className="zmsg" key={i}>
                      <div className="row">
                        <b>{l.match}</b>
                        <span className={'tag ' + l.risk}>{l.risk}</span>
                      </div>
                      <div>
                        {[l.market, l.selection].filter(Boolean).join(': ')}
                        {l.odds && ' @ ' + l.odds}
                      </div>
                      <div>
                        <span className="m">Form:</span> {l.form}
                      </div>
                      <div>
                        <span className="m">Value:</span> {l.value}
                      </div>
                      <div>{l.reason}</div>
                    </article>
                  ))}

                  {out.recommendation && (
                    <div className="zmsg">
                      <b>Recommendation:</b> {out.recommendation}
                    </div>
                  )}

                  {out.sources?.length > 0 && (
                    <div className="zmsg">
                      Sources:{' '}
                      {out.sources.map((s, i) => (
                        <a key={i} href={s.url} target="_blank" rel="noopener noreferrer">
                          {s.title}{' '}
                        </a>
                      ))}
                    </div>
                  )}

                  {out.searchHtml && (
                    <iframe
                      title="Google Search suggestions"
                      sandbox="allow-popups allow-popups-to-escape-sandbox"
                      srcDoc={'<base target="_blank">' + out.searchHtml}
                    />
                  )}

                  <span className="m zsmall">
                    AI can be wrong and cannot predict results. Check before you stake. 18+.
                  </span>
                </>
              )}

              <div ref={end} />

              {stuck ? (
                <div className="zmsg">
                  <b>Today’s free checks are used up.</b>
                  <br />
                  Get {PACK.credits} more for ₦{PACK.price}, or come back tomorrow.
                  <br />
                  <button className="pri" disabled={busy} onClick={buy}>
                    {money < PACK.price ? 'Add money to buy credits' : 'Buy credits'}
                  </button>
                </div>
              ) : (
                <form className="zform" onSubmit={paste}>
                  <div className="chips" role="group" aria-label="Bookmaker">
                    {['SportyBet', 'Football.com'].map((b) => (
                      <button
                        type="button"
                        key={b}
                        className={book === b ? 'pri' : ''}
                        aria-pressed={book === b}
                        onClick={() => setBook(b)}
                      >
                        {b}
                      </button>
                    ))}
                  </div>
                  <input
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    placeholder="Paste your code"
                    aria-label="Booking code"
                    maxLength="20"
                    autoCapitalize="characters"
                    autoComplete="off"
                  />
                  <button className="pri" disabled={busy || !code.trim()}>
                    Analyse
                  </button>
                  <label className="zfile">
                    📷 Upload a screenshot
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      disabled={busy}
                      onChange={upload}
                    />
                  </label>
                  <span className="m zsmall">
                    Sent to Betloy and Google to be read. Crop out your balance first.
                  </span>
                </form>
              )}
            </>
          )}
        </section>
      )}

      <button
        className={'zfab' + (open ? ' on' : '')}
        onClick={toggle}
        aria-expanded={open}
        aria-label={open ? 'Close Zen AI' : 'Open Zen AI'}
      >
        <Robot size={44} />
      </button>
    </>
  );
}
