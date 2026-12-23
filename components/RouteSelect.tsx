import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { matchesCenterSearch } from '../utils/centerDisplay';
import ShuttleIcon from './ShuttleIcon';
import { useSearchOutcome } from './SiteInsights';

type Choice = { value: string; label: string; code?: string };

interface RouteSelectProps {
  id: string;
  label: string;
  icon: 'center' | 'clock' | 'route';
  value: string;
  options: Choice[];
  placeholder: string;
  searchLabel?: string;
  searchScope?: { center: string; shift: string };
  disabled?: boolean;
  onChange: (value: string) => void;
}

export default function RouteSelect({
  id, label, icon, value, options, placeholder, searchLabel, searchScope, disabled, onChange,
}: RouteSelectProps) {
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlight, setHighlight] = useState<number | null>(null);
  const selected = options.find(option => option.value === value);
  const choices = query.trim()
    ? options.filter(option => option.value && matchesCenterSearch([option.label, option.code ?? ''], query))
    : options;
  const confirmSearch = useSearchOutcome(
    icon === 'center' ? 'center' : 'route', query, choices.length > 0, open && !!searchLabel && !disabled,
  );
  const active = highlight ?? Math.max(0, choices.findIndex(option => option.value === value));
  const listId = id + '-list';
  const activeId = choices[active] ? listId + '-' + active : undefined;

  function show() {
    setQuery('');
    setHighlight(null);
    setOpen(true);
  }

  function close() {
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  }

  function choose(option: Choice) {
    if (icon === 'center') confirmSearch({ center: option.value });
    if (icon === 'route' && searchScope) confirmSearch({ ...searchScope, route: option.value });
    close();
    // Choosing the auto-preview after a search is also an explicit route selection.
    if (option.value !== value || (icon === 'route' && query.trim())) onChange(option.value);
  }

  useLayoutEffect(() => {
    const button = trigger.current;
    const menu = panel.current;
    if (!open || !button || !menu) return;

    const viewport = window.visualViewport;
    // Leave room for the on-screen keyboard and any fixed bars at the bottom.
    const position = (event?: Event) => {
      const rect = (menu.offsetParent ?? button).getBoundingClientRect();
      const top = viewport?.offsetTop ?? 0;
      let bottom = top + (viewport?.height ?? window.innerHeight);
      for (const bar of document.querySelectorAll('.mobile-nav, .consent-panel')) {
        const bounds = bar.getBoundingClientRect();
        if (bounds.height) bottom = Math.min(bottom, bounds.top);
      }
      const above = rect.top - top - 16;
      const below = bottom - rect.bottom - 16;
      const upward = below < 240 && above > below;
      const space = upward ? above : below;
      const height = Math.max(136, space);
      menu.classList.toggle('opens-up', upward);
      menu.style.setProperty('--menu-space', height + 'px');
      if (height > space && event?.type !== 'scroll') {
        window.scrollBy({ top: upward ? space - height : height - space, behavior: 'instant' });
      }
    };
    const dismiss = (event: Event) => {
      if (event.target instanceof Node && !button.contains(event.target) && !menu.contains(event.target)) {
        setOpen(false);
      }
    };
    position();
    // Do not bring up a touch keyboard until the passenger taps the search field.
    const target = window.matchMedia('(pointer: coarse)').matches ? list.current : search.current ?? list.current;
    target?.focus({ preventScroll: true });
    document.addEventListener('pointerdown', dismiss, true);
    document.addEventListener('focusin', dismiss);
    window.addEventListener('resize', position);
    window.addEventListener('scroll', position);
    viewport?.addEventListener('resize', position);
    viewport?.addEventListener('scroll', position);
    return () => {
      document.removeEventListener('pointerdown', dismiss, true);
      document.removeEventListener('focusin', dismiss);
      window.removeEventListener('resize', position);
      window.removeEventListener('scroll', position);
      viewport?.removeEventListener('resize', position);
      viewport?.removeEventListener('scroll', position);
    };
  }, [open]);

  useLayoutEffect(() => {
    if (open) list.current?.children[active]?.scrollIntoView({ block: 'nearest' });
  }, [open, active, query]);

  function handleKey(event: KeyboardEvent) {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (!open) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        show();
      }
      return;
    }
    const editing = event.target === search.current;
    switch (event.key) {
      case 'Tab':
        close();
        return;
      case 'Escape':
        close();
        break;
      case 'ArrowDown':
        setHighlight(Math.min(active + 1, Math.max(0, choices.length - 1)));
        break;
      case 'ArrowUp':
        setHighlight(Math.max(active - 1, 0));
        break;
      case 'Home':
      case 'End':
        if (editing && query) return;
        setHighlight(event.key === 'Home' ? 0 : Math.max(0, choices.length - 1));
        break;
      case 'Enter':
      case ' ':
        if (editing && event.key === ' ') return;
        if (choices[active]) choose(choices[active]);
        break;
      default:
        return;
    }
    event.preventDefault();
  }

  return (
    <div className="route-select" onKeyDown={handleKey}>
      <button type="button" className="route-select-trigger" ref={trigger} id={id} disabled={disabled} tabIndex={0}
        aria-expanded={open} aria-haspopup="listbox" aria-controls={open ? listId : undefined}
        onClick={() => open ? close() : show()}>
        <ShuttleIcon name={icon} />
        <span className="route-select-label" id={id + '-label'}>{label}</span>
        <span className="route-select-value">{selected?.label ?? placeholder}</span>
        <ShuttleIcon name="down" />
      </button>
      {open && (
        <div ref={panel} className="route-select-menu">
          {searchLabel && (
            <div className="route-select-search">
              <ShuttleIcon name="search" />
              <input type="search" role="combobox" ref={search} value={query} autoComplete="off"
                aria-expanded="true" aria-controls={listId} aria-activedescendant={activeId}
                aria-autocomplete="list" aria-label={searchLabel} placeholder={searchLabel}
                onChange={event => { setQuery(event.target.value); setHighlight(null); }} />
            </div>
          )}
          <div ref={list} id={listId} className="route-select-list" role="listbox" tabIndex={-1}
            aria-labelledby={id + '-label'} aria-activedescendant={activeId}>
            {choices.map((option, index) => (
              <button type="button" role="option" key={option.value} id={listId + '-' + index}
                tabIndex={-1} aria-selected={option.value === value} data-active={index === active}
                onMouseDown={event => event.preventDefault()} onClick={() => choose(option)}>
                <span>{option.label}</span>
                {option.code && <small>{option.code}</small>}
                {option.value === value && <ShuttleIcon name="check" />}
              </button>
            ))}
          </div>
          {!choices.length && <p role="status">검색 결과가 없습니다.</p>}
        </div>
      )}
    </div>
  );
}
