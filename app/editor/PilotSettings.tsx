import {
  activeSponsor,
  surveyOptions,
  surveyQuestion,
  summarize,
  type Report,
  type Settings,
  type Sponsor,
} from '@/utils/insights';
import { formatCenterName } from '@/utils/centerDisplay';
import type { ShuttleData } from './types';
import styles from './insights.module.css';

export type CampaignProps = { settings: Settings; change: (patch: Partial<Settings>) => void; report: Report };

export function SponsorSettings({
  settings,
  change,
  report,
  centers,
}: CampaignProps & { centers: ShuttleData | null }) {
  const sponsor = settings.sponsor;
  const saved = report.settings.sponsor;
  const update = (patch: Partial<Sponsor>) => change({ sponsor: { ...sponsor, ...patch } });
  const stats = summarize(report.rows, report.income);
  const options = Object.entries(centers ?? {})
    .map(([code, fc]) => ({ code, label: formatCenterName(fc.center.name || code, code) }))
    .sort((a, b) => a.label.localeCompare(b.label, 'ko-KR', { numeric: true }));
  const totalViews = Object.values(stats.coupons).reduce((a, b) => a + b, 0);
  return (
    <>
      <section className={styles.card}>
        <div className={styles.between}>
          <h2>센터 주변 매장 쿠폰</h2>
          <label className={styles.toggle}>
            <input
              type="checkbox"
              checked={sponsor.enabled}
              onChange={(e) => update({ enabled: e.target.checked })}
            />
            지역 협찬 표시
          </label>
        </div>
        <p>
          제휴가 확정된 매장 한 곳을 등록하세요. 지정한 기간에 해당 센터의 단일 노선 시간표 아래에 표시합니다.
          기간은 한국 시각 기준으로 마지막 날을 포함합니다.
        </p>
        <div className={styles.fields}>
          <label>
            협찬 센터
            <select
              required={sponsor.enabled}
              value={sponsor.center}
              onChange={(e) => update({ center: e.target.value })}
            >
              <option value="">센터 선택</option>
              {!options.some((o) => o.code === sponsor.center) && sponsor.center && (
                <option value={sponsor.center}>{sponsor.center}</option>
              )}
              {options.map((o) => (
                <option key={o.code} value={o.code}>
                  {o.label} · {o.code}
                </option>
              ))}
            </select>
          </label>
          <label>
            매장명
            <input
              required={sponsor.enabled}
              maxLength={32}
              value={sponsor.name}
              onChange={(e) => update({ name: e.target.value })}
            />
          </label>
          <label>
            쿠폰 코드
            <input
              required={sponsor.enabled}
              maxLength={24}
              value={sponsor.code}
              onChange={(e) => update({ code: e.target.value })}
            />
          </label>
        </div>
        <div className={styles.fields}>
          <label>
            혜택과 이용 조건
            <input
              required={sponsor.enabled}
              maxLength={100}
              placeholder="위치, 운영 시간, 할인 조건을 입력하세요"
              value={sponsor.detail}
              onChange={(e) => update({ detail: e.target.value })}
            />
          </label>
        </div>
        <div className={styles.fields}>
          <label>
            시작일
            <input
              type="date"
              required={sponsor.enabled}
              min="2000-01-01"
              max={sponsor.to || '2099-12-31'}
              value={sponsor.from}
              onChange={(e) => update({ from: e.target.value })}
            />
          </label>
          <label>
            종료일
            <input
              type="date"
              required={sponsor.enabled}
              min={sponsor.from || '2000-01-01'}
              max="2099-12-31"
              value={sponsor.to}
              onChange={(e) => update({ to: e.target.value })}
            />
          </label>
        </div>
        <p>
          저장된 설정 ·{' '}
          {activeSponsor(saved) ? saved.center + '에 표시 중' : saved.enabled ? '표시 기간 외' : '꺼짐'} · 쿠폰
          코드는 공개됩니다. 매장과 공유할 공용 코드만 사용하세요.
        </p>
      </section>
      <section className={styles.card}>
        <h2>선택 기간 협찬 성과</h2>
        <div className={styles.facts}>
          <div>
            <span>전체 쿠폰 열람</span>
            <strong>{totalViews.toLocaleString('ko-KR')}회</strong>
          </div>
          <div>
            <span>선택 센터 열람</span>
            <strong>{sponsor.center ? (stats.coupons[sponsor.center] ?? 0) + '회' : '센터 선택'}</strong>
          </div>
          <div>
            <span>매장 사용 건수</span>
            <strong>
              {report.income.some((d) => d.redemptions !== null)
                ? stats.redemptions.toLocaleString('ko-KR') + '건'
                : '미입력'}
            </strong>
          </div>
          <div>
            <span>협찬 수익</span>
            <strong>
              {report.income.some((d) => d.sponsorship !== null)
                ? stats.sponsorship.toLocaleString('ko-KR') + '원'
                : '미입력'}
            </strong>
          </div>
        </div>
        <p>
          열람은 통계에 동의한 이용자가 코드를 펼친 횟수입니다. 매장에서 확인한 전체 사용 건수와 받은 협찬비는 수익
          기록에 입력하세요. 매장을 바꿔도 이전 기록이 유지됩니다.
        </p>
      </section>
    </>
  );
}

export function SurveySettings({ settings, change, report }: CampaignProps) {
  const { survey } = summarize(report.rows, []);
  const total = Object.values(survey).reduce((a, b) => a + b, 0);
  return (
    <section className={styles.card}>
      <div className={styles.between}>
        <h2>앱 알림 수요 조사</h2>
        <label className={styles.toggle}>
          <input
            type="checkbox"
            checked={settings.survey}
            onChange={(e) => change({ survey: e.target.checked })}
          />
          설문 표시
        </label>
      </div>
      <p>
        통계에 동의한 이용자에게 웹 노선 비교 결과와 이용 가이드에서 물어봅니다. 응답한 브라우저에서는 설문을
        숨깁니다. 결제나 알림 신청은 없습니다.
      </p>
      <strong>{surveyQuestion}</strong>
      <div className={styles.facts}>
        <div>
          <span>기간 내 전체 응답</span>
          <strong>{total.toLocaleString('ko-KR')}건</strong>
        </div>
        {Object.entries(surveyOptions).map(([id, label]) => {
          const n = survey[id] ?? 0;
          return (
            <div key={id}>
              <span>{label}</span>
              <strong>
                {n.toLocaleString('ko-KR')}건 {total ? '· ' + ((n * 100) / total).toFixed(1) + '%' : ''}
              </strong>
            </div>
          );
        })}
      </div>
      <p>
        기기 변경이나 저장 정보 삭제 후에는 중복 응답이 가능합니다. 이 결과는 실제 결제 전환율과 다를 수 있습니다.
      </p>
    </section>
  );
}
