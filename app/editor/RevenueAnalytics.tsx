'use client';

import { useState } from 'react';
import type { Report } from '@/utils/insights';
import { revenueAnalytics, type RevenueSource } from '@/utils/revenueAnalytics';
import panel from './insights.module.css';
import styles from './revenueAnalytics.module.css';

const labels: Record<RevenueSource, string> = {
  partners: '제휴 수수료',
  adsense: '애드센스',
  sponsorship: '협찬비',
};
const number = (value: number) => value.toLocaleString('ko-KR');
const won = (value: number | null) => value === null ? '미입력' : number(value) + '원';
const percent = (rate: number | null) => rate === null ? '—' : (rate * 100).toFixed(1) + '%';

export default function RevenueAnalytics({ report }: { report: Report }) {
  const [source, setSource] = useState('all');
  const data = revenueAnalytics(report);
  const { channels, total, periodDays, recordedDays, ads, affiliate, purchases } = data;
  const matched = channels.find(({ field }) => field === source)?.matched ?? data.matched;
  const hasAds = ads.requested + ads.filled + ads.unfilled + ads.error > 0;
  return (
    <div className={styles.grid}>
      <section className={panel.card}>
        <div className={panel.between}>
          <h2>입력 수익 합계</h2>
          <small>{periodDays}일 중 {recordedDays}일 입력</small>
        </div>
        {total === null ? (
          <p className={panel.empty}>‘수익 기록’에 제휴 수수료, 애드센스 수익 또는 협찬비를 입력하면 합계를 볼 수 있습니다.</p>
        ) : (
          <>
            <strong className={styles.amount}>{won(total)}</strong>
            {total > 0 && (
              <div className={styles.bar} aria-hidden="true">
                {channels.map(({ field, total: amount }) => (
                  <span key={field} data-channel={field} style={{ flexGrow: amount ?? 0 }} />
                ))}
              </div>
            )}
            <dl className={styles.list}>
              {channels.map(({ field, total: amount, days }) => (
                <div key={field}>
                  <dt><i data-channel={field} />{labels[field]} <small>{days}일</small></dt>
                  <dd>{won(amount)}</dd>
                </div>
              ))}
            </dl>
            <p>‘수익 기록’에 직접 입력한 금액만 합산합니다. 미입력과 0원을 구분합니다.</p>
          </>
        )}
      </section>

      <section className={panel.card}>
        <div className={panel.between}>
          <h2>방문 1,000회당 수익</h2>
          <select aria-label="방문 1,000회당 수익의 수익원" value={source}
            onChange={(event) => setSource(event.target.value)}>
            <option value="all">입력한 수익원 전체</option>
            {channels.map(({ field }) => <option key={field} value={field}>{labels[field]}</option>)}
          </select>
        </div>
        <div className={styles.matched} aria-live="polite">
          {matched.perThousand === null ? (
            <p>방문과 선택한 수익원의 금액을 함께 확인할 수 있는 날이 없습니다.</p>
          ) : (
            <>
              <strong className={styles.amount}>{won(matched.perThousand)}</strong>
              <p>수익 {won(matched.amount)} · 방문 {number(matched.sessions)}회</p>
            </>
          )}
          <small>계산에 포함된 날짜 {matched.days}일 / {periodDays}일</small>
        </div>
        <p>
          {source === 'all'
            ? '전체는 이 기간에 한 번이라도 입력한 수익원의 금액이 모두 있는 날만 사용합니다. '
            : '선택한 수익원의 금액을 입력한 날만 사용합니다. '}
          통계에 동의한 방문이 있는 날만 계산하므로 실제보다 높게 나올 수 있습니다.
        </p>
      </section>

      <section className={panel.card}>
        <h2>제휴 클릭과 구매 전환</h2>
        <div className={styles.rate}>
          <span>사이트 최초 클릭률</span>
          <strong>{percent(affiliate.rate)}</strong>
          <small>
            {affiliate.impressions || affiliate.firstClicks
              ? '위치별 노출 ' + number(affiliate.impressions) + '회 · 최초 클릭 ' + number(affiliate.firstClicks) + '회'
              : '노출 위치를 구분한 제휴 기록이 없습니다.'}
          </small>
        </div>
        <div className={styles.rate}>
          <span>파트너스 구매 전환율</span>
          <strong>{percent(purchases.rate)}</strong>
          <small>
            {purchases.days
              ? '보고서 클릭 ' + number(purchases.clicks) + '회 · 인정 구매 ' + number(purchases.orders) + '건 · ' + purchases.days + '일'
              : '‘수익 기록’에 파트너스 클릭 수와 인정 구매 건수를 함께 입력하세요.'}
          </small>
        </div>
        <p>구매 전환율은 두 실적을 모두 입력한 날의 인정 구매 건수를 파트너스 클릭 수로 나눈 값입니다. 기준 건수가 없거나 100%를 넘으면 —로 표시합니다.</p>
      </section>

      <section className={panel.card}>
        <div className={panel.between}>
          <h2>광고 표시 현황</h2>
          <small>사이트 집계</small>
        </div>
        {!hasAds ? (
          <p className={panel.empty}>이 기간에 수집한 광고 요청이나 응답이 없습니다.</p>
        ) : (
          <>
            <div className={styles.rate}>
              <span>응답 중 표시 비율</span>
              <strong>{percent(ads.rate)}</strong>
              <small>광고 표시와 광고 없음으로 응답한 {number(ads.filled + ads.unfilled)}건 기준</small>
            </div>
            <dl className={styles.counts}>
              <div><dt>광고 요청</dt><dd>{number(ads.requested)}건</dd></div>
              <div><dt>표시 응답</dt><dd>{number(ads.filled)}건</dd></div>
              <div><dt>광고 없음</dt><dd>{number(ads.unfilled)}건</dd></div>
              <div><dt>로드 오류</dt><dd>{number(ads.error)}건</dd></div>
            </dl>
          </>
        )}
        <p>광고와 통계에 모두 동의한 브라우저의 기록입니다. 오류는 요청 전에도 발생할 수 있습니다. 실제 정산 금액은 애드센스 보고서에서 확인하세요.</p>
      </section>
    </div>
  );
}
