'use client';

import { useState } from 'react';
import { productInfo, type Offer } from '@/utils/insights';
import styles from './CoupangBanner.module.css';

export function useOfferFilter(offers: Offer[], label: string) {
  const [group, setGroup] = useState('');
  const [query, setQuery] = useState('');
  const normalize = (s: string) => s.toLowerCase().replace(/[\s-]/g, '');
  const term = normalize(query);
  const groups = Array.from(new Set(offers.map((o) => productInfo[o.id].group)));
  const filtered = offers.filter((item) => {
    const info = productInfo[item.id];
    return (
      (!group || info.group === group) &&
      (!term || normalize([item.title, item.description, info.label, info.group].join(' ')).includes(term))
    );
  });
  function selectGroup(value: string) {
    setGroup(value);
    setQuery('');
  }
  function clear() {
    selectGroup('');
  }
  const controls = (
    <div className={styles.filters}>
      <div className={styles.tools}>
        <input
          aria-label={label + ' 검색'}
          type="search"
          value={query}
          placeholder="상품명이나 특징으로 검색"
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.preventDefault();
          }}
          onChange={(e) => setQuery(e.target.value)}
        />
        <span role="status">{filtered.length}개 상품</span>
        {(query || group) && (
          <button type="button" onClick={clear}>
            초기화
          </button>
        )}
      </div>
      <div role="group" className={styles.groups} aria-label={label + ' 분류'}>
        {['', ...groups].map((g) => (
          <button type="button" key={g} aria-pressed={group === g} onClick={() => setGroup(g)}>
            {g || '전체'}
          </button>
        ))}
      </div>
      {!filtered.length && <p>일치하는 상품이 없습니다. 다른 검색어나 분류를 선택해 주세요.</p>}
    </div>
  );
  return { filtered, controls, clear, groups, selectGroup };
}
