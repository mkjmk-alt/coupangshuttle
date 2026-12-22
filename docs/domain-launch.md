# 셔틀맵 대표 도메인 전환

현재 기본 주소는 `https://shuttlemap.pages.dev`다. 아래의 `https://shuttle.example.org`는 예시이므로 실제로 연결할 주소로 바꿔 쓴다. 검사 명령은 파일을 읽거나 공개 주소에 GET을 보낸다. 도메인 구매, DNS 변경, 검색 사이트 등록, 광고 활성화는 수행하지 않는다.

## 배포 전에 정할 값

| 웹 빌드 환경변수 | 입력할 값 |
| --- | --- |
| `NEXT_PUBLIC_SITE_URL` | 경로와 쿼리를 제외한 HTTPS 대표 주소. 루트 도메인과 www 중 운영할 주소 하나를 쓴다. |
| `NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION` | 선택 사항. [Google Search Console의 URL 접두사 속성용 HTML 태그](https://support.google.com/webmasters/answer/9008080?hl=ko)에서 `content` 값만 복사한다. Google의 도메인 속성은 DNS에서 확인한다. |
| `NEXT_PUBLIC_NAVER_SITE_VERIFICATION` | 선택 사항. [네이버 서치어드바이저의 HTML 태그](https://searchadvisor.naver.com/guide/faq-start-register)에서 `content` 값만 복사한다. |

두 소유확인 값은 공개 페이지의 HTML에 들어간다. 태그 전체나 로그인 정보, 비공개 키는 입력하지 않는다. 빈 값이면 해당 메타 태그를 출력하지 않는다. 기존 광고 게시자 메타 태그와 `public/ads.txt`는 별도로 유지한다.

## 전환 순서

1. 새 호스트를 운영 프로젝트에 연결하고 DNS와 HTTPS를 준비한다. 앱의 기존 자료 주소와 웹의 저장 노선 이전 경로는 남겨 둔다. [도메인 변경 시 운영 항목](./monetization.md#도메인을-바꿀-때)에 따라 지도 서비스, 제휴 채널, 광고 계정의 주소도 대조한다.
2. 웹 빌드 환경에 대표 주소와 사용할 소유확인 값을 설정한다. 웹 패키지 루트에서 Node.js 22 환경으로 빌드하고 결과를 점검한다. 아래 예시에서는 같은 셸에서 빌드와 검사를 실행한다.

   ```sh
   export NEXT_PUBLIC_SITE_URL=https://shuttle.example.org
   npm run build
   npm run check:domain -- --built "$NEXT_PUBLIC_SITE_URL"
   ```

3. 실제 배포 환경에도 같은 값을 설정해 빌드한 뒤 아래 명령으로 새 주소를 점검한다. 검사 스크립트는 현재 셸의 환경변수만 대조한다. 빌드 때만 소유확인 값을 주입했다면 태그 유무만 표시하며 검증 문자열은 출력하지 않는다.

   ```sh
   npm run check:domain -- https://shuttle.example.org
   ```

4. 새 주소에서 노선을 열고 저장한 뒤 새로고침해 확인한다. 이전 주소에서 내보낸 저장 노선을 새 주소에서 가져오는 동작과 기존 설치 앱의 데이터 조회도 확인한다. 이전 주소나 앱 데이터 경로의 일괄 리디렉션은 이 확인이 끝날 때까지 보류한다.
5. 사용 중인 검색 서비스에서 별도로 소유확인을 완료하고 대표 주소의 `/sitemap.xml`을 제출한다. 게시자 메타와 광고 파일의 일치만으로는 애드센스 승인 여부를 알 수 없다. 실제 사이트 상태는 광고 계정에서 확인한다.

## 검사 범위

| 항목 | 로컬 빌드 | 공개 주소 |
| --- | --- | --- |
| robots.txt와 사이트맵 | `.next/server/app/robots.txt.body`, `sitemap.xml.body`의 대표 주소와 전체 URL, 센터 누락·중복 | 같은 검사에 HTTP 상태와 응답 형식 추가 |
| 대표 URL과 광고 | 생성된 공개 HTML 전체의 canonical, robots 메타, 광고 게시자 ID 및 `public/ads.txt`의 Google DIRECT 항목 | 기본 페이지 10개와 첫 센터 페이지 1개, ads.txt 및 X-Robots-Tag 확인 |
| 소유확인 | 홈 HTML head의 구글·네이버 태그 | 실제 홈 응답의 같은 항목 |
| 앱 데이터 | `public/data` 아래 센터 색인과 정류장 검색 자료의 버전 일치, 전체 센터 파일 | 색인과 정류장 검색 자료, 저장 노선 변경 이력, 첫 센터 JSON의 응답과 `capacitor://localhost`, `https://localhost` 두 출처에 대한 CORS |

공개 주소 검사에는 리디렉션 없는 HTTP 200 응답이 필요하다. 검사에 실패하면 첫 오류를 출력하고 종료 코드 1을 반환한다. 해당 항목을 고친 뒤 같은 명령을 다시 실행한다. 로컬 검사만으로는 DNS, HTTPS, CORS를 확인할 수 없다. 검사 자체의 회귀 테스트는 `node --test scripts/check-domain.test.mjs`로 실행한다.

## Pages 프로젝트 전환

- 운영 웹과 앱의 기본 주소는 `https://shuttlemap.pages.dev`다. GitHub 저장소명은 기존 `mkjmk-alt/coupangshuttle`을 유지한다. 새 프로젝트는 기존 운영 D1을 `SKIP_DB`로 연결한다.
- 새 프로젝트는 정상적인 Pages 빌드 명령을 사용한다. 구 프로젝트의 빌드 명령에만 ` && node scripts/legacy-pages.mjs`를 덧붙인다. 기존 공개 화면은 경로와 쿼리를 유지해 307로 이동한다. 앱 자료, 관리 API, 저장 노선 이전 주소는 리디렉션 대상에서 제외한다. 이전 주소의 `/?transfer=1#saved-routes`에서 노선을 내보낼 수 있다.
- 기존 프로젝트가 관리용 비밀값을 보유하는 동안 새 프로젝트 운영 환경에서만 `SHUTTLE_EDITOR_BACKEND=https://coupangshuttle.pages.dev`를 지정한다. 관리 요청은 허용된 API와 HTTPS 호스트로만 전달한다. 독립 운영으로 이전할 때는 새 프로젝트의 `EDITOR_KEY`와 최소 권한 `GITHUB_TOKEN`을 함께 설정하고 `SHUTTLE_EDITOR_BACKEND`를 제거한 후 배포한다. 설치 앱과 저장 노선 이전까지 확인하기 전에 구 프로젝트를 삭제하지 않는다.
- 새 주소를 쿠팡 파트너스에 활동 채널로 등록한 후 새 프로젝트의 운영 환경에 `PARTNERS_SITE_HOST=shuttlemap.pages.dev`를 지정하고 재배포한다. 미설정 및 기존 도메인에서는 상품을 반환하지 않는다.
- 새 주소가 허용된 카카오 JavaScript 키를 등록하면 카카오 지도를 우선 표시한다. 미설정 또는 연결 실패 시 OpenStreetMap으로 표시한다.
