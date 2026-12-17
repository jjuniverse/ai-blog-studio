# AI Creator Studio v1 · 설정 및 운영

## 변경 사항

- 기존 GitHub Pages 주소는 유지. 기본 화면은 새 Creator Studio, 기존 편집기/로컬 초안/발행 기능은 `/ai-blog-studio/legacy/`에 보존.
- TodayPick: 티티의 공통 원본 → 버드 네이버 원고, 티티 티스토리 한국어/영어와 페이스북 게시물·카드뉴스, 피클 공통 숏폼(유튜브 쇼츠 및 페이스북 릴스 발행 이력 별도).
- Naru: 쇼츠 또는 긴 영상 작업을 피클에게 배정.
- Instagram 및 Naver Clip 제외. 작업 준비 시각은 KST 09:00 기본, 실제 에이전트 호출은 별도 예약 기능이 필요.
- 기존 유료 자동 자료 조사 Actions는 수동 실행으로 변경. RSS 수집과 과거 데이터는 그대로 유지.
- 새 비공개 원고는 D1에만 저장되며 public Git 저장소에 커밋하지 않는다.
- 기존 브라우저 localStorage 데이터는 변경하지 않음. 같은 브라우저/같은 origin에서 이전 편집기로 확인 및 백업할 수 있다. 기존 RSS 수집 기록은 새 UI의 발행 이력에 별도 표시. **기존 로컬 데이터 자동 D1 이전은 미구현**이며, 기기별 내보내기 및 검증 후 별도 이관 필요.
- 제목 정규화 후 동일 프로젝트 내 정확한 중복 제목은 저장 거절. 의미가 유사한 제목, 기존 RSS 발행물과의 자동 중복 비교는 미구현. 티티는 기존 발행 이력과 원본 목록을 확인해야 한다.

## 최초 설정 (Cloudflare 계정 관리자)

1. 배포 워크플로우는 기존 Cloudflare 계정에서 `creator-studio` D1을 찾아 재사용하며, 없으면 새로 생성합니다. 수동으로 만들려면 `npx wrangler d1 create creator-studio` (worker 디렉터리, 인증된 wrangler 사용).
2. 특정 DB를 직접 지정하고 싶으면 실제 database ID를 GitHub Settings → Secrets and variables → Actions → Variables 또는 production-worker 환경 변수의 `CREATOR_D1_DATABASE_ID`에 등록. DB ID는 비밀 키가 아니지만 실제 값을 추측하지 않는다.
3. 기존 Cloudflare API 토큰에 대상 Worker 배포 및 D1 마이그레이션 권한이 있는지 확인. 기존 Worker의 `STUDIO_PASSWORD`를 유지한다.
4. 각 AI 별 독립된 32바이트 이상 무작위 토큰을 Cloudflare Worker Secrets로 등록: `DOT_TOKEN`, `BIRD_TOKEN`, `PICKLE_TOKEN`, `PUBLISHER_TOKEN`. 예: `openssl rand -hex 32`로 각각 생성, `wrangler secret put DOT_TOKEN`처럼 대화형으로 입력. 토큰을 공개 저장소, 원고, 작업 프롬프트 기록 등에 노출하지 않는다. 토큰 제공은 해당 도구의 안전한 비밀 저장 기능 확인 후 진행.
5. 배포 워크플로우는 DB ID를 지정하거나 이름으로 조회·생성한 후 마이그레이션을 적용하고 Worker를 배포합니다. D1 권한이 없으면 실패하며 기존 Worker를 덮어쓰지 않습니다. 배포 완료 후 GitHub Pages 접속 및 새 공유 DB 로그인 확인. 이전 편집기는 계속 /legacy/ 경로에서 사용 가능합니다.
6. 에이전트 API 및 UI 테스트 후 각 도구의 실제 예약 실행(티티 07:00, 작업자 09:00 KST)과 외부 API 접근을 설정. 지원하지 않는 도구는 역할별 Studio 웹 UI에서 수동 처리. 아직 AI별 실제 예약·API 연결·SNS 발행 기능은 검증하지 않았다.

로컬 테스트: `node --test worker/test/creator.test.mjs` (Node 24 권장). 로컬 D1 실습은 위 설정 스크립트에 실제 로컬 개발용 DB ID를 지정하고 `wrangler d1 migrations apply CREATOR_DB --local --config wrangler.creator.toml` 사용. 로컬 UI와 Worker를 연결할 때만 `STUDIO_DEV_ORIGIN`을 해당 localhost origin으로 설정 (production에서는 미설정 유지), Next.js `NEXT_PUBLIC_CREATOR_API`를 로컬 Worker 주소로 설정.

## API 계약

Base: `https://todaypick-studio-api.jjuniverse-plant-lens.workers.dev/studio/v1`

관리자는 `X-Studio-Passphrase` 헤더, 작업자는 `Authorization: Bearer <role-specific-token>` 헤더. POST는 JSON. 역할별 토큰은 다른 역할의 큐/승인 권한이 없다. 브라우저 접속은 기존 GitHub Pages origin만 허용(명시적 개발 origin 제외).

### 티티 (source owner)

`GET /sources` 최근 원본 목록으로 중복 확인. `POST /sources` 원본 및 제작 작업을 한 트랜잭션으로 등록. 예시 (실제 원고와 검증한 출처로 교체):

```json
{
  "project": "todaypick",
  "title": "주제 제목",
  "body": "사실 검증을 마친 공통 원고와 콘텐츠 방향",
  "sources": [{"title": "공식 자료", "url": "https://example.com/source"}],
  "brief": "이미지 출처, 권리, 사용자 관점 및 플랫폼별 검수 기준",
  "availableAt": "2026-12-18T09:00:00+09:00"
}
```

Naru는 project=`naru`, format=`short` 또는 `long`. TodayPick 기본 5개 작업: naver, tistory, tistoryEn, facebookPost, video. 필요하면 `kinds`로 해당 일부만 요청. 중복 제목 저장은 409 및 기존 sourceId 반환. 출처 배열은 형식만 검증하므로 실제 출처/사실 검증 필수.

### 버드, 티티, 피클 (production)

`GET /jobs`: 자신의 실행 가능한 대기·만료 작업 조회. `POST /jobs/:id/claim` (빈 JSON 객체): 동시 실행 방지, 2시간 lease 반환. `leaseToken`을 비밀 작업 상태에 보관한다. `POST /jobs/:id/complete` 예시:

```json
{
  "leaseToken": "<claim response>",
  "result": {
    "title": "최종 제목",
    "body": "플랫폼용 원고, 설명, 해시태그",
    "notes": "검수 내용과 재사용 권리",
    "assets": [{"label": "완성 영상", "url": "https://example.com/video.mp4"}]
  }
}
```

영상은 반드시 결과물 HTTPS 링크가 필요. 파일 자체는 본 API가 업로드하지 않는다. 권한이 제한된 기존 파일 저장소의 유효한 다운로드 링크를 사용. 실패 시 `POST /jobs/:id/fail` (leaseToken, error). 만료된 토큰은 결과를 덮어쓸 수 없고 최대 3회 선점 후 관리자 재작업 요청 필요. 2시간 안에 완료할 수 없는 작업은 만료 이후 다른 실행과 충돌할 수 있으므로 장시간 렌더링은 별도 lease 연장 기능 필요.

### 관리자

`GET /workspace`, `POST /jobs/:id/approve` (review → approved), `POST /jobs/:id/retry` (failed/review/expired → pending). 승인 전에 저작권, 사실, AI 표시, 원고·영상 품질을 검수한다.

### 발행 담당 (Skydive 또는 사람)

`GET /jobs`: 승인된 결과물과 이미 기록된 발행 URL 확인. 실제 플랫폼에서 발행 후 (중복 발행 여부와 URL 확인), `POST /jobs/:id/publish`에 channel 및 url을 기록. 예: video 작업의 youtubeShorts 또는 facebookReels. 각 채널별 URL은 독립 저장. API가 플랫폼 게시 자체를 하지 않으며 실제 계정 소유권/발행 사실을 자동 검증하지 않는다. 발행 담당은 단일 작업자로 운용하고 플랫폼에서 기존 발행을 재확인한다. 동일 채널·URL의 기록은 중복 방지하고 같은 job/채널/URL 재요청은 성공 응답을 반환. 별도 원격 발행 API나 발행 선점/예약 구현은 이후 단계.

## 검수와 배포 범위

v1은 DB-backed 콘텐츠/작업 관리 기반. 통계 및 실제 수익 수집, 자동 미디어 업로드, Agent 간 직접 호출, MCP 통합, 알림, 편집/삭제, 전체 목록 페이지네이션, 의미 기반 중복 탐지는 후속 범위. 대시보드는 최근 원본 100개 및 관련 작업/발행 기록만 표시. 앱은 자동 정산이나 수익화 자격을 보장하지 않는다. 페이스북 수익화 정책 준수 및 독창성 검수 필요.
