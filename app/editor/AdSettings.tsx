import { SITE_HOST } from '@/utils/siteUrl';
import { useEffect, useState, type ReactNode } from 'react';
import { Bag } from '@/components/CoupangBanner';
import { useOfferFilter } from '@/components/OfferFilter';
import { approvals, products, PUBLISHER, summarize, type Report, type Settings } from '@/utils/insights';
import styles from './insights.module.css';
import { SponsorSettings, SurveySettings } from './PilotSettings';
import type { ShuttleData } from './types';

type Change = (patch: Partial<Settings>) => void;

function ProductSettings({ settings, change }: { settings: Settings; change: Change }) {
  const [shift, setShift] = useState('주간조');
  const filter = useOfferFilter(settings.offers, '관리 상품');
  return (
    <>
      <div className={styles.card}>
        <div className={styles.between}>
          <div>
            <h2>오늘의 출근 가방</h2>
            <p>
              조회 전에는 목록을 접고, 조회 후에는 시간표 아래에 한입 간식과 안전화를 우선해 추천 상품을
              최대 2개 표시합니다. 날짜와 근무조에 따라 추천 상품을 바꾸고 전체 보기에서는 계절과 근무조에 따라
              상품 순서를 조정합니다.
            </p>
          </div>
          <label className={styles.toggle}>
            <input
              type="checkbox"
              checked={settings.enabled}
              onChange={(e) => change({ enabled: e.target.checked })}
            />
            추천 영역 표시
          </label>
        </div>
        <div className={styles.between}>
          <strong>미리보기</strong>
          <select aria-label="근무조 미리보기" value={shift} onChange={(e) => setShift(e.target.value)}>
            <option>주간조</option>
            <option>야간조</option>
          </select>
        </div>
        {settings.enabled && settings.offers.some((o) => o.enabled && o.url) ? (
          <Bag offers={settings.offers} shift={shift} preview />
        ) : (
          <p className={styles.empty}>표시할 상품이 없습니다.</p>
        )}
      </div>
      <div className={styles.card}>
        <h2>제휴 상품 관리</h2>
        <p>
          쿠팡 파트너스에서 발급한 짧은 링크를 품목별로 붙여 넣으세요. 꺼 둔 품목의 설정은 유지됩니다. 자유 품목에
          보관한 기존 링크는 연결되는 상품을 확인한 뒤 켜세요.
        </p>
        {filter.controls}
        <div className={styles.products}>
          {settings.offers.map((offer) => {
            const update = (patch: Partial<typeof offer>) =>
              change({
                offers: settings.offers.map((item) => (item.id === offer.id ? { ...item, ...patch } : item)),
              });
            const tag = products[offer.id];
            return (
              <div
                key={offer.id}
                className={styles.product}
                hidden={!filter.filtered.includes(offer)}
                onInvalidCapture={() => filter.clear()}
              >
                <label className={styles.toggle}>
                  <input
                    type="checkbox"
                    aria-label={tag + ' 표시'}
                    checked={offer.enabled}
                    onChange={(e) => update({ enabled: e.target.checked })}
                  />
                  {tag}
                </label>
                <div className={styles.fields}>
                  <label>
                    상품 이름
                    <input
                      aria-label={tag + ' 상품 이름'}
                      required
                      maxLength={24}
                      value={offer.title}
                      onChange={(e) => update({ title: e.target.value })}
                    />
                  </label>
                  <label>
                    한 줄 설명
                    <input
                      aria-label={tag + ' 한 줄 설명'}
                      required
                      maxLength={56}
                      value={offer.description}
                      onChange={(e) => update({ description: e.target.value })}
                    />
                  </label>
                  <label>
                    제휴 링크
                    <input
                      type="url"
                      aria-label={tag + ' 제휴 링크'}
                      required={offer.enabled}
                      autoComplete="off"
                      placeholder="https://link.coupang.com/a/…"
                      value={offer.url}
                      maxLength={160}
                      onChange={(e) => update({ url: e.target.value })}
                    />
                  </label>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}

function AdSettings({ settings, report, change }: { settings: Settings; report: Report; change: Change }) {
  const [txt, setTxt] = useState('확인 중');
  const [meta, setMeta] = useState('확인 중');
  const { ad } = summarize(report.rows, []);
  useEffect(() => {
    const controller = new AbortController();
    const publisher = document.querySelector<HTMLMetaElement>('meta[name="google-adsense-account"]');
    const check = async () => {
      setMeta(publisher?.content === PUBLISHER ? '일치' : '확인 필요');
      try {
        const response = await fetch('/ads.txt', { cache: 'no-store', signal: controller.signal });
        const lines = (await response.text()).split('\n');
        const valid =
          response.ok &&
          lines.some((line) => {
            const [host, id, type] = line.split(',').map((part) => part.trim());
            return host === 'google.com' && id === PUBLISHER.slice(3) && type === 'DIRECT';
          });
        if (!controller.signal.aborted) setTxt(valid ? '일치' : '확인 필요');
      } catch {
        if (!controller.signal.aborted) setTxt('조회 실패');
      }
    };
    void check();
    return () => controller.abort();
  }, []);
  return (
    <>
      <section className={styles.card}>
        <div className={styles.between}>
          <h2>광고 게재 점검</h2>
          <a
            href={`https://adsense.google.com/adsense/u/0/${PUBLISHER.slice(3)}/sites/list`}
            target="_blank"
            rel="noreferrer"
          >
            Google에서 승인 상태 확인 ↗
          </a>
        </div>
        <p>
          사이트 목록에서 {SITE_HOST}의 상태를 확인한 뒤 아래에 기록하세요. 게시자 코드 일치만으로
          승인 여부를 알 수 없습니다.
        </p>
        <div className={styles.facts}>
          <div>
            <span>게시자 메타 태그</span>
            <strong>{meta}</strong>
          </div>
          <div>
            <span>ads.txt 게시자 ID</span>
            <strong>{txt}</strong>
          </div>
          <div>
            <span>저장된 승인 상태 · 수동</span>
            <strong>{approvals[report.settings.approval]}</strong>
          </div>
          <div>
            <span>수동 광고 단위</span>
            <strong>{report.settings.adsense ? '사용 중' : '꺼짐'}</strong>
          </div>
        </div>
        <div className={styles.fields}>
          <label>
            Google 사이트 승인 상태
            <select
              value={settings.approval}
              onChange={(e) =>
                change({
                  approval: e.target.value as Settings['approval'],
                  adsense: e.target.value === 'ready' && settings.adsense,
                })
              }
            >
              {Object.entries(approvals).map(([key, title]) => (
                <option key={key} value={key}>
                  {title}
                </option>
              ))}
            </select>
          </label>
          <label>
            반응형 광고 단위 ID
            <input
              inputMode="numeric"
              autoComplete="off"
              placeholder="숫자 10자리"
              value={settings.slot}
              pattern="[0-9]{10}"
              maxLength={10}
              required={settings.adsense}
              onChange={(e) => change({ slot: e.target.value.trim() })}
            />
          </label>
        </div>
        <label className={styles.toggle}>
          <input
            type="checkbox"
            checked={settings.adsense}
            disabled={settings.approval !== 'ready'}
            onChange={(e) => change({ adsense: e.target.checked })}
          />
          이용 가이드 하단 광고 한 자리 켜기
        </label>
        <p>
          준비됨으로 기록한 뒤 광고 쿠키에 동의한 이용자에게만 요청합니다. 자동 광고와 동의 관리 설정은 Google
          계정에서 별도로 확인하세요.
        </p>
      </section>
      <section className={styles.card}>
        <h2>브라우저에서 확인한 광고 상태</h2>
        <div className={styles.facts}>
          {[
            ['광고 요청', 'requested'],
            ['광고 표시 응답', 'filled'],
            ['광고 없음', 'unfilled'],
            ['로드 오류', 'error'],
          ].map(([name, key]) => (
            <div key={key}>
              <span>{name}</span>
              <strong>{(ad[key] ?? 0).toLocaleString('ko-KR')}건</strong>
            </div>
          ))}
        </div>
        <p>
          광고와 통계에 모두 동의한 브라우저의 응답을 집계합니다. Google의 유효 노출 수와 다를 수 있습니다. 광고
          클릭은 수집하지 않습니다.
        </p>
      </section>
    </>
  );
}

export function CampaignForm({
  report,
  section,
  centers,
  edited,
  dirty,
  saving,
  status,
  save,
}: {
  report: Report;
  section: '상품 추천' | '애드센스' | '지역 협찬' | '알림 설문';
  centers: ShuttleData | null;
  edited: () => void;
  dirty: boolean;
  saving: boolean;
  status: ReactNode;
  save: (settings: Settings) => void;
}) {
  const [settings, setSettings] = useState(report.settings);
  function change(patch: Partial<Settings>) {
    setSettings((prev) => ({ ...prev, ...patch }));
    edited();
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save(settings);
      }}
    >
      <fieldset disabled={saving} className={styles.stack}>
        {section === '상품 추천' && <ProductSettings settings={settings} change={change} />}
        {section === '애드센스' && <AdSettings settings={settings} report={report} change={change} />}
        {section === '지역 협찬' && (
          <SponsorSettings settings={settings} report={report} centers={centers} change={change} />
        )}
        {section === '알림 설문' && <SurveySettings settings={settings} report={report} change={change} />}
      </fieldset>
      {(dirty || status) && (
        <div className={styles.save}>
          {status ?? <p>저장하면 공개 페이지에 반영됩니다.</p>}
          {dirty && (
            <button className={styles.primary} type="submit" disabled={saving}>
              {saving ? '저장 중…' : '설정 저장'}
            </button>
          )}
        </div>
      )}
    </form>
  );
}
