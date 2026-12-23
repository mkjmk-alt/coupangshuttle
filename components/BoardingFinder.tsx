'use client';

import { useImperativeHandle, type ComponentProps } from 'react';
import { BoardingFinder as SharedFinder, type BoardingSearchState } from '../shared/BoardingFinder';
import { useSearchOutcome } from './SiteInsights';

function BoardingSearchObserver({ query, matched, ready, confirm }: BoardingSearchState) {
  const confirmSearch = useSearchOutcome('boarding', query, matched, ready);
  useImperativeHandle(confirm, () => confirmSearch, [confirmSearch]);
  return null;
}

// Keep the web consent and reporting hooks out of the native app's shared finder.
export function BoardingFinder(props: Omit<ComponentProps<typeof SharedFinder>, 'SearchObserver'>) {
  return <SharedFinder {...props} SearchObserver={BoardingSearchObserver} />;
}
