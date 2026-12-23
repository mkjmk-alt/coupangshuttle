import type { MetricRow } from './insights';

export const campaignLabels = { chat: '단체 채팅방', blog: '블로그', qr: 'QR 코드' } as const;
export type Campaign = keyof typeof campaignLabels;
export const campaigns = Object.keys(campaignLabels) as Campaign[];
const actions = ['entry', 'route', 'save', 'affiliate'] as const;
type Action = typeof actions[number];

export function campaignFrom(search: string): Campaign | undefined {
  const tags = new URLSearchParams(search).getAll('via');
  if (tags.length === 1 && campaigns.includes(tags[0] as Campaign)) return tags[0] as Campaign;
}

export function readCampaign(key: string) {
  const [channel, action, ...extra] = key.split(':');
  if (!extra.length && campaigns.includes(channel as Campaign) && actions.includes(action as Action))
    return { channel: channel as Campaign, action: action as Action };
}

export function campaignReport(rows: MetricRow[]) {
  const empty = () => ({ entry: 0, route: 0, save: 0, affiliate: 0 });
  const totals = { chat: empty(), blog: empty(), qr: empty() };
  for (const row of rows) {
    if (row.kind !== 'campaign') continue;
    const event = readCampaign(row.key);
    if (event) totals[event.channel][event.action] += row.count;
  }
  return totals;
}
