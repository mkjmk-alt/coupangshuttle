'use client';

import { useEffect, useState } from 'react';
import type { Report } from '@/utils/insights';
import { MapAlerts, MapReport } from './MapHealth';
import { devices, visitTrends, weekdays, type Device, type LiveVisitReport } from '@/utils/visitAnalytics';
import panel from './insights.module.css';
import styles from './visitAnalytics.module.css';

const num = (n: number) => n.toLocaleString('ko-KR');
const kst = (ms: number) => new Date(ms + 9 * 3600000).toISOString().slice(11, 16);
const deviceKeys = Object.keys(devices) as Device[];
const labels = { sessions: '방문 시작', views: '페이지 조회', routes: '노선 조회' } as const;

export function LiveVisits({ editorKey, revision }: { editorKey: string; revision: object }) {
  const [data, setData] = useState<LiveVisitReport | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let controller: AbortController | undefined;
    let timer: number | undefined;
    async function poll() {
      controller?.abort();
      window.clearTimeout(timer);
      if (document.hidden) return;
      controller = new AbortController();
      const { signal } = controller;
      try {
        const response = await fetch('/api/editor/insights?live=1', {
          headers: { 'x-editor-key': editorKey }, cache: 'no-store', signal,
        });
        if (!response.ok) throw Error();
        const live: LiveVisitReport = await response.json();
        if (!Array.isArray(live.minutes) || !live.today || !live.lastWeek) throw Error();
        if (!signal.aborted) {
          setData(live);
          setFailed(false);
        }
      } catch {
        if (!signal.aborted) setFailed(true);
      } finally {
        if (!signal.aborted) timer = window.setTimeout(poll, 30000);
      }
    }
    void poll();
    document.addEventListener('visibilitychange', poll);
    return () => {
      controller?.abort();
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', poll);
    };
  }, [editorKey, revision]);
  if (failed) return <p role="status" className={panel.error}>실시간 현황을 불러오지 못했습니다. 30초 뒤 다시 시도합니다.</p>;
  if (!data) return <p role="status">최근 방문을 확인하고 있습니다.</p>;
  const { today, lastWeek, minutes } = data;
  const delta = lastWeek.completedHours && today.completedHours !== null
    ? (today.completedHours / lastWeek.completedHours - 1) * 100 : null;
  const hour = Number(kst(data.asOf).slice(0, 2));
  return (
    <>
    <MapAlerts data={data} />
    <section aria-label="실시간 이용 현황" className={styles.live}>
      <div className={styles.pulse}>
        <div className={panel.between}>
          <h2><span className={styles.dot} />최근 5분</h2>
          <small>{kst(data.asOf)} 기준 · 30초마다 갱신</small>
        </div>
        <div className={styles.counters}>
          {(['sessions', 'views', 'routes'] as const).map(key => {
            const values = minutes.map(m => m[key]);
            const peak = Math.max(1, ...values);
            return <div key={key}>
              <span>{labels[key]}</span>
              <strong>{num(values.reduce((a, b) => a + b, 0))}<small>회</small></strong>
              <div className={styles.bars} aria-hidden="true">
                {minutes.map(m => <i key={m.minute} title={kst(m.minute * 60000) + ' · ' + num(m[key]) + '회'}
                  style={{height: (m[key] / peak * 100) + '%'}} />)}
              </div>
            </div>;
          })}
        </div>
        <small>현재 분과 직전 4분의 합계입니다. 한 사람이 여러 번 조회할 수 있습니다.</small>
      </div>
      <div className={styles.today}>
        <div className={panel.between}>
          <h2>오늘의 방문</h2>
          <small>{today.day} · 한국 시각</small>
        </div>
        <div className={styles.total}>
          <strong>{num(today.sessions)}회</strong>
          <span>브라우저 {num(today.visitors)}개 · 조회 {num(today.views)}회</span>
        </div>
        <div className={panel.between}>
          <span>지난주 같은 요일 하루 전체</span>
          <b>{lastWeek.views ? num(lastWeek.sessions) + '회' : '기록 없음'}</b>
        </div>
        <small>{delta !== null
          ? '0시부터 ' + hour + '시 직전까지 오늘 ' + num(today.completedHours!) + '회 · 지난주 ' +
            num(lastWeek.completedHours!) + '회 (' + (delta > 0 ? '+' : '') + delta.toFixed(1) + '%)'
          : '지난주와 같은 시간대의 방문 기록이 쌓이면 증감률을 표시합니다.'}</small>
      </div>
    </section>
    </>
  );
}

function downloadHours(report: Report) {
  const { grid } = visitTrends(report.rows);
  const rows = [['요일(한국 시각)', ...Array.from({length: 24}, (_, h) => h + '시')],
    ...weekdays.map((day, index) => [day, ...grid[index]])];
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob(['\ufeff' + rows.map(row => row.join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
  link.download = 'shuttle-hours-' + report.from + '-' + report.to + '.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

export function VisitTrends({ report }: { report: Report }) {
  const { byDevice, grid, days, hours, measured } = visitTrends(report.rows);
  const [weekday, setWeekday] = useState(-1);
  const [hour, setHour] = useState<number | null>(null);
  const active = weekday < 0 ? hours : grid[weekday];
  const peak = Math.max(0, ...active);
  const selected = hour ?? active.indexOf(peak);
  const allDays = days.reduce((a, b) => a + b, 0);
  return (
    <>
    <MapReport report={report} />
    <div className={panel.columns}>
      <section className={panel.card}>
        <div className={panel.between}>
          <h2>요일과 시간대별 방문</h2>
          <button type="button" onClick={() => downloadHours(report)} disabled={!measured}>시간대별 CSV</button>
        </div>
        <p>방문을 시작한 요일의 합계입니다. 요일을 선택하면 시간대별로 볼 수 있습니다.</p>
        <div className={styles.days} role="group" aria-label="방문 요일 선택">
          {['전체', ...weekdays].map((day, i) => <button key={day} type="button"
            aria-pressed={weekday === i - 1} onClick={() => { setWeekday(i - 1); setHour(null); }}>
            <span>{day}</span><b>{num(i ? days[i - 1] : allDays)}</b>
          </button>)}
        </div>
        {peak ? <>
          <div className={panel.between}>
            <strong>{weekday < 0 ? '전체' : weekdays[weekday] + '요일'} · {selected}시대 {num(active[selected])}회</strong>
            <small>최다 방문 {active.indexOf(peak)}시대 · {num(peak)}회</small>
          </div>
          <div className={styles.hourChart} role="group" aria-label="시간대별 방문 횟수">
            {active.map((n, i) => <button type="button" key={i} aria-pressed={selected === i}
              aria-label={i + '시대 ' + num(n) + '회'} title={i + '시대 ' + num(n) + '회'}
              onClick={() => setHour(i)} onFocus={() => setHour(i)} onMouseEnter={() => setHour(i)}>
              <i style={{ height: n * 100 / peak + '%' }} />
            </button>)}
          </div>
          <div className={styles.scale} aria-hidden="true"><span>0시</span><span>6시</span><span>12시</span><span>18시</span><span>24시</span></div>
        </> : <p className={panel.empty}>선택한 요일의 시간대별 방문 기록이 없습니다.</p>}
        <small>한국 시각 기준입니다. 시간대·기기 집계 도입 전의 기록은 요일 합계에만 반영됩니다.</small>
      </section>
      <section className={panel.card}>
        <div className={panel.between}><h2>방문 기기 비율</h2><b>{num(measured)}회 기준</b></div>
        {measured ? <>
          <div aria-hidden="true" className={styles.strip}>
            {deviceKeys.map(key => <i key={key} className={styles[key]} style={{ width: byDevice[key] * 100 / measured + '%' }} />)}
          </div>
          {deviceKeys.map(key => <div key={key} className={styles.device}>
            <span><i className={styles[key]} />{devices[key]}</span>
            <span>{num(byDevice[key])}회</span><b>{(100 * byDevice[key] / measured).toFixed(1)}%</b>
          </div>)}
        </> : <p className={panel.empty}>기기 구분을 시작한 후의 방문이 아직 없습니다.</p>}
        <small>브라우저가 제공하는 정보로 추정합니다. 태블릿은 모바일에 포함되며 일부 기기는 PC로 표시될 수 있습니다.</small>
      </section>
    </div>
    </>
  );
}
