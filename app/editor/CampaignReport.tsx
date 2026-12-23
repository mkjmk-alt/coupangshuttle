import { useRef, useState } from 'react';
import { QRCodeCanvas } from 'qrcode.react';
import type { Report } from '@/utils/insights';
import { SITE_URL } from '@/utils/siteUrl';
import { campaigns, campaignLabels, campaignReport, type Campaign } from '@/utils/campaigns';
import styles from './insights.module.css';

const url = (channel: Campaign) => SITE_URL + '/?via=' + channel;
const num = (n: number) => n.toLocaleString('ko-KR');
const rate = (n: number, total: number) => total && n <= total ? (100 * n / total).toFixed(1) + '%' : '—';

export default function CampaignReport({ report, download }: {
  report: Report; download: (rows: (string | number)[][], name: string) => void;
}) {
  const qr = useRef<HTMLCanvasElement>(null);
  const [notice, setNotice] = useState('');
  const totals = campaignReport(report.rows);
  const csv = () => download([
    ['시작일', '종료일', '홍보 링크', '탭 방문', '노선 조회', '노선 저장', '저장률', '제휴 클릭', '제휴 클릭률'],
    ...campaigns.map(channel => {
      const { entry, route, save, affiliate } = totals[channel];
      return [report.from, report.to, campaignLabels[channel], entry, route, save, rate(save, entry), affiliate, rate(affiliate, entry)];
    }),
  ], 'shuttle-links-' + report.from + '-' + report.to);
  async function copy(channel: Campaign) {
    try {
      await navigator.clipboard.writeText(url(channel));
      setNotice(campaignLabels[channel] + ' 링크를 복사했습니다.');
    } catch {
      setNotice('복사할 주소를 길게 누르거나 선택해 직접 복사하세요.');
    }
  }
  function saveQR() {
    if (!qr.current) return;
    const a = document.createElement('a');
    a.href = qr.current.toDataURL('image/png');
    a.download = 'shuttlemap-qr.png';
    a.click();
  }
  return <section aria-label="홍보 링크별 성과" className={styles.card}>
    <div className={styles.between}>
      <h2>홍보 링크별 성과</h2>
      <button type="button" onClick={csv}>홍보 링크 CSV</button>
    </div>
    <p>채널에 맞는 주소를 복사해 공유하세요. 인쇄물에는 QR 코드를 내려받아 쓸 수 있습니다.</p>
    <div className={styles.channels}>
      {campaigns.map(channel => {
        const { entry, route, save, affiliate } = totals[channel];
        return <article key={channel}>
          <div className={styles.between}>
            <h3>{campaignLabels[channel]}</h3><strong>{num(entry)}회 방문</strong>
          </div>
          <dl>
            <div><dt>노선 조회</dt><dd>{num(route)}회</dd></div>
            <div><dt>노선 저장</dt><dd>{num(save)}회 · {rate(save, entry)}</dd></div>
            <div><dt>제휴 클릭</dt><dd>{num(affiliate)}회 · {rate(affiliate, entry)}</dd></div>
          </dl>
          <code>{url(channel)}</code>
          <button type="button" aria-label={campaignLabels[channel] + ' 링크 복사'} onClick={() => copy(channel)}>링크 복사</button>
        </article>;
      })}
    </div>
    {notice && <p role="status">{notice}</p>}
    <details className={styles.trafficDays}>
      <summary>인쇄용 QR 코드</summary>
      <div className={styles.actions}>
        <QRCodeCanvas ref={qr} value={url('qr')} level="M" size={640} marginSize={4}
          style={{width:152,height:152}} title="셔틀맵 홈으로 연결되는 홍보용 QR 코드" />
        <button type="button" onClick={saveQR}>QR 이미지 저장</button>
      </div>
    </details>
    <small>통계에 동의하고 이 링크로 방문을 시작한 탭만 셉니다. 각 행동은 방문당 한 번, 저장은 노선 조회 후에만 셉니다.
      비율은 각 링크 방문 수 기준입니다. 제휴 클릭은 실제 구매와 다릅니다.</small>
  </section>;
}
