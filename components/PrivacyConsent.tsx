'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import SiteInsights, { LAST_VIEW, SURVEY_ANSWERED } from './SiteInsights';
import { TRAFFIC_STORAGE } from '@/utils/insightsTraffic';

type Choice = 'accepted' | 'rejected' | 'stats' | 'all' | 'usage' | 'usageAds';
const STORAGE_KEY = 'csm_ad_consent_v1';
const serverChoice = () => undefined;
const hasAds = (choice?: Choice | null) => choice === 'accepted' || choice === 'all' || choice === 'usageAds';
// Prior consent covered aggregate views without the selected timetable. Ask before expanding it.
const hasStats = (choice?: Choice | null) => choice === 'usage' || choice === 'usageAds';
const previousScope = (choice?: Choice | null) => choice === 'stats' || choice === 'all';

function clearTraffic() {
  try {
    sessionStorage.removeItem(TRAFFIC_STORAGE);
  } catch {
    /* Browser storage unavailable. */
  }
}

function readStoredChoice(): Choice | null {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    return value === 'accepted' || value === 'rejected' || value === 'stats' || value === 'all'
      || value === 'usage' || value === 'usageAds' ? value : null;
  } catch {
    return null;
  }
}

function subscribe(notify: () => void) {
  const changed = (event: StorageEvent) => {
    if (event.key !== null && event.key !== STORAGE_KEY) return;
    if (!hasStats(readStoredChoice())) clearTraffic();
    if (!hasAds(readStoredChoice()) && document.querySelector('script[data-shuttle-ad]')) {
      window.location.reload();
    } else notify();
  };
  window.addEventListener('storage', changed);
  window.addEventListener('shuttle:preferences', notify);
  return () => {
    window.removeEventListener('storage', changed);
    window.removeEventListener('shuttle:preferences', notify);
  };
}

function Preferences({ choice, save }: { choice: Choice | null; save: (choice: Choice) => void }) {
  const [ads, setAds] = useState(hasAds(choice));
  const [stats, setStats] = useState(hasStats(choice));
  return (
    <div className="consent-panel" role="dialog" aria-labelledby="privacy-consent-title">
      <div className="consent-body">
        <div>
          <strong id="privacy-consent-title">{previousScope(choice) ? '이용 통계 항목이 늘었습니다' : '광고와 이용 통계 설정'}</strong>
          <p>
            검색어와 위치는 통계에 남기지 않습니다. 거부해도 무료로 이용할 수 있습니다. <Link href="/privacy">자세히 보기</Link>
          </p>
          <div className="consent-choices">
            <label>
              <input type="checkbox" checked={stats} onChange={(event) => setStats(event.target.checked)} />
              유입·홍보 링크·시간대·기기 유형·지도 로딩·근무조와 노선·검색과 재시도·저장·길찾기·공유·제휴·설문 통계
            </label>
            <label>
              <input type="checkbox" checked={ads} onChange={(event) => setAds(event.target.checked)} />
              Google 광고 쿠키
            </label>
          </div>
        </div>
        <div className="consent-actions">
          <button type="button" onClick={() => save('rejected')}>
            거부하고 계속
          </button>
          <button
            type="button"
            disabled={!stats && !ads}
            onClick={() => save(stats ? (ads ? 'usageAds' : 'usage') : 'accepted')}
          >
            선택 동의
          </button>
        </div>
      </div>
    </div>
  );
}

export default function PrivacyConsent({ children }: { children: ReactNode }) {
  const stored = useSyncExternalStore(subscribe, readStoredChoice, serverChoice);
  const [memory, setMemory] = useState<Choice | null>(null);
  const [open, setOpen] = useState(false);
  const path = usePathname();
  const choice = memory ?? stored;
  const admin = path === '/editor' || path.startsWith('/editor/');

  useEffect(() => {
    if (choice !== undefined && !hasStats(choice)) clearTraffic();
  }, [choice]);

  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener('csm:open-consent', show);
    return () => window.removeEventListener('csm:open-consent', show);
  }, []);

  function save(next: Choice) {
    if (!hasStats(next)) clearTraffic();
    try {
      localStorage.setItem(STORAGE_KEY, next);
      setMemory(null);
      window.dispatchEvent(new Event('shuttle:preferences'));
    } catch {
      setMemory(next);
    }
    try {
      if (!hasStats(next)) {
        localStorage.removeItem(LAST_VIEW);
        localStorage.removeItem(SURVEY_ANSWERED);
      }
    } catch {
      /* Browser storage unavailable. */
    }
    setOpen(false);
    if (hasAds(choice) && !hasAds(next) && document.querySelector('script[data-shuttle-ad]'))
      window.location.reload();
  }

  return (
    <SiteInsights stats={!admin && hasStats(choice)} ads={!admin && hasAds(choice)}>
      {children}
      {choice !== undefined && (open || (!admin && (choice === null || previousScope(choice)))) && (
        <Preferences key={choice ?? 'new'} choice={choice} save={save} />
      )}
    </SiteInsights>
  );
}
