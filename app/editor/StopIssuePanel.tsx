'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import ShuttleIcon from '@/components/ShuttleIcon';
import { formatCenterName, getCenterHomepage, matchesCenterSearch } from '@/utils/centerDisplay';
import {
  getStopCoordinates, getStopIssues, getStopMapLinks, hasAddress, parseTime, readCoordinatePair,
  storedMapPoint, withStopMapLinks, type StopIssue,
} from '@/utils/dataSummary';
import type { ShuttleData, Stop, StopTarget } from './types';

const labels = {
  missing: '좌표 누락',
  invalid: '좌표 오류',
  time: '시각 오류',
  'time-order': '시각 역순',
  address: '주소 누락',
  link: '지도 링크 불일치',
};
const issueIcons = { missing: 'pin', invalid: 'map', time: 'clock', 'time-order': 'compare', address: 'center', link: 'out' } as const;
const categories = Object.keys(labels) as StopIssue[];
const pageSize = 6;
const button = 'min-h-10 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-40';
const primary = 'min-h-10 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-bold text-white hover:bg-indigo-700 disabled:opacity-40';
const field = 'w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-base text-slate-900 focus:outline-2 focus:outline-indigo-500';

interface IssueRow extends StopTarget {
  center: string;
  stop: Stop;
  previous?: Stop;
  following?: Stop;
  issues: StopIssue[];
}

interface Props {
  data: ShuttleData;
  persistedData: ShuttleData | null;
  saving: boolean;
  onApply: (target: StopTarget, replacement: Stop) => void;
  onOpenRoute: (target: StopTarget) => void;
}

function getRowStop(data: ShuttleData | null, { fc, shift, route, idx }: StopTarget) {
  return data?.[fc]?.shifts[shift]?.[route]?.[idx];
}

// Route arrays are replaced on edit. Recheck only those routes during typing.
const routeChecks = new WeakMap<Stop[], StopIssue[][]>();
function collectIssues(data: ShuttleData) {
  const rows: IssueRow[] = [];
  for (const [fc, card] of Object.entries(data)) {
    const center = formatCenterName(card.center?.name || fc, fc);
    for (const [shift, routes] of Object.entries(card.shifts)) {
      for (const [route, stops] of Object.entries(routes)) {
        let checks = routeChecks.get(stops);
        if (!checks) {
          checks = stops.map((stop, idx) => getStopIssues(stop, stops[idx - 1]));
          routeChecks.set(stops, checks);
        }
        checks.forEach((issues, idx) => {
          if (issues.length) rows.push({
            fc, center, shift, route, idx, stop: stops[idx], previous: stops[idx - 1], following: stops[idx + 1], issues,
          });
        });
      }
    }
  }
  return rows;
}

function rowKey(row: StopTarget) {
  return JSON.stringify([row.fc, row.shift, row.route, row.idx]);
}

function issueDescription({ stop, previous, issues }: IssueRow) {
  return issues.map(issue => {
    if (issue === 'time') return `시각 오류 · ${stop.Time || '빈칸'}`;
    if (issue === 'time-order') return `시각 역순 · ${previous?.Time} → ${stop.Time}`;
    if (issue === 'invalid') return `좌표 오류 · ${stop.Latitude}, ${stop.Longitude}`;
    if (issue === 'missing') return !stop.Latitude && !stop.Longitude ? '좌표 누락' : !stop.Latitude ? '위도 누락' : '경도 누락';
    return labels[issue];
  }).join(' / ');
}

export default function StopIssuePanel({ data, persistedData, saving, onApply, onOpenRoute }: Props) {
  const [expanded, setExpanded] = useState(true);
  const [category, setCategory] = useState<StopIssue | 'all'>('all');
  const [center, setCenter] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const [activeStop, setActiveStop] = useState<Stop | null>(null);
  const [lastEdit, setLastEdit] = useState<{ row: IssueRow; after: Stop } | null>(null);
  const rows = useMemo(() => collectIssues(data), [data]);
  const missingCenters = Object.keys(data).filter(code => !hasAddress(data[code].center?.address));
  const centers = useMemo(() => {
    const codes = new Map(rows.map(row => [row.fc, row.center]));
    return [...codes].sort((a, b) => a[1].localeCompare(b[1], 'ko', { numeric: true }));
  }, [rows]);
  const scoped = useMemo(() => rows.filter(row =>
    (!center || row.fc === center) && (!search.trim() || matchesCenterSearch(
      [row.fc, row.center, row.shift, row.route, row.stop.Name, row.stop.Address, row.stop.Time], search,
    )),
  ), [center, rows, search]);
  const filtered = scoped.filter(row => category === 'all' || row.issues.includes(category));
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const current = Math.min(page, pages - 1);
  const start = current * pageSize;
  const activeIndex = filtered.findIndex(row => row.stop === activeStop);
  const active = filtered[activeIndex];
  const next = activeIndex < 0 ? undefined : filtered[activeIndex + 1];
  const undoable = lastEdit && getRowStop(data, lastEdit.row) === lastEdit.after
    && getRowStop(persistedData, lastEdit.row) !== lastEdit.after;

  function showNext(replacement?: Stop) {
    if (!active) return;
    let nextIndex = activeIndex + 1;
    if (replacement) {
      const remaining = getStopIssues(replacement, active.previous);
      if (category === 'all' ? !remaining.length : !remaining.includes(category)) nextIndex--;
      onApply(active, replacement);
      setLastEdit({ row: active, after: replacement });
    }
    if (next) setPage(Math.floor(nextIndex / pageSize));
    setActiveStop(next?.stop ?? null);
  }

  return (
    <section id="stop-issues" tabIndex={-1} aria-labelledby="issues-title"
      className="scroll-mt-24 rounded-[2rem] border border-slate-200 bg-white p-4 text-slate-900 shadow-sm sm:p-6">
      <div className="flex items-center justify-between gap-2">
        <h2 id="issues-title" className="text-lg font-extrabold tracking-tight">
          데이터 오류 확인 <span className="ml-1 text-indigo-700">{rows.length}건</span>
        </h2>
        <button className={button} aria-expanded={expanded} aria-controls="issues-list" onClick={() => setExpanded(!expanded)}>
          {expanded ? '접기' : '펼치기'}
        </button>
      </div>
      <div hidden={!expanded} id="issues-list" className="mt-2 space-y-4">
        <p className="break-keep text-sm leading-6 text-slate-600">
          한 정류장 기록에 오류가 여러 개면 한 줄로 묶습니다. 수정 후 상단의 <strong>변경 사항 저장</strong>을 눌러 주세요.
        </p>
        {!!missingCenters.length && <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-950">
          <strong>센터 대표 주소 미등록</strong> · {missingCenters.join(', ')} · 센터의 공식 주소가 등록되기 전에도 시간표는 열립니다.
        </p>}
        <div className="issue-stats" aria-label="오류 유형" role="group">
          {categories.map(type => (
            <button key={type} aria-pressed={category === type} onClick={() => {
              setCategory(category === type ? 'all' : type);
              setPage(0);
            }}>
              <ShuttleIcon name={issueIcons[type]} />
              <span>{labels[type]}</span>
              <strong>{scoped.filter(row => row.issues.includes(type)).length}<small>건</small></strong>
            </button>
          ))}
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <button className={(category === 'all' ? primary : button) + ' shrink-0'} aria-pressed={category === 'all'}
            onClick={() => { setCategory('all'); setPage(0); }}>전체 {scoped.length}</button>
          <select aria-label="오류 센터 선택" className={field + ' sm:max-w-64'} value={center}
            onChange={event => { setCenter(event.target.value); setPage(0); }}>
            <option value="">전체 센터</option>
            {center && !centers.some(([code]) => code === center) && <option value={center}>{center} · 오류 없음</option>}
            {centers.map(([code, name]) => <option key={code} value={code}>{name} ({code})</option>)}
          </select>
          <input className={field} type="search" aria-label="데이터 오류 검색" placeholder="센터·근무조·노선·정류장·주소 검색"
            value={search} onChange={event => { setSearch(event.target.value); setPage(0); }} />
          <button className={button + ' shrink-0'} onClick={() => { setSearch(''); setCenter(''); setCategory('all'); setPage(0); }}>
            필터 초기화
          </button>
        </div>
        {undoable && (
          <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-emerald-50 px-4 py-2 text-sm font-bold text-emerald-900">
            <span>{lastEdit.row.fc} · {lastEdit.row.stop.Name} 수정 적용 · 저장 대기 중</span>
            <button className={button} disabled={saving} onClick={() => {
              onApply(lastEdit.row, lastEdit.row.stop);
              setLastEdit(null);
            }}>방금 수정 취소</button>
          </div>
        )}
        <ul className="divide-y divide-slate-100 border-y border-slate-200">
          {filtered.slice(start, start + pageSize).map(row => (
            <li key={rowKey(row)}>
              <button className="flex w-full flex-wrap items-center gap-2 rounded-lg px-2 py-3 text-left hover:bg-indigo-50 sm:gap-4"
                disabled={saving} onClick={() => setActiveStop(row.stop)}>
                <span className="min-w-0 flex-1">
                  <span className="block break-keep text-xs font-semibold leading-5 text-slate-600 [overflow-wrap:anywhere]">{row.center} ({row.fc}) · {row.shift} · {row.route} · {row.idx + 1}번</span>
                  <strong className="block break-keep text-base [overflow-wrap:anywhere]">{row.stop.Name}</strong>
                </span>
                <span className="order-last w-full break-words text-sm font-semibold text-amber-800 sm:order-none sm:w-auto">{issueDescription(row)}</span>
                <span className="shrink-0 rounded-lg bg-indigo-50 px-3 py-2 text-sm font-bold text-indigo-800">빠른 수정</span>
              </button>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <p aria-live="polite" className="text-slate-600">
            {filtered.length ? `${filtered.length}개 중 ${start + 1}–${Math.min(start + pageSize, filtered.length)}` :
              rows.length ? '조건에 맞는 오류가 없습니다.' : '확인할 오류가 없습니다.'}
          </p>
          {pages > 1 && (
            <div className="flex items-center gap-3">
              <button className={button} disabled={!current} onClick={() => setPage(current - 1)}>이전</button>
              {current + 1} / {pages}
              <button className={button} disabled={current + 1 === pages} onClick={() => setPage(current + 1)}>다음</button>
            </div>
          )}
        </div>
      </div>
      {active && (
        <FixDialog key={rowKey(active)} row={active} hasNext={!!next}
          onClose={() => setActiveStop(null)}
          onRoute={idx => { setActiveStop(null); onOpenRoute({ ...active, idx }); }}
          onNext={showNext}
          onApply={replacement => {
            onApply(active, replacement);
            setLastEdit({ row: active, after: replacement });
            setActiveStop(null);
          }}
        />
      )}
    </section>
  );
}

interface DialogProps {
  row: IssueRow;
  hasNext: boolean;
  onClose: () => void;
  onRoute: (idx: number) => void;
  onApply: (replacement: Stop) => void;
  onNext: (replacement?: Stop) => void;
}

function FixDialog({ row, hasNext, onClose, onRoute, onApply, onNext }: DialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { stop, issues } = row;
  const [time, setTime] = useState(stop.Time);
  const [address, setAddress] = useState(stop.Address || '');
  const [lat, setLat] = useState(stop.Latitude);
  const [lng, setLng] = useState(stop.Longitude);
  const [pasteError, setPasteError] = useState(false);
  const moved = lat !== stop.Latitude || lng !== stop.Longitude;
  const editingTime = issues.includes('time') || issues.includes('time-order');
  const changedTime = time.trim() !== stop.Time;
  const changedAddress = address.trim() !== (stop.Address || '').trim();
  const dirty = moved || changedTime || changedAddress;
  const syncLinks = issues.includes('link');
  const timeValid = parseTime(time) !== null;
  const point = getStopCoordinates(lat, lng);
  const draft = {
    ...stop,
    Address: changedAddress ? address.trim() : stop.Address,
    Time: time === stop.Time ? stop.Time : time.trim(),
    Latitude: moved ? lat.trim() : stop.Latitude,
    Longitude: moved ? lng.trim() : stop.Longitude,
  };
  const replacement = moved || syncLinks ? withStopMapLinks(draft) : draft;
  const remaining = getStopIssues(replacement, row.previous);
  const reversed = remaining.includes('time-order')
    || (row.following && getStopIssues(row.following, replacement).includes('time-order'));
  const ready = (dirty || syncLinks) && (!changedTime || (timeValid && !reversed))
    && (!changedAddress || hasAddress(address)) && (!moved || !!point) && !pasteError;
  const canLeave = () => !dirty || confirm('입력한 내용을 적용하지 않고 나갈까요?');
  const preview = getStopMapLinks(draft);

  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    el.querySelector<HTMLElement>('[data-first]')?.focus();
    return () => el.close();
  }, []);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  function pastePair(event: React.ClipboardEvent<HTMLInputElement>) {
    const text = event.clipboardData.getData('text').trim();
    if (!/[,\s]/.test(text)) return;
    event.preventDefault();
    const pair = readCoordinatePair(text);
    setPasteError(!pair);
    if (pair) {
      setLat(String(pair.latitude));
      setLng(String(pair.longitude));
    }
  }

  return (
    <dialog ref={dialog} aria-labelledby="fix-title" onCancel={event => {
      event.preventDefault();
      if (canLeave()) onClose();
    }} className="fixed inset-0 m-auto max-h-[90dvh] w-[min(560px,94vw)] overflow-y-auto overscroll-contain rounded-3xl bg-white p-0 text-slate-900 shadow-xl backdrop:bg-slate-950/50">
      <div className="space-y-4 break-keep p-5 [overflow-wrap:anywhere] sm:p-7">
        <div>
          <p className="text-sm font-bold text-indigo-700">{row.center} ({row.fc}) · {row.shift} · {row.route} · {row.idx + 1}번</p>
          <h3 id="fix-title" className="mt-1 break-words text-xl font-extrabold">{stop.Name}</h3>
          <p className="mt-1 text-sm text-slate-600">{stop.Address || '등록된 주소 없음'} · {stop.Time || '시각 미입력'}</p>
        </div>
        <div className="space-y-2 rounded-2xl bg-amber-50 p-4 text-sm leading-6 text-amber-950">
          <p className="font-bold">{issueDescription(row)}</p>
          {syncLinks ? (
            <>
              {(['Kakao Map', 'Naver Map'] as const).map(key => {
                const stored = storedMapPoint(stop[key]);
                return <p key={key}>{key === 'Kakao Map' ? '카카오' : '네이버'} 원본 · {stored ? `${stored.latitude}, ${stored.longitude}` : '좌표 확인 불가'}</p>;
              })}
              <p>공개 지도는 정류장 좌표를 사용합니다. 위치가 맞으면 원본 링크 두 개를 이 좌표로 갱신하세요.</p>
            </>
          ) : <p>센터 공지에서 실제 승차 위치와 시각을 확인해 주세요.</p>}
          <div className="flex flex-wrap gap-x-4 gap-y-2 font-bold text-indigo-800 underline underline-offset-4">
            <a href={getCenterHomepage(row.fc) + '/shuttle'} target="_blank" rel="noopener noreferrer">센터 셔틀 안내 ↗</a>
            <a href={`https://map.kakao.com/link/search/${encodeURIComponent(stop.Address.trim() || stop.Name)}`} target="_blank" rel="noopener noreferrer">지도에서 검색 ↗</a>
            {/^https:\/\/coufc\.coupang\.com\//i.test(stop['Image URL'] || '') &&
              <a href={stop['Image URL']} target="_blank" rel="noopener noreferrer">정류장 사진 ↗</a>}
          </div>
        </div>
        {editingTime && (
          <div className="space-y-2 text-sm font-bold">
            {row.previous && <p>앞 정류장 · {row.previous.Name} · {row.previous.Time}
              {issues.includes('time-order') && <button className="ml-2 text-indigo-800 underline" onClick={() => {
                if (canLeave()) onRoute(row.idx - 1);
              }}>앞 정류장 수정</button>}
            </p>}
            <label className="block" htmlFor="issue-time">운행 시각</label>
            <input id="issue-time" data-first="" className={field} value={time} onChange={event => setTime(event.target.value)}
              placeholder="HH:MM" aria-invalid={!timeValid || !!reversed} aria-describedby="fix-time-hint" />
            {row.following && <p>다음 정류장 · {row.following.Name} · {row.following.Time}</p>}
            <p id="fix-time-hint" className={timeValid && !reversed ? 'text-emerald-800' : 'text-red-700'}>
              {!timeValid ? '00:00부터 23:59까지 입력해 주세요.' : reversed ? '앞뒤 정류장의 시각과 순서를 확인해 주세요.' : '시각 형식과 순서가 맞습니다.'}
            </p>
          </div>
        )}
        {issues.includes('address') && (
          <div className="space-y-2 text-sm font-bold">
            <label className="block" htmlFor="issue-address">정류장 주소</label>
            <input id="issue-address" className={field} value={address} data-first={editingTime ? undefined : ''}
              placeholder="센터 공지나 지도에서 확인한 주소" onChange={event => setAddress(event.target.value)} />
          </div>
        )}
        {issues.some(issue => issue === 'missing' || issue === 'invalid' || issue === 'link') && (
          <div className="space-y-2 text-sm">
            <div className="grid grid-cols-2 gap-3 font-bold">
              <label className="min-w-0 space-y-1">
                <span>위도</span>
                <input className={field} data-first={!syncLinks && !issues.includes('time') ? '' : undefined}
                  inputMode="decimal" placeholder="33 ~ 39" value={lat} onPaste={pastePair}
                  onChange={event => { setLat(event.target.value); setPasteError(false); }} />
              </label>
              <label className="min-w-0 space-y-1">
                <span>경도</span>
                <input className={field} inputMode="decimal" placeholder="124 ~ 132" value={lng} onPaste={pastePair}
                  onChange={event => { setLng(event.target.value); setPasteError(false); }} />
              </label>
            </div>
            <p className="text-slate-600">위도, 경도를 한 칸에 함께 붙여넣을 수 있습니다.</p>
            {pasteError || !point ? (
              <p role="status" className="font-semibold text-red-700">입력 범위는 위도 33~39, 경도 124~132입니다.</p>
            ) : preview && (
              <a href={preview.kakao} target="_blank" rel="noopener noreferrer" className="inline-block py-1 font-bold text-indigo-700 underline underline-offset-4">
                입력한 위치 확인 ↗
              </a>
            )}
          </div>
        )}
        <p className="border-t border-slate-200 pt-4 text-sm leading-6 text-slate-600">
          {ready && remaining.length > 0 && `남은 항목 · ${remaining.map(type => labels[type]).join(', ')}. `}
          적용 후 상단에서 변경 사항을 저장해 주세요.
        </p>
        <div className="flex flex-wrap justify-end gap-2">
          <button className={button} onClick={() => { if (canLeave()) onClose(); }}>닫기</button>
          <button className={button} onClick={() => { if (canLeave()) onRoute(row.idx); }}>노선에서 보기</button>
          {hasNext && !dirty && <button className={button} onClick={() => onNext()}>다음 오류</button>}
          {hasNext && dirty && <button className={button} disabled={!ready} onClick={() => onNext(replacement)}>적용 후 다음</button>}
          <button data-first={syncLinks ? '' : undefined} className={primary} disabled={!ready} onClick={() => onApply(replacement)}>
            {syncLinks && !moved ? '현재 좌표로 링크 맞추기' : '수정 적용'}
          </button>
        </div>
      </div>
    </dialog>
  );
}
