import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const read = (relativePath) => fs.readFileSync(path.join(root, relativePath), 'utf8');

const navigation = read('components/SiteNavigation.tsx');
assert.match(navigation, /label: '노선 지도', shortLabel: '지도'/);
assert.match(navigation, /href: '\/', label: '노선 지도', shortLabel: '지도', icon: 'map'/);
assert.match(navigation, /label: '센터 안내'/);
assert.match(navigation, /label: '이용 가이드'/);
assert.match(navigation, /label: '자주 묻는 질문'/);
assert.match(navigation, /\['\/', '\/stops', '\/centers', '\/guide'\]/);
assert.match(navigation, /\['\/', '\/stops', '\/centers'\]/);
assert.match(navigation, /const desktopNavigation = navigation\.filter/);
assert.match(navigation, /const mobileNavigation = navigation\.filter/);
assert.match(navigation, /visibleNavigation = mobile \? mobileNavigation : desktopNavigation/);
assert.match(read('components/ShuttleIcon.tsx'), /map: 'M[^']+'/);

assert.match(navigation, /mobile \? 'mobile-more-panel' : 'desktop-more-panel'/);
assert.match(navigation, /href: '\/operations'/);

assert.match(navigation, /popoverTarget=\{moreId\}/);
assert.match(read('app/layout.tsx'), /<SavedRoutesButton/);
assert.doesNotMatch(navigation + read('app/layout.tsx'), /\/editor/);

assert.doesNotMatch(read('app/pastel.css'), /\.mobile-more-panel:popover-open\s*\{\s*display:\s*none/);

const contact = read('app/contact/page.tsx');
for (const href of ['/guide', '/faq', '/centers', '/updates', '/operations', '/privacy', '/terms']) {
  assert.match(contact, new RegExp(`href=\\"${href.replace('/', '\\/')}\\"`), `문의 화면에 ${href} 링크가 있어야 합니다.`);
}
assert.match(contact, /도움말·정책/);

const editor = read('app/editor/page.tsx');
const mint = read('app/mint.css');
const adminNavigation = read('app/editor/AdminNavigation.tsx');
const insights = read('app/editor/InsightsPanel.tsx');
const controls = read('app/editor/insights.module.css');
// All three workspaces use the same labelled navigation and selected tab styling.
assert.match(editor, /<AdminNavigation title="정류장 관리"/);
assert.match(insights, /<AdminNavigation title="방문 분석"/);
assert.match(insights, /<AdminNavigation title="광고·수익 관리"/);
assert.match(adminNavigation, /aria-pressed=\{active === section\}/);
assert.match(controls, /\.tabs button\[aria-pressed=true\]/);
assert.doesNotMatch(mint, /(?:\.mint-editor|\.editor-menu)[^{]*button:first-child/);
assert.match(editor, /setShowInsights\('analytics'\)[^<]*방문 분석/);
assert.match(editor, /jumpToRouteError = [^{]+\{\s*setSection\('정류장 편집'\)/);
assert.match(editor, /if \(review\) setSection\('오류 확인'\)/);
assert.match(editor, /<StopIssuePanel\s+hidden=\{section !== '오류 확인'\}/);
assert.match(editor, /disabled=\{!selectedRoute\}\s+aria-describedby=\{selectedRoute \? undefined : 'editor-csv-help'\}/);
assert.match(editor, /aria-pressed=\{errorFilter === type\}/);

console.log('Mobile navigation checks passed.');
