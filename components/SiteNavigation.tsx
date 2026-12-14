'use client';

import { useRef } from 'react';
import ShuttleIcon from './ShuttleIcon';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const navigation = [
  { href: '/', label: '노선 지도', shortLabel: '지도', icon: 'map' },
  { href: '/stops', label: '정류장 안내', shortLabel: '정류장', icon: 'pin' },
  { href: '/centers', label: '센터 안내', shortLabel: '센터', icon: 'center' },
  { href: '/updates', label: '데이터 변경 이력', shortLabel: '변경', icon: 'updates' },
  { href: '/guide', label: '이용 가이드', shortLabel: '가이드', icon: 'book' },
  { href: '/faq', label: '자주 묻는 질문', shortLabel: 'FAQ', icon: 'faq' },
  { href: '/operations', label: '운영 및 데이터 정책', shortLabel: '운영 정책', icon: 'book' },
  { href: '/privacy', label: '개인정보처리방침', shortLabel: '개인정보', icon: 'privacy' },
  { href: '/terms', label: '이용약관', shortLabel: '약관', icon: 'file' },
  { href: '/contact', label: '문의·제보', shortLabel: '문의', icon: 'contact' },
] as const;

const desktopNavigation = navigation.filter((item) => ['/', '/stops', '/centers', '/guide'].includes(item.href));
const mobileNavigation = navigation.filter((item) => ['/', '/stops', '/centers'].includes(item.href));

export default function SiteNavigation({ mobile = false }: { mobile?: boolean }) {
  const pathname = usePathname();
  const morePanel = useRef<HTMLDivElement>(null);
  const isCurrent = (href: string) => pathname === href || (href !== '/' && pathname.startsWith(href + '/'));
  const visibleNavigation = mobile ? mobileNavigation : desktopNavigation;
  const moreLinks = navigation.filter((item) => !visibleNavigation.includes(item));
  const moreId = mobile ? 'mobile-more-panel' : 'desktop-more-panel';
  const linkClass = mobile ? 'mobile-nav-link' : 'desktop-link';

  return (
    <div key={pathname} className={mobile ? 'mobile-nav-links' : 'desktop-links'}>
      {visibleNavigation.map((item) => (
        <Link key={item.href} href={item.href}
          aria-current={isCurrent(item.href) ? (pathname === item.href ? 'page' : 'location') : undefined}
          className={`${linkClass} ${isCurrent(item.href) ? 'is-active' : ''}`}>
          {mobile && <ShuttleIcon name={item.icon} />}
          {mobile ? item.shortLabel : item.label}
        </Link>
      ))}
      <button type="button" popoverTarget={moreId}
        className={`${linkClass} more-trigger ${moreLinks.some((item) => isCurrent(item.href)) ? 'is-active' : ''}`}>
        {mobile && <ShuttleIcon name="more" />}
        더보기
        {!mobile && <ShuttleIcon name="down" />}
      </button>
      <div id={moreId} ref={morePanel} popover="auto" className="mobile-more-panel" aria-label="더보기 메뉴">
        <div className="more-heading">
          <strong>더보기</strong>
          <button type="button" popoverTarget={moreId} popoverTargetAction="hide">닫기</button>
        </div>
        {moreLinks.map((item) => (
          <Link key={item.href} href={item.href} aria-current={isCurrent(item.href) ? 'page' : undefined}
            onClick={() => morePanel.current?.hidePopover()}>
            <ShuttleIcon name={item.icon} />{item.label}
          </Link>
        ))}
      </div>
    </div>
  );
}
