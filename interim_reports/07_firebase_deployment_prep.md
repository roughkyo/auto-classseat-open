# Interim Report: Firebase 배포 준비

## 개요
이 보고서는 `magicarrayseat` 프로젝트의 Firebase Hosting 배포를 위한 준비 과정을 기록합니다.

## 수행 작업
1. **의존성 설치**: Firebase CLI 도구(`firebase-tools`)를 개발 의존성으로 추가할 예정입니다.
2. **설정 파일 생성**: Firebase 설정 파일(`firebase.json`, `.firebaserc`)을 생성합니다.
3. **스크립트 추가**: `package.json`에 배포를 편리하게 할 수 있는 `deploy` 스크립트를 추가합니다.

## 설정 세부 사항
- **프로젝트 아이디**: `magicarrayseat`
- **호스팅 경로**: `dist` (Vite 빌드 결과물 폴더)
- **배포 방식**: GitHub Actions 또는 CLI를 통한 수동 배포 지원

## 다음 단계
- [x] `firebase-tools` 설치
- [x] `firebase.json` 생성
- [x] `.firebaserc` 생성
- [ ] `npx firebase login` (사용자 수행 필요)
- [ ] `npm run deploy` 및 배포 테스트
