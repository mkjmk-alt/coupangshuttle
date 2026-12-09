'use client';

import { useState } from 'react';
import styles from './contact.module.css';

const template = [
  '센터명·코드:',
  '근무조:',
  '노선명:',
  '정류장명:',
  '변경 전:',
  '변경 후:',
  '확인 날짜:',
  '근거 자료(공식 공지·현장 안내 등):',
].join('\n');

export default function ReportTemplate() {
  const [message, setMessage] = useState('');

  async function copyTemplate() {
    try {
      await navigator.clipboard.writeText(template);
      setMessage('양식을 복사했습니다.');
    } catch {
      setMessage('복사 권한을 확인하거나 위 양식을 직접 선택해 복사해 주세요.');
    }
  }

  return (
    <div className={styles.template}>
      <pre>{template}</pre>
      <div>
        <button type="button" onClick={copyTemplate}>제보 양식 복사</button>
        <span role="status">{message}</span>
      </div>
    </div>
  );
}
