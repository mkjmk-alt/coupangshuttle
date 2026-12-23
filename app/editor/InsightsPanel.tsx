'use client';

import { useEffect, useState } from 'react';
import { addDays, kstDay, type DailyIncome, type Income, type Report, type Settings } from '@/utils/insights';
import ShuttleIcon from '@/components/ShuttleIcon';
import type { ShuttleData } from './types';
import type { IssueRoute } from './stopIssues';
import { AffiliateBreakdown, Overview, Revenue, TrafficPanel } from './InsightsReport';
import { LiveVisits, VisitTrends } from './VisitAnalytics';
import RevenueAnalytics from './RevenueAnalytics';
import RouteAnalytics from './RouteAnalytics';
import { CampaignForm } from './AdSettings';
import styles from './insights.module.css';

const sections = ['이용 통계', '상품 추천', '지역 협찬', '알림 설문', '애드센스', '수익 기록'] as const;
const analysis = ['방문 현황', '유입 경로', '노선 분석', '수익 분석'] as const;
const endpoint = '/api/editor/insights';

async function request(editorKey: string, query: string, init: RequestInit) {
  const response = await fetch(endpoint + query, {
    ...init,
    cache: 'no-store',
    headers: { 'x-editor-key': editorKey, 'Content-Type': 'application/json' },
  });
  const body = await response.json();
  if (!response.ok) throw new Error(body.message || '요청을 처리하지 못했습니다.');
  return body;
}

type Props = { editorKey: string; centers: ShuttleData | null; onBack: (review?: IssueRoute) => void; analytics: boolean };
export default function InsightsPanel({ editorKey, centers, onBack, analytics }: Props) {
  const [analyzing, setAnalyzing] = useState(analytics);
  const [page, setPage] = useState<(typeof analysis)[number]>('방문 현황');
  const [tab, setTab] = useState<(typeof sections)[number]>('이용 통계');
  const [range, setRange] = useState({ days: 14, to: kstDay(), month: false });
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    request(editorKey, `?days=${range.days}&to=${range.to}`, { signal: controller.signal })
      .then((value) => {
        if (!controller.signal.aborted) setReport(value);
      })
      .catch((err) => {
        if (!controller.signal.aborted) setError(err.message || '통계를 불러오지 못했습니다.');
      });
    return () => controller.abort();
  }, [editorKey, range]);

  useEffect(() => {
    if (!dirty) return;
    const guard = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener('beforeunload', guard);
    return () => window.removeEventListener('beforeunload', guard);
  }, [dirty]);

  function leave() {
    if (saving || (dirty && !confirm('저장하지 않은 광고·수익 변경 사항을 버릴까요?'))) return false;
    setDirty(false);
    setError('');
    setNotice('');
    return true;
  }

  function reload(next = range) {
    if (!leave()) return;
    setReport(null);
    setRange({ ...next });
  }

  async function save(payload: { settings: Settings } | { income: Income }, revision: number) {
    if (saving || !report) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const saved = await request(editorKey, '', {
        method: 'PUT',
        body: JSON.stringify({ ...payload, revision }),
      });
      if ('settings' in payload) {
        setReport({ ...report, settings: saved.value, revision: saved.revision, updated: saved.updated });
        setNotice(tab + ' 설정을 저장했습니다. 새로 여는 페이지부터 적용됩니다.');
      } else {
        const entry: DailyIncome = { ...saved.value, revision: saved.revision };
        const income = [...report.income.filter((day) => day.date !== entry.date), entry].sort((a, b) =>
          b.date.localeCompare(a.date),
        );
        setReport({ ...report, income });
        setNotice(entry.date + ' 실적을 저장했습니다.');
      }
      setDirty(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : '저장하지 못했습니다. 다시 시도해 주세요.');
    } finally {
      setSaving(false);
    }
  }

  function edited() {
    setDirty(true);
    setError('');
    setNotice('');
  }

  const status = error ? (
    <p role="alert" className={styles.error}>
      {error}
    </p>
  ) : notice ? (
    <p role="status" className={styles.success}>
      {notice}
    </p>
  ) : null;
  const today = kstDay();
  const nextEnd = addDays(range.to, range.days);
  return (
    <main className={styles.panel}>
      <header className={styles.header}>
        <div>
          <span>셔틀맵 관리자</span>
          <h1>{analyzing ? '방문 분석' : '광고·수익 관리'}</h1>
        </div>
        <div className={styles.actions}>
          <button type="button" disabled={saving} onClick={() => {
            if (!leave()) return;
            setAnalyzing(!analyzing);
            if (analyzing) setTab(page === '수익 분석' ? '수익 기록' : '이용 통계');
          }}>
            {analyzing ? '광고·수익 관리' : '방문 분석'}
          </button>
          <button type="button" onClick={() => reload()} disabled={saving}>
            새로고침
          </button>
          <button
            type="button"
            onClick={() => {
              if (leave()) onBack();
            }}
            disabled={saving}
          >
            <ShuttleIcon name="map" /> 정류장 관리
          </button>
        </div>
      </header>
      {analyzing ? <nav className={styles.tabs + ' ' + styles.analysisTabs} aria-label="방문 분석">
        {analysis.map(name => (
          <button type="button" key={name} aria-pressed={page === name} onClick={() => setPage(name)}>{name}</button>
        ))}
      </nav> : <nav className={styles.tabs} aria-label="광고·수익 관리">
        {sections.map((section) => (
          <button
            key={section}
            type="button"
            aria-pressed={tab === section}
            disabled={saving}
            onClick={() => {
              if (section !== tab && leave()) setTab(section);
            }}
          >
            {section}
          </button>
        ))}
      </nav>}
      {analyzing && page === '방문 현황' && <LiveVisits editorKey={editorKey} revision={range} />}
      {!report ? (
        error ? (
          <section className={styles.card}>
            {status}
            <button type="button" onClick={() => reload()}>
              다시 시도
            </button>
          </section>
        ) : (
          <p role="status">저장된 지표와 설정을 불러오고 있습니다.</p>
        )
      ) : (
        <>
          <div className={styles.period}>
            <div className={styles.actions}>
              {[7, 14, 30].map((days) => (
                <button
                  key={days}
                  disabled={saving}
                  aria-pressed={!range.month && days === range.days && range.to === today}
                  onClick={() => reload({ days, to: today, month: false })}
                >
                  최근 {days}일
                </button>
              ))}
              <button
                disabled={saving}
                aria-pressed={range.month && range.to === today}
                onClick={() => reload({ days: Number(today.slice(-2)), to: today, month: true })}
              >
                이번 달
              </button>
            </div>
            <div className={styles.actions}>
              <button
                onClick={() => reload({ ...range, to: addDays(report.from, -1) })}
                disabled={saving}
                aria-label="이전 기간"
              >
                ‹
              </button>
              <span>
                {report.from} ~ {report.to} · 한국 시각
              </span>
              <button
                onClick={() => reload({ ...range, to: nextEnd > today ? today : nextEnd })}
                disabled={saving || range.to >= today}
                aria-label="다음 기간"
              >
                ›
              </button>
            </div>
          </div>
          {analyzing && (page === '노선 분석' || page === '수익 분석') &&
            <p className={styles.scope}>선택 기간 · 이용 통계에 동의한 웹 방문만 집계합니다.</p>}
          {analyzing && page === '방문 현황' && (
            <Overview report={report} centers={centers}><VisitTrends report={report} /></Overview>
          )}
          {analyzing && page === '유입 경로' && <TrafficPanel report={report} />}
          {analyzing && page === '노선 분석' && (
            <RouteAnalytics report={report} centers={centers} onReview={review => { if (leave()) onBack(review); }} />
          )}
          {analyzing && page === '수익 분석' && (
            <><RevenueAnalytics report={report} /><AffiliateBreakdown report={report} /></>
          )}
          {!analyzing && tab === '이용 통계' && (
            <>
              <Overview report={report} centers={centers}><TrafficPanel report={report} /></Overview>
              <AffiliateBreakdown report={report} />
            </>
          )}
          {!analyzing && tab === '수익 기록' && (
            <Revenue
              report={report}
              edited={edited}
              dirty={dirty}
              leave={leave}
              save={(income, revision) => save({ income }, revision)}
              saving={saving}
              status={status}
            />
          )}
          {!analyzing && tab !== '이용 통계' && tab !== '수익 기록' && (
            <CampaignForm
              key={tab + report.revision}
              report={report}
              centers={centers}
              section={tab}
              dirty={dirty}
              edited={edited}
              saving={saving}
              status={status}
              save={(settings) => save({ settings }, report.revision)}
            />
          )}
        </>
      )}
    </main>
  );
}
