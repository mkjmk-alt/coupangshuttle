'use client';

import { useImperativeHandle, type ComponentProps } from 'react';
import { BoardingFinder as SharedFinder, type BoardingSearchState } from '../shared/BoardingFinder';
import { useSearchLoadError, useSearchOutcome } from './SiteInsights';

function BoardingSearchObserver({ query, matched, ready, failed, confirm }: BoardingSearchState) {
  useSearchLoadError('boarding', failed);
  const confirmSearch = useSearchOutcome('boarding', query, matched, ready);
  useImperativeHandle(confirm, () => confirmSearch, [confirmSearch]);
  return null;
}

// Keep the web consent and reporting hooks out of the native app's shared finder.
export function BoardingFinder(props: Omit<ComponentProps<typeof SharedFinder>, 'SearchObserver'>) {
  return <SharedFinder {...props} SearchObserver={BoardingSearchObserver} />;
}
