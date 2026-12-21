'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  createOfferTracker,
  featuredOffers,
  kstDay,
  rankOffers,
  productInfo,
  type Offer,
  type Placement,
} from '@/utils/insights';
import { useOfferFilter } from './OfferFilter';
import { useSiteInsights } from './SiteInsights';
import ShuttleIcon from './ShuttleIcon';
import styles from './CoupangBanner.module.css';

type Tracking = { preview: boolean; tracker: ReturnType<typeof createOfferTracker> };

function Recommendation({ item, placement, preview, tracker }: Tracking & { item: Offer; placement: Placement }) {
  const link = useRef<HTMLAnchorElement>(null);
  const { track, stats, traffic } = useSiteInsights();
  const key = placement + ':' + item.id;

  useEffect(() => {
    const element = link.current;
    if (!element || preview || !stats || !('IntersectionObserver' in window)) return;
    let active = true;
    const observer = new IntersectionObserver(
      (entries) => {
        if (active && entries.some((entry) => entry.isIntersecting && entry.intersectionRatio >= 0.5)) {
          if (tracker.impression(key)) void track('impression', key);
          observer.disconnect();
        }
      },
      { threshold: 0.5 },
    );
    observer.observe(element);
    return () => {
      active = false;
      observer.disconnect();
    };
  }, [key, preview, stats, track, tracker]);

  const body = (
    <>
      <span className={styles.icon} aria-hidden="true">
        {productInfo[item.id].icon}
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
      onClick={() => {
        if (!stats) return;
        void track(tracker.click(key), key);
        traffic('affiliate');
      }}
    >
      {body}
      <span className="sr-only">쿠팡에서 보기 (새 창)</span>
    </a>
  );
}

function BagPanel({ collapsible, children }: { collapsible: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(!collapsible);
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
        </div>
        {collapsible && (
          <button type="button" className={styles.toggle} aria-expanded={open} onClick={() => setOpen(!open)}>
            <span className="sr-only">오늘의 출근 가방 </span>
            {open ? '접기' : '펼치기'} <ShuttleIcon name="down" />
          </button>
        )}
      </div>
      {open && children}
    </section>
  );
}

function BagProducts({ ranked, featured, preview, tracker }: Tracking & { ranked: Offer[]; featured: Offer[] }) {
  const [expanded, setExpanded] = useState(false);
  const { track, stats } = useSiteInsights();
  const filter = useOfferFilter(ranked, preview ? '상품 미리보기' : '출근 가방');
  const heading = useRef<HTMLButtonElement>(null);
  const hasMore = ranked.length > featured.length;
  const showAll = expanded && hasMore;
  const visible = showAll ? filter.filtered : featured;

  function toggle() {
    if (!preview && stats && !showAll) void track('catalogOpen');
    filter.clear();
    setExpanded(!showAll);
    // The toggle moves above the filters when the full catalog opens.
    requestAnimationFrame(() => {
      heading.current?.focus({ preventScroll: true });
      heading.current?.scrollIntoView({ block: 'center' });
    });
  }

  const trigger = hasMore && (
    <button ref={heading} className={styles.more} type="button" aria-expanded={showAll} onClick={toggle}>
      {showAll ? '추천 ' + featured.length + '개만 보기' : '상품 ' + ranked.length + '개 전체 보기'}
      <ShuttleIcon name="down" />
    </button>
  );
  const shoes = visible.some((item) => productInfo[item.id].group === 'KCs 안전화');
  return (
    <>
      <p className={styles.disclosure}>이 포스팅은 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.</p>
      {showAll && trigger}
      {showAll && filter.controls}
      {showAll && shoes && (
        <p className={styles.notice}>
          안전화 인증번호는 모델별 대표 번호입니다. 구매 전 판매 페이지에서 선택한 모델과 사이즈, KCs 표시를 확인하고
          근무지의 안전화 기준에 맞는지 확인하세요.
        </p>
      )}
      <div className={styles.list}>
        {visible.map((item) => (
          <Recommendation
            key={item.id}
            item={item}
            placement={showAll ? 'catalog' : 'featured'}
            preview={preview}
            tracker={tracker}
          />
        ))}
      </div>
      {!showAll && shoes && <p className={styles.notice}>구매 전 모델별 KCs 표시와 근무지 기준을 확인하세요.</p>}
      {!showAll && trigger}
      {showAll && visible.length > 6 && (
        <button type="button" className={styles.more} onClick={toggle}>
          상품 목록 접기
        </button>
      )}
    </>
  );
}

type BagProps = { offers: Offer[]; shift: string; preview?: boolean; hasResults?: boolean };

export function Bag({ offers, shift, preview = false, hasResults = false }: BagProps) {
  const day = kstDay();
  const ranked = rankOffers(offers, shift, Number(day.slice(5, 7)));
  const [tracker] = useState(createOfferTracker);
  if (!ranked.length) return null;
  const collapsible = !preview && !hasResults;
  return (
    <BagPanel key={collapsible ? 'waiting' : 'results'} collapsible={collapsible}>
      <BagProducts ranked={ranked} featured={featuredOffers(ranked, shift, day)} preview={preview} tracker={tracker} />
    </BagPanel>
  );
}

export default function CoupangBanner({ shift, hasResults }: { shift: string; hasResults: boolean }) {
  const { offers } = useSiteInsights();
  return <Bag offers={offers} shift={shift} hasResults={hasResults} />;
}
