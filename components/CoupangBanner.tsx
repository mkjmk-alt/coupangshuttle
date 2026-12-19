'use client';

import { useEffect, useRef } from 'react';
import { kstDay, rankOffers, type Offer, type ProductId } from '@/utils/insights';
import { useSiteInsights } from './SiteInsights';
import ShuttleIcon from './ShuttleIcon';
import styles from './CoupangBanner.module.css';

const icons: Record<ProductId, string> = {
  snack: '🍙',
  battery: '🔋',
  socks: '🧦',
  winter: '🧤',
  summer: '🧊',
  rest: '🌙',
  extra: '🎁',
};

function Recommendation({ item, preview }: { item: Offer; preview: boolean }) {
  const link = useRef<HTMLAnchorElement>(null);
  const { track, stats } = useSiteInsights();

  useEffect(() => {
    const element = link.current;
    if (!element || preview || !stats || !('IntersectionObserver' in window)) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting && entry.intersectionRatio >= 0.5)) {
          track('impression', item.id);
          observer.disconnect();
        }
      },
      { threshold: 0.5 },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [item.id, preview, stats, track]);

  const body = (
    <>
      <span className={styles.icon} aria-hidden="true">
        {icons[item.id]}
      </span>
      <span>
        <strong>{item.title}</strong>
        <small>{item.description}</small>
      </span>
      <ShuttleIcon name="out" />
    </>
  );
  if (preview) return <div className={styles.item}>{body}</div>;
  return (
    <a
      className={styles.item}
      href={item.url}
      target="_blank"
      rel="sponsored noopener noreferrer"
      ref={link}
      onClick={() => track('click', item.id)}
    >
      {body}
      <span className="sr-only">쿠팡에서 보기 (새 창)</span>
    </a>
  );
}

export function Bag({ offers, shift, preview = false }: { offers: Offer[]; shift: string; preview?: boolean }) {
  const ranked = rankOffers(offers, shift, Number(kstDay().slice(5, 7)));
  if (!ranked.length) return null;
  return (
    <section className={styles.bag} aria-label="오늘의 출근 가방">
      <div className={styles.heading}>
        <span className={styles.art} aria-hidden="true">
          <svg width="56" height="58" viewBox="0 0 56 58" fill="none" strokeLinecap="round" strokeLinejoin="round">
            <path d="M22 13V9a6 6 0 0 1 12 0v4" stroke="#126c60" strokeWidth="4" />
            <rect x="3" y="30" width="50" height="20" rx="6" fill="#108271" />
            <path
              d="M8 30a20 20 0 0 1 40 0v17q0 7-7 7H15q-7 0-7-7Z"
              fill="#4BC7A5"
              stroke="#187b6a"
              strokeWidth="2"
            />
            <path d="M13 28a15 15 0 0 1 30 0" stroke="#a3f4d7" strokeWidth="3" />
            <rect x="14" y="33" width="28" height="16" rx="5" fill="#eafff3" stroke="#107865" strokeWidth="2" />
            <path d="M16 39h24M35 39v4" stroke="#107865" strokeWidth="2" />
            <path d="M23 24l5-5 5 5-5 5z" fill="#ffb172" stroke="#fff2c2" strokeWidth="1.6" />
          </svg>
        </span>
        <div>
          <div className={styles.label}>광고 · 쿠팡 파트너스</div>
          <h2>오늘의 출근 가방</h2>
          <p>이 포스팅은 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.</p>
        </div>
      </div>
      <div className={styles.list}>
        {ranked.map((item) => (
          <Recommendation key={item.id} item={item} preview={preview} />
        ))}
      </div>
    </section>
  );
}

export default function CoupangBanner({ shift }: { shift: string }) {
  const { offers } = useSiteInsights();
  return <Bag offers={offers} shift={shift} />;
}
