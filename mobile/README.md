# 물류센터 셔틀맵 모바일 앱

현재 물류센터 셔틀맵의 공개 JSON과 파스텔 테마를 사용하는 React + Capacitor 앱입니다. 공개 홈페이지를 단순히 WebView로 여는 방식이 아니라, 앱 화면을 설치 파일에 포함하고 선택 센터 자료를 별도로 읽습니다.

## 개발 실행

```bash
cd mobile
npm install
cp .env.example .env.local
npm run dev
```

`VITE_KAKAO_APP_KEY`가 있으면 카카오 지도를 우선 사용하고, 키가 없거나 카카오 지도 연결에 실패하면 OpenStreetMap 지도가 자동으로 표시됩니다. 두 지도 모두 유효한 좌표가 있는 정류장에 마커를 표시합니다. 카카오 지도를 사용하려면 카카오 개발자 콘솔에서 앱 환경을 등록하고 키를 입력해야 하며, 대체 지도의 배경 타일은 네트워크 연결이 필요합니다.

## 빌드와 네이티브 프로젝트 동기화

```bash
npm test
npm run build
npm run cap:sync
```

iOS 프로젝트는 `ios/App/App.xcodeproj`, Android 프로젝트는 `android/`에 생성됩니다. 서명과 스토어 배포 설정은 각 개발자 계정에서 별도로 준비해야 합니다.

```bash
npm run cap:open:ios
npm run cap:open:android
```

## 앱 데이터 동작

- `/data/shuttle_index.json`을 먼저 받고, 사용자가 고른 센터의 `/data/centers/{code}.json`만 받습니다.
- 마지막 정상 인덱스와 센터 자료를 기기에 저장합니다. 네트워크 실패나 잘못된 JSON은 정상 캐시를 덮어쓰지 않습니다.
- 저장한 노선과 최근 선택은 로그인 없이 기기에 보관합니다. 인덱스 요청이 실패해도 내 셔틀에서 즐겨찾기를 확인할 수 있습니다.
- 오프라인에서도 저장한 시간표와 정류장을 볼 수 있고, 배경 지도 타일(OpenStreetMap·카카오)은 네트워크가 필요합니다.
- 카카오 키가 없는 개발·테스트 환경에서도 OpenStreetMap 배경, 확대·축소, 정류장 마커를 확인할 수 있습니다. 지도 타일은 OpenStreetMap 사용 정책과 출처 표기를 따릅니다.
- 위치·공유는 사용자가 버튼을 눌렀을 때만 요청합니다.

## 확인된 범위

- 모바일 웹 번들: `npm test`, `npm run build` 통과.
- iOS: Xcode 시뮬레이터용 서명 없는 Debug 빌드와 앱 실행 확인.
- Android: Java 21 환경에서 `assembleDebug` 통과. 생성 APK는 `android/app/build/outputs/apk/debug/app-debug.apk`입니다.
- 실제 카카오 지도, 위치 권한, 외부 지도 앱, 스토어 서명·제출은 각 키·기기·개발자 계정에서 추가 확인해야 합니다.
