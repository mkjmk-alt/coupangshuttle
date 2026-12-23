'use client';

import { useState } from 'react';
import { findNewTimingIssue } from '@/utils/dataSummary';
import { planRestore, type RestoreEntry, type RestorePatch } from './restoreHistory';
import type { ShuttleData } from './types';
import styles from './restore.module.css';

type Props = {
  entry: RestoreEntry;
  entries: RestoreEntry[];
  data: ShuttleData;
  persistedData: ShuttleData | null;
  saving: boolean;
  onRestore: (patches: RestorePatch[]) => void;
};

export default function RestoreControls({ entry, entries, data, persistedData, saving, onRestore }: Props) {
  const [preview, setPreview] = useState(false);
  if (entry.action !== 'manual_save') return null;
  const { patches, reason } = planRestore(entry, entries, data, persistedData);
  if (reason) return <p className={styles.note}>{reason}</p>;
  return (
    <div className={styles.restore}>
      {!preview ? (
        <button type="button" onClick={() => setPreview(true)} disabled={saving}>복구 미리보기</button>
      ) : (
        <>
          <strong>이번 변경 직전으로 복구할까요?</strong>
          <ul>
            {patches.map(({ fc, shift, route, previousStops, stops }) => {
              const timing = findNewTimingIssue(stops, previousStops);
              return (
                <li key={JSON.stringify([fc, shift, route])}>
                  <strong>{fc} · {shift} · {route}</strong>
                  <p>정류장 {previousStops.length}개 → {stops.length}개</p>
                  {stops.length ? (
                    <details>
                      <summary>복구할 정류장과 시각 보기</summary>
                      <ol>
                        {stops.map(stop => (
                          <li key={stop.Order}>{stop.Order}. {stop.Name} · {stop.Time || '시각 미등록'}</li>
                        ))}
                      </ol>
                    </details>
                  ) : <p className={styles.warning}>저장하면 정류장이 모두 삭제되고 공개 목록에서 노선이 숨겨집니다.</p>}
                  {timing && <p className={styles.warning}>저장 전 {timing.index + 1}번 정류장의 시각을 확인하고 수정해 주세요.</p>}
                </li>
              );
            })}
          </ul>
          <p>편집기에만 적용됩니다. 복구 내용을 검토한 뒤 상단의 <strong>변경 사항 저장</strong>을 눌러야 배포됩니다.</p>
          <div className={styles.actions}>
            <button type="button" onClick={() => setPreview(false)}>취소</button>
            <button type="button" className={styles.apply} disabled={saving}
              onClick={() => { setPreview(false); onRestore(patches); }}>복구 내용 적용</button>
          </div>
        </>
      )}
    </div>
  );
}
