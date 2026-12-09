const REGION_ALIASES = [
  ['서울특별시', '서울'], ['부산광역시', '부산'], ['대구광역시', '대구'],
  ['인천광역시', '인천'], ['광주광역시', '광주'], ['대전광역시', '대전'],
  ['울산광역시', '울산'], ['세종특별자치시', '세종'], ['경기도', '경기'],
  ['강원특별자치도', '강원'], ['강원도', '강원'], ['충청북도', '충북'],
  ['충청남도', '충남'], ['전북특별자치도', '전북'], ['전라북도', '전북'],
  ['전라남도', '전남'], ['경상북도', '경북'], ['경상남도', '경남'],
  ['제주특별자치도', '제주'], ['제주도', '제주'],
] as const;

export function formatCenterAddress(address: string): string {
  const cleaned = address.trim().replace(/(?:\s+(?:none|null|undefined))+$/i, '');
  return /^(?:none|null|undefined|address not available)$/i.test(cleaned) ? '' : cleaned;
}

export function formatCenterName(name: string, code: string): string {
  const suffix = /\s*\(([^()]*)\)$/.exec(name);
  if (!suffix || suffix[1].trim().toLowerCase() !== code.toLowerCase()) return name;
  return name.slice(0, suffix.index).trim() || name;
}

export function normalizeCenterSearch(value: string): string {
  const text = value.normalize('NFKC').toLowerCase().replace(/\s+/g, '');
  const alias = REGION_ALIASES.find(([full]) => text.startsWith(full));
  return alias ? alias[1] + text.slice(alias[0].length) : text;
}

export function matchesCenterSearch(fields: readonly string[], query: string): boolean {
  const literal = query.trim().normalize('NFKC').toLowerCase();
  const normalized = normalizeCenterSearch(query);
  return fields.join(' ').normalize('NFKC').toLowerCase().includes(literal)
    || fields.some((field) => normalizeCenterSearch(field).includes(normalized));
}

export function getCenterHomepage(code: string): string {
  return `https://coufc.coupang.com/${encodeURIComponent(code.toLowerCase())}`;
}

export function getCenterRouteUrl(center: string, shift: string, route: string): string {
  return `/stops?${new URLSearchParams({ center, shift, route })}`;
}
