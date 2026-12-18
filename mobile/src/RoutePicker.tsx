import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import type { CenterCard, Selection, ShuttleIndex } from './types';
import { Icon } from './Icon';
import { displayName, matches } from './services/routeView.mjs';

export function Sheet({ title, onDismiss, children }: {
  title: string; onDismiss: () => void; children: ReactNode;
}) {
  const titleId = useId();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const sheet = ref.current!;
    sheet.showModal();
    const viewport = window.visualViewport;
    const fit = () => {
      if (!viewport) return;
      sheet.style.setProperty('--visible', `${viewport.height}px`);
      sheet.style.bottom = `${Math.max(0, innerHeight - viewport.height - viewport.offsetTop)}px`;
    };
    fit();
    viewport?.addEventListener('resize', fit);
    viewport?.addEventListener('scroll', fit);
    return () => {
      viewport?.removeEventListener('resize', fit);
      viewport?.removeEventListener('scroll', fit);
      sheet.close();
    };
  }, []);
  return <dialog ref={ref} className="sheet" aria-labelledby={titleId}
    onCancel={event => { event.preventDefault(); event.stopPropagation(); onDismiss(); }}
    onClick={event => { if (event.target === ref.current) onDismiss(); }}>
    <div className="sheet-body">
      <header><h2 id={titleId}>{title}</h2>
        <button aria-label="닫기" onClick={onDismiss}><Icon name="close" /></button>
      </header>
      {children}
    </div>
  </dialog>;
}

export function Search({ value, onChange, label }: { value: string; onChange: (value: string) => void; label: string }) {
  const input = useRef<HTMLInputElement>(null);
  return <div className="search">
    <Icon name="search" />
    <input ref={input} type="search" aria-label={label} placeholder={label} value={value} autoComplete="off"
      onChange={e => onChange(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') input.current?.blur(); }} />
    {value && <button aria-label="검색어 지우기" onClick={() => { onChange(''); input.current?.focus(); }}><Icon name="close" /></button>}
  </div>;
}

type Field = keyof Selection;
const titles = { centerCode: '물류센터 선택', shift: '근무조 선택', route: '노선 선택' };
type Choice = { id: string; label: string; detail?: string };

function choices(field: Field, index: ShuttleIndex | null, center: CenterCard | null, selected: Selection): Choice[] {
  if (field === 'centerCode') {
    return Object.entries(index?.centers ?? {}).map(([id, card]) => ({
      id, label: displayName(card.center?.name, id),
      detail: card.center?.address?.trim().replace(/\s+(?:None|null|undefined)$/i, '')
        .replace(/^(?:Address not available|None|null|undefined)$/i, '') || '주소 미등록',
    })).sort((a, b) => a.label.localeCompare(b.label, 'ko-KR', { numeric: true }));
  }
  const shifts = Object.entries(center?.shifts ?? {});
  if (field === 'shift') {
    return [{ id: '', label: '모든 근무조' }, ...shifts.map(([id, routes]) => ({
      id, label: id, detail: `노선 ${Object.keys(routes).length}개`,
    }))];
  }
  const routes = new Map<string, string[]>();
  for (const [shift, items] of shifts) {
    if (selected.shift && shift !== selected.shift) continue;
    for (const [name, stops] of Object.entries(items)) {
      const description = selected.shift ? `정류장 ${stops.length}곳` : shift;
      routes.set(name, [...(routes.get(name) ?? []), description]);
    }
  }
  return [{ id: '', label: '모든 노선' }, ...[...routes].map(([id, details]) => ({
    id, label: id, detail: details.join(' · '),
  })).sort((a, b) => a.label.localeCompare(b.label, 'ko-KR', { numeric: true }))];
}

export function RoutePicker({ index, center, selected, onSelect }: {
  index: ShuttleIndex | null; center: CenterCard | null; selected: Selection; onSelect: (value: Selection) => void;
}) {
  const [field, setField] = useState<Field | null>(null);
  const [query, setQuery] = useState('');
  const show = (next: Field) => { setQuery(''); setField(next); };
  const options = field ? choices(field, index, center, selected).filter(item =>
    matches(query, item.label, item.detail, item.id)) : [];
  const code = selected.centerCode;
  const stacked = selected.route.length > 12 || selected.shift.length > 9;
  const choose = (value: string) => {
    setField(null);
    if (!field || selected[field] === value) return;
    if (field === 'centerCode') onSelect({ centerCode: value, shift: '', route: '' });
    if (field === 'shift') onSelect({ ...selected, shift: value, route: '' });
    if (field === 'route') onSelect({ ...selected, route: value });
  };
  return <>
    <div className="chooser">
      <button className="center-choice" onClick={() => show('centerCode')} aria-haspopup="dialog" disabled={!index}>
        <span className="tile"><Icon name={code ? 'center' : 'search'} /></span>
        <span>
          <small>물류센터</small>
          <span className="center-identity">
            <strong>{code ? displayName(index?.centers[code]?.center?.name, code) : '센터명·코드·지역으로 찾기'}</strong>
            {code && <b>{code}</b>}
          </span>
        </span>
        <Icon name="chevron" />
      </button>
      {code && <div className={stacked ? "picker-row stacked" : "picker-row"}>
        <button aria-haspopup="dialog" disabled={!center} onClick={() => show('shift')}>
          <span><small><Icon name="clock" />근무조</small><strong>{selected.shift || '모든 근무조'}</strong></span>
          <Icon name="chevron" />
        </button>
        <button aria-haspopup="dialog" disabled={!center} onClick={() => show('route')}>
          <span><small><Icon name="route" />노선</small><strong>{selected.route || '모든 노선'}</strong></span>
          <Icon name="chevron" />
        </button>
      </div>}
    </div>
    {field && <Sheet title={titles[field]} onDismiss={() => setField(null)}>
      {field !== 'shift' && <Search label={field === 'centerCode' ? '센터명·코드·지역 검색' : '노선명 검색'} value={query} onChange={setQuery} />}
      <div className="sheet-scroll">
        {options.length === 0 && <p className="inline-note">검색 결과가 없습니다. 검색어를 줄여 보세요.</p>}
        {options.map(({ id, label, detail }) =>
          <button className="choice" key={id} aria-pressed={selected[field] === id} onClick={() => choose(id)}>
            <span><strong>{label} {field === 'centerCode' && <b>{id}</b>}</strong>{detail && <small>{detail}</small>}</span>
            {selected[field] === id && <Icon name="check" />}
          </button>)}
      </div>
    </Sheet>}
  </>;
}
