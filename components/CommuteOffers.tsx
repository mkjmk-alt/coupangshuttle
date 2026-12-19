'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { activeSponsor, surveyOptions, surveyQuestion } from '@/utils/insights';
import { SURVEY_ANSWERED, useSiteInsights } from './SiteInsights';
import styles from './CoupangBanner.module.css';

export function LocalCoupon({ center, name }: { center: string; name: string }) {
  const { sponsor, track } = useSiteInsights();
  const [shown, setShown] = useState(false);
  if (!sponsor || !activeSponsor(sponsor) || sponsor.center !== center) return null;
  return (
    <section className={styles.coupon} aria-label="센터 주변 혜택">
      <div>
        <span className={styles.label}>광고 · {name} 주변 지역 협찬</span>
        <h2>{sponsor.name}</h2>
        <p>{sponsor.detail}</p>
        <small>
          {sponsor.from} ~ {sponsor.to} · 매장에서 코드를 보여 주세요.
        </small>
      </div>
      {shown ? (
        <div className={styles.code} role="status">
          쿠폰 코드<strong>{sponsor.code}</strong>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => {
            setShown(true);
            void track('coupon', center);
          }}
        >
          쿠폰 보기
        </button>
      )}
    </section>
  );
}

function hasAnswered() {
  try {
    return localStorage.getItem(SURVEY_ANSWERED) === '1';
  } catch {
    return false;
  }
}

function subscribe(notify: () => void) {
  window.addEventListener('storage', notify);
  return () => window.removeEventListener('storage', notify);
}

function Survey() {
  const { track } = useSiteInsights();
  const [status, setStatus] = useState<'ready' | 'sending' | 'done' | 'error'>('ready');
  const answered = useSyncExternalStore(subscribe, hasAnswered, () => false);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  async function answer(choice: string) {
    if (status === 'sending' || hasAnswered()) return;
    setStatus('sending');
    const recorded = await track('survey', choice);
    if (!mounted.current) return;
    if (!recorded) {
      setStatus('error');
      return;
    }
    try {
      localStorage.setItem(SURVEY_ANSWERED, '1');
    } catch {
      /* No persistent storage. */
    }
    setStatus('done');
  }
  if (status === 'done')
    return (
      <p className={styles.survey} role="status">
        의견을 보내 주셔서 감사합니다. 신청이나 결제는 진행되지 않습니다.
      </p>
    );
  if (answered) return null;
  return (
    <section className={styles.survey} aria-label="앱 알림 설문">
      <span className={styles.label}>선택 설문 · 앱 알림</span>
      <h2>{surveyQuestion}</h2>
      <p>응답 건수만 집계합니다. 신청이나 결제는 진행되지 않습니다.</p>
      <div>
        {Object.entries(surveyOptions).map(([key, value]) => (
          <button type="button" key={key} disabled={status === 'sending'} onClick={() => void answer(key)}>
            {value}
          </button>
        ))}
      </div>
      {status === 'error' && <p role="alert">의견을 저장하지 못했습니다. 잠시 후 다시 시도해 주세요.</p>}
    </section>
  );
}

export function AlertSurvey() {
  const { survey, stats } = useSiteInsights();
  return survey && stats ? <Survey /> : null;
}
