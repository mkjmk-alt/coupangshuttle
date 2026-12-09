import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const read = (relativePath) => fs.readFileSync(path.join(root, relativePath), 'utf8');

const navigation = read('components/SiteNavigation.tsx');
assert.match(navigation, /label: '지도', shortLabel: '지도'/);
assert.match(navigation, /href: '\/', label: '지도', shortLabel: '지도', icon: 'map'/);
assert.match(navigation, /label: '센터 안내'/);
assert.match(navigation, /label: '셔틀 이용 가이드'/);
assert.match(navigation, /label: '자주 묻는 질문'/);
assert.match(navigation, /\['\/', '\/stops', '\/centers', '\/guide', '\/faq', '\/contact'\]/);
assert.match(navigation, /\['\/', '\/stops', '\/centers'\]/);
assert.match(navigation, /const sidebarNavigation = navigation\.filter/);
assert.match(navigation, /const mobileNavigation = navigation\.filter/);
assert.match(navigation, /visibleNavigation = mobile \? mobileNavigation : sidebarNavigation/);
assert.match(navigation, /map: 'M2\.5 5\.2[^']+'/);

assert.match(navigation, /popoverTarget="mobile-more-panel"/);
assert.match(navigation, /href: '\/operations'/);

const contact = read('app/contact/page.tsx');
for (const href of ['/guide', '/faq', '/centers', '/updates', '/operations', '/privacy', '/terms']) {
  assert.match(contact, new RegExp(`href=\\"${href.replace('/', '\\/')}\\"`), `문의 화면에 ${href} 링크가 있어야 합니다.`);
}
assert.match(contact, /도움말·정책/);

console.log('Mobile navigation checks passed.');
