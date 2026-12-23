import { useState, type ReactNode } from 'react';
import {
  addDays,
  periodSummary,
  placements,
  products,
  summarize,
  type Income,
  type Report,
  type DailyIncome,
} from '@/utils/insights';
import {
  actionKeys, orderedCounts, sourceKeys, trafficActions, trafficCsv, trafficReport, trafficSources,
  type TrafficCounts, type TrafficSource,
} from '@/utils/insightsTraffic';
import { formatCenterName, matchesCenterSearch } from '@/utils/centerDisplay';
import type { ShuttleData } from './types';
import CampaignReport from './CampaignReport';
import styles from './insights.module.css';

const number = (n: number) => n.toLocaleString('ko-KR');
const won = (n: number | null) => (n === null ? '미입력' : number(n) + '원');
const percent = (n: number, d: number) => (d ? ((n * 100) / d).toFixed(1) + '%' : '—');
const firstClickRate = ({ firstClicks, measuredImpressions }: { firstClicks: number; measuredImpressions: number }) =>
  firstClicks > measuredImpressions ? '—' : percent(firstClicks, measuredImpressions);

function byDay(report: Report) {
  const data = [];
  for (let day = report.from; day <= report.to; day = addDays(day, 1)) {
    const income = report.income.find((item) => item.date === day);
    const stats = summarize(
      report.rows.filter((row) => row.day === day),
      income ? [income] : [],
    );
    data.push({ day, stats, income });
  }
  return data;
}

function download(report: Report) {
  const lines = [
    [
      '날짜(KST)',
      '방문',
      '일 방문 브라우저',
      '재방문 브라우저',
      '페이지 조회',
      '비교함 시작',
      '비교 실행',
      '제휴 노출',
      '제휴 클릭',
      '파트너스 보고서 클릭',
      '인정 구매',
      '제휴 수수료(원)',
      '애드센스(원)',
      '쿠폰 열람',
      '쿠폰 사용',
      '협찬비(원)',
      '알림 관심',
      '알림 보류',
      '알림 불필요',
      '전체 보기 클릭',
      '추천 노출',
      '추천 총 클릭',
      '추천 최초 클릭',
      '전체 목록 노출',
      '전체 목록 총 클릭',
      '전체 목록 최초 클릭',
    ],
    ...byDay(report).map(({ day, stats: s, income: i }) => [
      day,
      s.sessions,
      s.visitors,
      s.returning,
      s.views,
      s.started,
      s.compared,
      s.impressions,
      s.clicks,
      i?.clicks,
      i?.orders,
      i?.partners,
      i?.adsense,
      Object.values(s.coupons).reduce((sum, n) => sum + n, 0),
      i?.redemptions,
      i?.sponsorship,
      s.survey.yes ?? 0,
      s.survey.maybe ?? 0,
      s.survey.no ?? 0,
      s.catalogOpens,
      s.placements.featured.impressions,
      s.placements.featured.clicks,
      s.placements.featured.firstClicks,
      s.placements.catalog.impressions,
      s.placements.catalog.clicks,
      s.placements.catalog.firstClicks,
    ]),
  ];
  downloadCsv(lines, 'shuttle-' + report.from + '-' + report.to);
}

function downloadCsv(lines: (string | number | null | undefined)[][], name: string) {
  const file = new Blob(['\uFEFF', lines.map((row) => row.join(',')).join('\r\n')], {
    type: 'text/csv;charset=utf-8',
  });
  const link = document.createElement('a');
  link.download = name + '.csv';
  link.href = URL.createObjectURL(file);
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

const trafficUnits = {
  reached: '행동별 방문 수',
  events: '총 행동 횟수',
  steps: '순차 도달 방문 수',
};
type TrafficUnit = keyof typeof trafficUnits;

function TrafficTable({ title, heading, rows, unit }: {
  title: string;
  heading: string;
  rows: [string, TrafficCounts][];
  unit: TrafficUnit;
}) {
  return (
    <div className={styles.scroll} tabIndex={0} role="region" aria-label={title}>
      <table>
        <thead>
          <tr>
            <th>{heading}</th>
            <th>탭 방문</th>
            {actionKeys.map((key) => <th key={key}>{trafficActions[key]}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map(([name, counts]) => (
            <tr key={name}>
              <th scope="row">{name}</th>
              <td>{number(counts.visits)}</td>
              {actionKeys.map((key) => <td key={key}>{number(counts[unit][key])}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function TrafficPanel({ report }: { report: Report }) {
  const [unit, setUnit] = useState<TrafficUnit>('reached');
  const [source, setSource] = useState<TrafficSource | 'all'>('all');
  const data = trafficReport(report.rows, report.from, report.to);
  const { totals, days } = data;
  const steps = orderedCounts(totals[source]);
  const labels = ['탭 방문', '센터 상세', '지도·정류장 이동', '노선 조회', '제휴 클릭'];
  const sources = { all: '모든 유입 경로', ...trafficSources };
  return (
    <>
    <CampaignReport report={report} download={downloadCsv} />
    <section className={styles.card}>
      <div className={styles.between}>
        <h2>유입 경로별 방문과 행동</h2>
        <button type="button" onClick={() => downloadCsv(trafficCsv(data), 'shuttle-traffic-' + report.from + '-' + report.to)}>
          유입 경로별 일별 CSV
        </button>
      </div>
      <p>
        통계에 동의한 탭에서 첫 방문의 참조 사이트로 유입 경로를 추정합니다. 검색어와 주소는 저장하지 않습니다.
        참조 정보가 없으면 직접·출처 미확인에 포함합니다. 탭별 집계라 위의 브라우저 방문 수와 다를 수 있습니다.
      </p>
      <div className={styles.between}>
        <div className={styles.actions} role="group" aria-label="경로별 행동 집계 방식">
          {(Object.keys(trafficUnits) as TrafficUnit[]).map((key) => (
            <button type="button" key={key} aria-pressed={unit === key} onClick={() => setUnit(key)}>{trafficUnits[key]}</button>
          ))}
        </div>
        <small>
          {unit === 'reached' && '행동마다 한 방문에 한 번씩 집계'}
          {unit === 'events' && '같은 방문에서 반복한 행동도 집계'}
          {unit === 'steps' && '센터 상세에서 지도와 정류장 중 먼저 누른 곳만 이동으로 집계'}
        </small>
      </div>
      {!totals.all.visits && <p className={styles.empty}>이 기간에는 유입 경로별 방문 기록이 없습니다. 이전 통계에서 유입 경로를 복원할 수 없습니다.</p>}
      <TrafficTable title="유입 경로별 행동" heading="유입 경로" unit={unit}
        rows={[...sourceKeys.map((key): [string, TrafficCounts] => [trafficSources[key], totals[key]]), ['합계', totals.all]]} />
      <p>
        지도·정류장 이동은 센터 상세에서 해당 링크를 누른 경우입니다. 노선 조회는 지도나 정류장 화면에 실제 노선 결과가 나온 경우입니다.
        {unit === 'steps'
          ? '순서대로 진행한 방문만 집계합니다. 아래 단계별 방문 수에서 지도와 정류장 이동을 합산합니다.'
          : '다른 단계를 거치지 않고 바로 조회한 방문도 이 표에 포함됩니다.'}
      </p>
      <div className={styles.between}>
        <strong>순서대로 도달한 방문과 일별 기록</strong>
        <select aria-label="단계와 일별 기록의 유입 경로" value={source}
          onChange={(event) => setSource(event.target.value as typeof source)}>
          {Object.entries(sources).map(([key, name]) => <option value={key} key={key}>{name}</option>)}
        </select>
      </div>
      <ol className={styles.journey} aria-label={sources[source] + ' 순차 도달 방문 수'}>
        {steps.map((count, index) => (
          <li key={labels[index]}>
            <span>{labels[index]}</span>
            <strong>{number(count)}</strong>
            <small>{index === 0 ? '시작' : '직전 대비 ' + (count > steps[index - 1] ? '—' : percent(count, steps[index - 1]))}</small>
          </li>
        ))}
      </ol>
      <p>
        위 단계는 한 방문에서 앞 단계부터 순서대로 진행한 경우만 한 번씩 셉니다. 지도와 정류장을 모두 눌러도 이동은 한 번입니다.
        한국 날짜가 바뀌거나 조회·이동·제휴 클릭 없이 30분이 지나면 새 방문으로 셉니다.
      </p>
      <details className={styles.trafficDays}>
        <summary>일별 기록 · {sources[source]} · {trafficUnits[unit]}</summary>
        <TrafficTable title={sources[source] + ' 일별 행동'} heading="날짜" unit={unit}
          rows={Array.from(days, ([day, daily]) => [day, daily[source]])} />
      </details>
    </section>
    </>
  );
}

function Summary({ label, value, detail }: { label: string; value: string; detail: string }) {
  return (
    <div className={styles.kpi}>
      <span>{label}</span>
      <strong>{value}</strong>
      <small>{detail}</small>
    </div>
  );
}

function DailyChart({ report }: { report: Report }) {
  const [metric, setMetric] = useState<'visitors' | 'views' | 'clicks'>('visitors');
  const days = byDay(report);
  const maximum = Math.max(1, ...days.map((d) => d.stats[metric]));
  const [focused, setFocused] = useState(days.length - 1);
  return (
    <section className={styles.card}>
      <div className={styles.between}>
        <h2>일별 추이</h2>
        <select value={metric} onChange={(e) => setMetric(e.target.value as typeof metric)} aria-label="차트 항목">
          <option value="visitors">일 방문 브라우저</option>
          <option value="views">페이지 조회</option>
          <option value="clicks">제휴 클릭</option>
        </select>
      </div>
      <div className={styles.between}>
        <p>{days[focused].day}</p>
        <strong>{number(days[focused].stats[metric])}</strong>
      </div>
      <div className={styles.chart}>
        {days.map(({ day, stats }, index) => (
          <button
            type="button"
            key={day}
            aria-label={day + ' ' + number(stats[metric])}
            aria-pressed={focused === index}
            onClick={() => setFocused(index)}
            onMouseEnter={() => setFocused(index)}
            onFocus={() => setFocused(index)}
          >
            <span style={{ height: (stats[metric] * 100) / maximum + '%' }} />
          </button>
        ))}
      </div>
      <div className={styles.between}>
        <small>{report.from}</small>
        <small>{report.to}</small>
      </div>
    </section>
  );
}

function CenterRank({ centers, counts }: { centers: ShuttleData | null; counts: Record<string, number> }) {
  const [query, setQuery] = useState('');
  const ranked = Object.entries(counts)
    .map(([code, count]) => ({
      code,
      count,
      name: formatCenterName(centers?.[code]?.center.name || code, code),
    }))
    .sort((a, b) => b.count - a.count || a.code.localeCompare(b.code));
  const matches = ranked.filter(({ code, name }) => matchesCenterSearch([code, name], query));
  return (
    <section className={styles.card}>
      <div className={styles.between}>
        <h2>센터별 조회</h2>
        <span>{ranked.length}개 센터</span>
      </div>
      <input
        aria-label="센터명 또는 코드 검색"
        type="search"
        placeholder="센터명 또는 코드 검색"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      {matches.length ? (
        <ol className={styles.rank} tabIndex={0} aria-label="센터 조회 순위">
          {matches.map(({ name, code, count }) => (
            <li key={code}>
              <div className={styles.between}>
                <span>
                  {name} {name !== code && <small>{code}</small>}
                </span>
                <strong>{number(count)}회</strong>
              </div>
              <div>
                <i style={{ width: (100 * count) / ranked[0].count + '%' }} />
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <p className={styles.empty}>{query ? '일치하는 센터가 없습니다.' : '아직 센터 조회 기록이 없습니다.'}</p>
      )}
      <p>지도·정류장 안내에서 센터를 열거나 센터 상세 페이지를 볼 때 집계합니다.</p>
    </section>
  );
}

function PeriodComparison({ report }: { report: Report }) {
  const { previous } = report;
  const now = periodSummary(report.rows, report.income);
  const columns = [now, previous.stats];
  const metrics: [string, (s: typeof now) => string][] = [
    ['방문 수', (s) => (s.views ? number(s.sessions) + '회' : '—')],
    ['재방문 비율', (s) => percent(s.returning, s.visitors)],
    ['노선 비교 실행률', (s) => percent(s.compared, s.started)],
    ['제휴 총 클릭', (s) => number(s.clicks) + '회'],
    ['제휴 최초 클릭률', firstClickRate],
    ['구매 전환율', (s) => percent(s.purchases, s.reportClicks)],
    ['제휴 수수료', (s) => won(s.partners)],
    [
      '방문 1천 회당 수수료',
      (s) => (s.perThousand === null ? '—' : won(s.perThousand) + ' · ' + s.pairedDays + '일'),
    ],
  ];
  return (
    <section className={styles.card}>
      <h2>직전 기간과 비교</h2>
      <div className={styles.scroll} tabIndex={0} role="region" aria-label="선택 기간과 직전 기간 비교표">
        <table className={styles.periodTable}>
          <thead>
            <tr>
              <th>항목</th>
              <th>
                선택 기간
                <br />
                <time>{report.from}</time> ~ <time>{report.to}</time>
              </th>
              <th>
                직전 기간
                <br />
                <time>{previous.from}</time> ~ <time>{previous.to}</time>
              </th>
            </tr>
          </thead>
          <tbody>
            {metrics.map(([name, format]) => (
              <tr key={name}>
                <th scope="row">{name}</th>
                {columns.map((s, i) => (
                  <td key={i}>{format(s)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>
        최초 클릭률은 추천과 전체 목록을 구분한 기록만 사용합니다. 비율을 계산할 수 없는 항목은 —로 표시합니다.
        수수료와 구매 전환율은 수익 기록에 입력한 실적을
        사용합니다. 방문 1천 회당 수수료 옆에는 방문 수와 수수료가 모두 있는 날짜 수를 표시합니다.
      </p>
    </section>
  );
}

export function Overview({ report, centers, children }: { report: Report; centers: ShuttleData | null; children?: ReactNode }) {
  const s = summarize(report.rows, report.income);
  return (
    <>
      <div className={styles.between}>
        <p>통계에 동의한 브라우저만 집계합니다. 같은 브라우저도 날짜가 바뀌면 다시 셉니다.</p>
        <button type="button" onClick={() => download(report)}>
          일별 CSV 내려받기
        </button>
      </div>
      {!report.rows.length && (
        <p className={styles.empty}>이 기간에 집계된 이용 기록이 없습니다. 첫 방문 집계 후 새로고침해 주세요.</p>
      )}
      <div className={styles.kpis}>
        <Summary
          label="일 방문 브라우저 합계"
          value={number(s.visitors)}
          detail={'방문 ' + number(s.sessions) + '회 · 30분 기준'}
        />
        <Summary
          label="재방문 비율"
          value={percent(s.returning, s.visitors)}
          detail={'이전 30일 내 방문 ' + number(s.returning) + '건'}
        />
        <Summary
          label="페이지 조회"
          value={number(s.views) + '회'}
          detail={'센터 조회 ' + number(Object.values(s.centers).reduce((a, b) => a + b, 0)) + '회'}
        />
        <Summary
          label="노선 비교 실행률"
          value={percent(s.compared, s.started)}
          detail={'첫 담기 ' + number(s.started) + ' · 비교 ' + number(s.compared)}
        />
      </div>
      <div className={styles.columns}>
        <DailyChart report={report} />
        <CenterRank counts={s.centers} centers={centers} />
      </div>
      {children}
      <PeriodComparison report={report} />
    </>
  );
}

export function AffiliateBreakdown({ report }: { report: Report }) {
  const s = summarize(report.rows, report.income);
  const [placement, setPlacement] = useState('');
  const byProduct = placement
    ? summarize(report.rows.filter((row) => row.key.startsWith(placement + ':')), []).offers
    : s.offers;
  const offers = report.settings.offers.filter(
    (item) => s.offers[item.id] || (report.settings.enabled && item.enabled),
  );
  return (
    <>
      <section className={styles.card}>
        <div className={styles.between}>
          <h2>출근 가방 성과</h2>
          <p>
            노출 {number(s.impressions)} · 총 클릭 {number(s.clicks)} · 전체 보기 {number(s.catalogOpens)}회
          </p>
        </div>
        <div className={styles.scroll} tabIndex={0} role="region" aria-label="추천과 전체 목록의 성과 비교">
          <table>
            <thead>
              <tr>
                <th>위치</th>
                <th>노출</th>
                <th>총 클릭</th>
                <th>최초 클릭</th>
                <th>최초 클릭률</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(s.placements).map(([key, counts]) => (
                <tr key={key}>
                  <th scope="row">{placements[key as keyof typeof placements]}</th>
                  <td>{number(counts.impressions)}</td>
                  <td>{number(counts.clicks)}</td>
                  <td>{number(counts.firstClicks)}</td>
                  <td>{firstClickRate(counts)}</td>
                </tr>
              ))}
              {(s.measuredImpressions < s.impressions || s.clicks > s.placements.featured.clicks + s.placements.catalog.clicks) && (
                <tr>
                  <th scope="row">이전 기록</th>
                  <td>{number(s.impressions - s.measuredImpressions)}</td>
                  <td>{number(s.clicks - s.placements.featured.clicks - s.placements.catalog.clicks)}</td>
                  <td>—</td>
                  <td>—</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <p>
          한 화면에서 같은 상품이 절반 이상 보이면 추천과 전체 목록에서 각각 한 번씩 노출로 셉니다.
          최초 클릭률은 이 중 한 번이라도 클릭한 노출의 비율입니다. 반복 클릭과 노출 전 클릭은 총 클릭에만 포함합니다.
          위치를 구분하기 전 기록은 최초 클릭률에서 제외합니다.
        </p>
        <div className={styles.between}>
          <strong>품목별 성과</strong>
          <select aria-label="품목별 노출 위치" value={placement} onChange={(event) => setPlacement(event.target.value)}>
            <option value="">모든 위치와 이전 기록</option>
            {Object.entries(placements).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </div>
        <div className={styles.scroll} tabIndex={0} role="region" aria-label="품목별 노출과 클릭">
          <table>
            <thead>
              <tr>
                <th>품목</th>
                <th>노출</th>
                <th>총 클릭</th>
                <th>최초 클릭</th>
                <th>최초 클릭률</th>
              </tr>
            </thead>
            <tbody>
              {offers.map((offer) => {
                const counts = byProduct[offer.id];
                return (
                  <tr key={offer.id}>
                    <th scope="row">{offer.title || products[offer.id]}</th>
                    <td>{number(counts?.impressions ?? 0)}</td>
                    <td>{number(counts?.clicks ?? 0)}</td>
                    <td>{counts?.measuredImpressions ? number(counts.firstClicks) : '—'}</td>
                    <td>{counts ? firstClickRate(counts) : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p>
          같은 품목의 링크를 교체해도 이전 집계는 유지됩니다.
        </p>
      </section>
    </>
  );
}

const labels = {
  clicks: '파트너스 클릭 수',
  orders: '인정 구매 건수',
  partners: '제휴 수수료(원)',
  adsense: '애드센스 수익(원)',
  sponsorship: '협찬비(원)',
  redemptions: '쿠폰 사용 건수',
};
const fields = Object.keys(labels) as Array<keyof typeof labels>;

type RevenueProps = {
  report: Report;
  edited: () => void;
  dirty: boolean;
  saving: boolean;
  status: ReactNode;
  leave: () => boolean;
  save: (income: Income, revision: number) => void;
};

export function Revenue({ report, edited, dirty, saving, status, save, leave }: RevenueProps) {
  const [day, setDay] = useState(report.to);
  const entry = report.income.find((d) => d.date === day);
  const recorded = report.income.filter((d) => fields.some((k) => d[k] !== null));
  const partners = recorded.filter((d) => d.partners !== null);
  const ads = recorded.filter((d) => d.adsense !== null);
  const paired = recorded.filter((d) => d.clicks !== null && d.orders !== null);
  const totals = summarize([], recorded);
  const verified = summarize([], paired);
  const sponsored = recorded.filter((d) => d.sponsorship !== null);
  const { perThousand: rpm } = periodSummary(report.rows, recorded);
  const [empty, setEmpty] = useState(false);
  function editDate(date: string) {
    if (!date || date < report.from || date > report.to || saving || date === day) return;
    if (!leave()) return;
    setEmpty(false);
    setDay(date);
  }
  function submit(data: FormData) {
    const income: Income = {
      date: day,
      clicks: null,
      orders: null,
      partners: null,
      adsense: null,
      sponsorship: null,
      redemptions: null,
    };
    for (const field of fields) {
      const value = data.get(field);
      if (value !== '' && value !== null) income[field] = Number(value);
    }
    if (fields.every((field) => income[field] === null)) {
      if (!recorded.some((item) => item.date === day)) {
        setEmpty(true);
        return;
      }
      if (!confirm(day + ' 실적을 미입력 상태로 되돌릴까요?')) return;
    }
    save(income, entry?.revision ?? 0);
  }

  return (
    <>
      <div className={styles.between}>
        <p>직접 입력한 일별 실적만 합산합니다. 미입력 날짜와 실제 0원을 구분합니다.</p>
        <button type="button" onClick={() => download(report)}>
          일별 CSV 내려받기
        </button>
      </div>
      <div className={styles.kpis}>
        <Summary
          label="입력 수익 합계"
          value={won(partners.length || ads.length || sponsored.length ? totals.total : null)}
          detail={'제휴 ' + partners.length + '일 · 광고 ' + ads.length + '일 · 협찬 ' + sponsored.length + '일'}
        />
        <Summary
          label="제휴 수수료"
          value={won(partners.length ? totals.partners : null)}
          detail={'방문 1천 회당 ' + (rpm === null ? '—' : won(rpm))}
        />
        <Summary
          label="구매 전환율"
          value={percent(verified.orders, verified.reportClicks)}
          detail={
            paired.length
              ? '인정 구매 ' + number(verified.orders) + ' · 클릭 ' + number(verified.reportClicks)
              : '클릭과 구매 수를 함께 입력하세요'
          }
        />
        <Summary
          label="애드센스"
          value={won(ads.length ? totals.adsense : null)}
          detail={'협찬비 ' + won(sponsored.length ? totals.sponsorship : null)}
        />
      </div>
      <section className={styles.card}>
        <div className={styles.between}>
          <h2>일별 실적 입력</h2>
          <div className={styles.actions}>
            <a href="https://partners.coupang.com/" target="_blank" rel="noreferrer">
              쿠팡 파트너스 ↗
            </a>
            <a href="https://adsense.google.com/" target="_blank" rel="noreferrer">
              애드센스 ↗
            </a>
          </div>
        </div>
        <p>
          각 서비스에서 셔틀맵에 해당하는 하루 실적을 옮겨 적으세요. 월 정액 협찬비는 받은 날 한 번만 입력하세요.
          같은 날짜에 다시 저장하면 기존 값을 수정합니다.
        </p>
        <form
          key={day + '-' + (entry?.revision ?? 0)}
          onSubmit={(e) => {
            e.preventDefault();
            submit(new FormData(e.currentTarget));
          }}
        >
          <fieldset disabled={saving} className={styles.fields + ' ' + styles.revenueFields}>
            <label>
              기준일
              <select value={day} onChange={(e) => editDate(e.target.value)}>
                {byDay(report)
                  .reverse()
                  .map((item) => (
                    <option key={item.day} value={item.day}>
                      {item.day}
                    </option>
                  ))}
              </select>
            </label>
            {fields.map((field) => (
              <label key={field}>
                {labels[field]}
                <input
                  name={field}
                  type="number"
                  inputMode="numeric"
                  placeholder="미입력"
                  min="0"
                  max="9999999999"
                  step="1"
                  defaultValue={entry?.[field] ?? ''}
                  onChange={() => {
                    setEmpty(false);
                    edited();
                  }}
                />
              </label>
            ))}
          </fieldset>
          <div className={styles.between}>
            {status ??
              (empty ? (
                <p role="alert" className={styles.error}>
                  한 항목 이상 입력해 주세요. 실적이 없으면 0을 입력하세요.
                </p>
              ) : (
                <p>
                  {recorded.some((item) => item.date === day)
                    ? '이미 입력한 날짜입니다. 수정할 수 있습니다.'
                    : '확인하지 않은 항목은 빈칸으로 남겨 두세요.'}
                </p>
              ))}
            <button className={styles.primary} type="submit" disabled={saving || !dirty}>
              {saving ? '저장 중…' : '실적 저장'}
            </button>
          </div>
        </form>
      </section>
      <section className={styles.card}>
        <h2>입력 내역</h2>
        {!recorded.length ? (
          <p className={styles.empty}>선택한 기간에 입력한 실적이 없습니다.</p>
        ) : (
          <div className={styles.scroll} tabIndex={0} role="region" aria-label="날짜별 수익 기록">
            <table>
              <thead>
                <tr>
                  <th>날짜 · 수정</th>
                  <th>클릭</th>
                  <th>구매</th>
                  <th>제휴 수수료</th>
                  <th>애드센스</th>
                  <th>협찬비</th>
                  <th>쿠폰 사용</th>
                </tr>
              </thead>
              <tbody>
                {recorded.map((d: DailyIncome) => (
                  <tr key={d.date}>
                    <td>
                      <button type="button" onClick={() => editDate(d.date)}>
                        {d.date}
                      </button>
                    </td>
                    <td>{d.clicks ?? '—'}</td>
                    <td>{d.orders ?? '—'}</td>
                    <td>{won(d.partners)}</td>
                    <td>{won(d.adsense)}</td>
                    <td>{won(d.sponsorship)}</td>
                    <td>{d.redemptions ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p>
          구매 전환율은 파트너스 클릭 수와 인정 구매 건수가 모두 있는 날만 계산합니다. 방문 1천 회당 수수료는
          수수료와 방문 수가 모두 있는 날의 방문 횟수로 계산합니다. 동의하지 않은 방문은 빠져 실제보다 높을 수
          있습니다.
        </p>
      </section>
    </>
  );
}
