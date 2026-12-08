# 물류센터 셔틀맵 iOS·Android Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. 이번 요청의 산출물은 계획이며 아래 구현 작업은 아직 시작하지 않았다.

**Goal:** 기존 노선 데이터를 함께 사용하는 아이폰·안드로이드 앱을 제작하고 공개 스토어 출시를 준비한다.

**Architecture:** 기존 Next.js 웹을 유지하며 React + Vite + Capacitor 기반의 로컬 화면 내장 앱을 추가한다. 순수 데이터 로직과 재사용할 화면 요소를 공유하고 JSON은 기존 Cloudflare 배포 주소에서 받는다. 카카오 지도 실기기 검증 결과로 지도 구현 방식을 확정한다.

**Tech Stack:** React, TypeScript, Vite, Capacitor, 현재 JSON 배포 체계, 카카오 지도. 지도 SDK 방식과 호환되는 도구 조합은 첫 검증 결과에 기록한다.

**Spec:** [모바일 앱 기획](../specs/2026-09-16-mobile-app-design.md)

작성일: 2026-09-16 · 요청 ID: FMrxj4RQq4

## Global Constraints

- 현재 파스텔 테마, 버스·지도 앱 아이콘, 접힌 지도 메뉴 아이콘을 이어 사용한다.
- App Store와 Google Play 공개 배포를 목표로 계획한다.
- 관리자는 기존처럼 JSON을 수정하고 GitHub·Cloudflare에 배포한다.
- 오프라인 범위는 이미 저장한 정류장·주소·시간표다. 배경 지도 타일의 다운로드·오프라인 제공은 포함하지 않는다.
- 실제 차량 위치·도착 예측 정보는 현재 자료에 없으므로 ‘실시간 버스 추적’이나 탑승 예약을 제공한다고 표시하지 않는다.
- 첫 출시 범위는 기획서의 지도·정류장·내 셔틀·더보기 네 화면이다. 로그인·결제·서버 푸시·앱 광고는 후속 범위로 둔다.
- 웹 기능을 유지하고 관리자 화면과 서버 비밀정보는 앱 번들에서 제외한다.
- 계정 가입·결제·외부 테스트 배포·스토어 제출은 실제 실행 요청과 계정 준비가 갖춰졌을 때 진행한다.

## 파일과 책임

아래 신규 경로는 구현 시 만들 위치다. 기존 웹의 루트 폴더를 옮기지 않는다.

| 경로 | 책임 |
| --- | --- |
| `mobile/` | 앱의 독립된 package.json·잠금 파일, Vite 설정, Capacitor 설정, iOS·Android 프로젝트 |
| `mobile/src/App.tsx` | 하단 메뉴와 화면 전환, 선택 상태 유지 |
| `mobile/src/screens/MapScreen.tsx` | 선택 컨트롤과 지도 표시 |
| `mobile/src/screens/StopsScreen.tsx` | 정류장 검색·목록·주변 정류장 |
| `mobile/src/screens/SavedScreen.tsx` | 저장 노선·캐시 관리 |
| `mobile/src/screens/MoreScreen.tsx` | 문의와 안내·정책 진입 |
| `mobile/src/services/dataRepository.ts` | 서버 읽기, 데이터 검증, 캐시 교체와 실패 처리 |
| `mobile/src/services/savedRoutes.ts` | 즐겨찾기와 최근 선택 저장 |
| `mobile/src/services/device.ts` | 위치·공유·외부 링크의 플랫폼 연결 |
| `shared/shuttle/types.ts`, `shared/shuttle/dataClient.ts` | 센터·근무조·노선 자료형과 웹·앱 공통 데이터 요청 |
| `shared/shuttle/stopGuide.ts`, `shared/shuttle/routeColor.ts` | 기존 정류장 필터·정렬과 노선 색 처리 재사용 |
| `shared/ui/ShuttleExplorerView.tsx`, `shared/ui/StopGuideView.tsx` | Next.js·광고 SDK에 종속되지 않는 공통 표시 요소 |
| `components/ShuttleExplorer.tsx`, `components/StopGuide.tsx` | 웹용 조립·기존 웹 기능 유지 |
| `utils/shuttleDataLoader.ts` | 공통 요청 모듈을 사용하는 기존 웹 호환 진입점 |
| `public/_headers` | 공개 JSON 읽기에 필요한 CORS 응답 설정 |
| `docs/mobile/map-feasibility.md`, `docs/mobile/release-checklist.md` | 지도 실측 결과, 출시 준비와 기기별 검증 결과 |

기존 `utils/centerDirectory.ts`의 파일 시스템 접근은 공유 모듈로 옮기지 않는다. `app/layout.tsx`의 전체 웹 레이아웃을 앱에서 가져오지 않는다. 공통 UI는 지도 표시·링크 열기·노선 비교 허용 여부를 외부에서 받도록 구성해 웹과 앱의 정책을 구분한다.

## Task 1: 지도와 앱 패키징 검증 — 2~3일

**Files:** 신규 `mobile/package.json`, `mobile/vite.config.ts`, `mobile/capacitor.config.ts`, `mobile/src/App.tsx`, `docs/mobile/map-feasibility.md`; 수정 `tsconfig.json`, `eslint.config.mjs`, `.gitignore`.

**산출물:** iPhone·Android에서 직접 실행하는 최소 지도 앱과 호환성 판정 기록.

- [ ] `mobile/`에 로컬 React 화면을 내장한 Capacitor 앱을 만들고, 앱 프로젝트가 웹 빌드의 TypeScript 전체 검색에 섞이지 않도록 루트 검사 범위를 분리한다. 모바일 자체 검사 명령을 함께 둔다.
- [ ] JavaScript 지도 키를 앱 환경에서 주입하고 프로토콜 상대 주소가 아닌 HTTPS SDK 로딩을 확인한다. 현재 웹 키의 등록만으로 앱이 허용된다고 가정하지 않는다.
- [ ] iPhone과 Android에서 KKW1 등 실제 센터의 마커 표시, 이동·확대, 메뉴 전환 후 복귀, 화면 회전·키보드 열림을 확인한다.
- [ ] 앱 로컬 주소, 카카오에 등록 가능한 도메인, 지도 인증 결과와 기기 모델·OS를 기록한다. 실패 시 원인을 등록 제한과 렌더링·통신 문제로 나눠 확인한다.
- [ ] JavaScript 지도 방식이 양쪽에서 안정적으로 동작하면 계속 진행한다. 막히면 Capacitor 네이티브 지도 브리지와 React Native + Expo의 지도 연결 비용을 비교하고 기획·일정을 갱신한 뒤 다음 단계로 넘어간다.

**완료 기준:** 양쪽 기기에서 지도와 정류장이 보이고 핵심 제스처가 작동한다. 해결되지 않은 인증·표시 문제가 있으면 지도 방식 확정 전까지 대규모 화면 이식을 시작하지 않는다.

## Task 2: 공통 자료 처리와 앱 데이터 연결 — 3~4일

**Files:** 신규 `shared/shuttle/types.ts`, `shared/shuttle/dataClient.ts`, `shared/shuttle/stopGuide.ts`, `shared/shuttle/routeColor.ts`, `mobile/src/services/dataRepository.ts`, `public/_headers`; 수정 `utils/shuttleDataLoader.ts`, `utils/stopGuideData.ts`, `utils/color.ts`.

**입력:** 현재 `shuttle_index.json`, 센터 JSON, `shuttle_meta.json`. **출력:** 웹·앱이 같은 센터·노선 정보를 읽는 공통 처리와 앱의 마지막 정상 자료 저장.

- [ ] 현재 필드 이름과 인덱스의 `version` 변경 식별자를 유지하는 공유 타입·요청 모듈을 만든다. 웹은 같은 출처를, 앱은 `https://coupangshuttle.pages.dev`를 데이터 기본 주소로 사용한다.
- [ ] 센터 코드·HTTP 상태·JSON 형식·필수 필드를 검사한다. 빠르게 센터를 바꾼 경우 이전 응답이 새 선택을 덮어쓰지 않도록 취소 신호와 요청 식별을 처리한다.
- [ ] 공개 `/data/*` GET 응답에서 앱 출처를 허용하고 두 플랫폼의 실제 WebView에서 통신을 확인한다. 쓰기 API까지 허용하지 않는다.
- [ ] 작은 목록을 먼저 받고 선택한 센터만 내려받는다. 앱에서 인덱스 요청에 실패했다고 전체 22.7MB 원본을 자동 다운로드하지 않는다.
- [ ] 갱신 자료를 임시 저장·검증한 후 마지막 정상 캐시를 교체한다. 오프라인·시간 초과·깨진 JSON에서는 정상 캐시와 저장 시각을 제공한다. 캐시가 없으면 재시도와 연결 안내를 제공한다.
- [ ] 같은 배포의 인덱스·센터·메타데이터를 일관되게 읽는지 검증하고, 자료 갱신 중 혼합되거나 필드가 누락되면 이전 정상 자료를 유지한다.
- [ ] 정상 로딩, 네트워크 실패, 손상 응답, 센터 선택 경합, 캐시 교체 중단의 동작 테스트를 추가한다. 기존 데이터·정류장 테스트와 웹 빌드가 통과하는지 확인한다.

**완료 기준:** 앱과 웹에서 동일한 센터·노선·시각을 표시하며 잘못된 다운로드로 기존 저장 자료가 사라지지 않는다.

## Task 3: 네 화면과 기존 기능 연결 — 5~7일

**Files:** 신규 `shared/ui/ShuttleExplorerView.tsx`, `shared/ui/StopGuideView.tsx`, `mobile/src/screens/MapScreen.tsx`, `StopsScreen.tsx`, `SavedScreen.tsx`, `MoreScreen.tsx`, `mobile/src/styles/app.css`; 수정 `components/ShuttleExplorer.tsx`, `components/StopGuide.tsx`.

**입력:** Task 2의 데이터 처리. **출력:** 지도·정류장·내 셔틀·더보기 전체 탐색 흐름.

- [ ] 센터·근무조·노선 선택과 목록을 공유 UI로 분리한다. Next.js의 `dynamic`, `Link`, 환경 변수와 웹 광고 처리는 웹 측 조립 컴포넌트에 둔다.
- [ ] 앱에서는 React 화면 전환과 지도 로더를 연결한다. 앱의 노선 비교는 광고 메시지 브리지에 의존하지 않게 한다.
- [ ] 지도와 정류장 화면의 선택 상태를 함께 관리하고 최근 센터로 돌아오는 흐름을 만든다.
- [ ] 테마 색·글꼴·아이콘을 재사용하고 터치 영역, iOS 안전 영역, Android 뒤로 가기, 키보드, 큰 글꼴을 조정한다.
- [ ] 더보기에 문의·정책·가이드·센터 안내를 연결한다. 온라인 안내 문서는 안전한 HTTPS 화면으로 열고 핵심 노선 기능은 앱 화면에서 처리한다.
- [ ] 노선명이 긴 데이터, 정류장 0개, 좌표 누락, 근무조가 많은 센터, 지도 로딩 실패에서 화면이 유지되는지 확인한다.

**완료 기준:** 앱 재실행과 화면 이동에서도 선택 정보가 예상대로 유지되며 iPhone·Android에서 기본 탐색을 완료할 수 있다. 웹의 기존 조회·안내 흐름도 유지된다.

## Task 4: 저장 노선과 오프라인 시간표 — 3~4일

**Files:** 신규 `mobile/src/services/savedRoutes.ts`; 수정 `SavedScreen.tsx`, `dataRepository.ts`, `MapScreen.tsx`, `StopsScreen.tsx`.

**입력:** 선택한 센터·근무조·노선과 검증된 자료. **출력:** 재실행·오프라인 상태에서도 여는 내 셔틀 목록.

- [ ] 작은 설정과 즐겨찾기는 기기 Preferences에, 센터 JSON은 앱 전용 파일 저장소에 보관한다. 저장소 위치와 백업 동작을 개인정보 문서에 맞춘다.
- [ ] ‘내 셔틀에 저장’, 삭제, 순서 조정, 저장 자료 삭제를 제공한다.
- [ ] 비행기 모드에서도 저장한 센터의 정류장·시간표를 열고 자료의 마지막 갱신 시각과 오프라인 상태를 표시한다.
- [ ] 업데이트 후 노선명·근무조·센터가 사라지면 저장 항목을 다른 노선으로 자동 연결하지 않고 재선택을 안내한다.
- [ ] 앱 종료·재실행, 캐시 삭제, 저장 공간 부족, 삭제된 노선의 경우를 검증한다.

**완료 기준:** 온라인에서 저장한 노선이 비행기 모드와 재실행 후에도 열리고, 오래되거나 매칭되지 않는 자료가 최신 정상 운행처럼 보이지 않는다.

## Task 5: 내 주변 정류장과 공유 — 2~3일

**Files:** 신규 `mobile/src/services/device.ts`, `shared/shuttle/nearbyStops.ts`; 수정 `StopsScreen.tsx`, `MapScreen.tsx`, 웹의 선택 복원 로직.

**입력:** 기기 현재 위치, 선택 센터의 검증된 정류장 좌표. **출력:** 직선거리 순 정류장 목록과 공유·길찾기.

- [ ] 내 주변 버튼을 누를 때만 전경 위치 권한을 요청하고, 거절·대략적 위치·시간 초과를 처리한다.
- [ ] 유효 좌표만 사용해 직선거리를 계산한다. ‘선택한 센터의 가까운 정류장’이라고 표시해 전국 전체 검색으로 오해하지 않게 한다.
- [ ] 공유 시 센터·근무조·노선과 정류장 정보를 포함한 HTTPS 링크를 만든다. 웹에서도 같은 정보를 선택해 열 수 있도록 쿼리 값을 검증한다.
- [ ] 카카오·네이버 길찾기와 시스템 공유를 연결하고 지도 앱 미설치·공유 취소·앱 복귀 흐름을 확인한다.
- [ ] 가까운 정류장 순서, 좌표 범위 오류, 동명 정류장, 권한 거절, 링크에 없는 노선을 넣은 경우를 검증한다.

**완료 기준:** 위치 권한을 거절해도 앱을 사용할 수 있고, 공유 링크는 앱을 설치하지 않은 사람도 웹에서 확인할 수 있다.

## Task 6: 실기기·접근성·배포 준비 — 4~6일

**Files:** `mobile/ios/`, `mobile/android/`, 앱 아이콘 자산, 신규 `docs/mobile/release-checklist.md`; 실제 처리 내용에 맞춘 `app/privacy/page.tsx`, `app/terms/page.tsx` 검토.

- [ ] 지원할 최저 OS와 현재 제출 대상 SDK를 선택한 Capacitor·지도 SDK의 공식 지원 범위에 맞춰 확정한다. Xcode·Android 도구 조합을 기록한다.
- [ ] 작은 iPhone, 일반 iPhone, Android 중급 기기를 포함해 첫 실행·재실행·백그라운드 복귀·절전·네트워크 단절·큰 글꼴·VoiceOver/TalkBack으로 검증한다.
- [ ] 기존 아이콘 원본으로 iOS 아이콘과 Android 적응형 아이콘을 준비하고 가장자리 잘림을 확인한다.
- [ ] 앱 내 캐시·위치 권한과 카카오 등 포함 SDK의 실제 통신을 조사해 개인정보 안내, Apple 앱 개인정보, Google 데이터 보안 항목을 일치시킨다. 로그인 없음만으로 ‘수집 없음’이라고 작성하지 않는다.
- [ ] 앱 번들에 `/editor`, 저장 API 인증값, 개인용 키가 포함되지 않음을 확인한다. 공개 지도 키는 해당 플랫폼 제한을 설정한다.
- [ ] 스토어 설명·기능별 실제 스크린샷·지원 URL·심사 동선을 준비한다. 비공식 안내 서비스이고 실시간 차량 관제가 아니라는 실제 기능 설명을 유지한다.
- [ ] 웹 회귀 확인과 앱 프로덕션 빌드 검증을 완료한다. 오류·응답 속도·마지막 데이터 갱신 표시의 관찰 결과를 기록한다.

**완료 기준:** 핵심 조회·저장·오프라인·위치·공유 동선에 출시 차단 결함이 없고, 스토어 표시와 실제 앱 기능이 일치한다.

## Task 7: 외부 테스트와 스토어 출시

**입력:** 서명 가능한 앱 빌드, 개발자 계정, 참여 테스터. **출력:** 검토 가능한 베타 앱과 스토어 제출 자료, 승인 시 공개 배포.

- [ ] Apple Developer와 Google Play 계정 소유자·연락처·앱 식별자를 확인하고 서명 자료를 안전하게 준비한다.
- [ ] TestFlight와 Google Play 내부 테스트에 올려 실제 이용자의 조회·저장·현장 통신 상태 피드백을 받는다.
- [ ] Google 신규 개인 계정 요건이 적용되면 최소 12명의 연속 14일 비공개 테스트 참여를 유지한다. 단순 인원 충족뿐 아니라 실제 사용과 수정 내역을 기록한다.
- [ ] 발견한 앱 오류를 수정하고 필요한 테스트를 다시 수행한 뒤 공개 출시 권한과 앱 심사를 신청한다.
- [ ] 승인 후 공개 배포하고 웹에서 스토어 설치 링크를 안내한다. 앱 충돌과 데이터 로딩 실패를 관찰하고 문제가 발생하면 배포 확대를 멈춘다.

**완료 기준:** 두 스토어에서 사용자가 설치할 수 있음을 확인한다. 심사 중인 상태를 출시 완료로 보고하지 않는다.

## 일정과 운영

Tasks 1~6은 약 19~27 작업일로 개발·내부 검증 4~6주를 예상한다. 계정 준비와 테스터 모집은 첫 주부터 병행하며 외부 테스트·제출 준비를 포함하면 전체 6~9주를 초기 추정으로 잡는다. 심사 지연이나 지도 구현 방식 변경은 별도다.

출시 뒤에도 JSON 자료 갱신과 앱 코드 배포를 구분한다. 데이터 형식 변경 시 이미 설치된 앱과 호환되는지 확인하고, 다운그레이드·캐시 잔존 상황에서도 사용자에게 갱신·오프라인 상태를 정확히 표시한다. 로컬 예약 알림, 데이터 변경 푸시, 광고 수익화는 이용 결과를 본 뒤 별도 계획으로 진행한다.

## 검토한 공식 자료

- [Capacitor 설정과 외부 서버 주소의 용도](https://capacitorjs.com/docs/config)
- [Capacitor 개발·동기화 흐름](https://capacitorjs.com/docs/basics/workflow)
- [카카오 지도 도메인 등록](https://apis.map.kakao.com/web/guide/)
- [Expo 네이티브 코드 연결](https://docs.expo.dev/workflow/customizing/)
- [Apple 심사 지침](https://developer.apple.com/app-store/review/guidelines/)
- [Google Play 개인 계정 테스트 요건](https://support.google.com/googleplay/android-developer/answer/14151465?hl=en)
- [Apple Developer 등록과 비용](https://developer.apple.com/programs/enroll/)
- [Google Play 등록과 비용](https://support.google.com/googleplay/android-developer/answer/6112435?hl=en)
- [Capacitor 위치 기능](https://capacitorjs.com/docs/apis/geolocation)
- [Capacitor 기기 알림](https://capacitorjs.com/docs/apis/local-notifications)
- [Google WebView 광고 연동](https://developers.google.com/admob/ios/browser/webview/api-for-ads)
