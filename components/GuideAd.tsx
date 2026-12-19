'use client';

import Script from 'next/script';
import { useEffect, useRef, useState } from 'react';
import { PUBLISHER } from '@/utils/insights';
import { useSiteInsights } from './SiteInsights';

declare global {
  interface Window {
    adsbygoogle?: { push: (data: object) => unknown };
  }
}

// Only mounted on content pages after the operator enables the unit and the visitor opts in.
function Unit({ slot }: { slot: string }) {
  const ref = useRef<HTMLModElement>(null);
  const requested = useRef(false);
  const reported = useRef(false);
  const { track } = useSiteInsights();
  const [status, setStatus] = useState<'pending' | 'ready' | 'empty'>('pending');

  useEffect(() => {
    const node = ref.current;
    if (!node || status !== 'ready') return;
    const report = () => {
      const result = node.getAttribute('data-ad-status');
      if (reported.current || !result || !['filled', 'unfilled', 'unfill-optimized'].includes(result)) return;
      reported.current = true;
      track('ad', result === 'filled' ? 'filled' : 'unfilled');
      if (result !== 'filled') setStatus('empty');
    };
    const observer = new MutationObserver(report);
    observer.observe(node, { attributeFilter: ['data-ad-status'] });
    const size = new ResizeObserver(() => {
      if (requested.current || !node.isConnected || node.offsetWidth === 0) return;
      requested.current = true;
      size.disconnect();
      try {
        track('ad', 'requested');
        (window.adsbygoogle ??= [] as object[]).push({});
      } catch {
        track('ad', 'error');
        setStatus('empty');
      }
    });
    size.observe(node);
    return () => {
      observer.disconnect();
      size.disconnect();
    };
  }, [status, track]);

  if (status === 'empty') return null;
  return (
    <>
      <Script
        id="google-adsense-after-consent"
        data-shuttle-ad="true"
        crossOrigin="anonymous"
        src={`https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${PUBLISHER}`}
        onReady={() => setStatus('ready')}
        onError={() => {
          track('ad', 'error');
          setStatus('empty');
        }}
      />
      <aside
        style={{ marginBlock: '40px', width: '100%', textAlign: 'center', color: 'var(--muted)', fontSize: 13 }}
        aria-label="광고"
      >
        광고
        <ins
          ref={ref}
          className="adsbygoogle"
          style={{ display: 'block' }}
          data-ad-client={PUBLISHER}
          data-ad-slot={slot}
          data-ad-format="auto"
          data-full-width-responsive="true"
        />
      </aside>
    </>
  );
}

export default function GuideAd() {
  const { slot } = useSiteInsights();
  return slot ? <Unit key={slot} slot={slot} /> : null;
}
