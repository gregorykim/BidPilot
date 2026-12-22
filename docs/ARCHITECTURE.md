# 구조와 데이터 경계

기준일 2026-12-21. 의존성을 새로 추가하기 전에 아래 기존 경로를 확인한다.

## 실행 경로

| 영역 | 진입점 → 처리 모듈 | 저장·화면 |
|---|---|---|
| 로컬 앱 | `server.mjs`, `lib/origins.cjs` | `dashboard.html`/`app.js`, 사용 설명서 `guide.html`(`/guide`), 비밀번호·origin 검사 |
| 서버리스 화면 | `vercel.json` → `api/portal.js` | 로컬과 다른 실행 환경. 문서 기능 503 |
| 수집 | `scripts/collect.mjs`, `refresh.mjs`, `watch.mjs` → `collection-plan.cjs`, `collector.cjs`, `windows.cjs` | `data.cjs`, 수집본·구간 캐시 |
| 낙찰 목록·개찰 결과 | `scripts/collect-awards.mjs`(자동 수집 `refresh.mjs` 뒤에도 실행) → `awards.cjs`, `award-results.cjs`; 화면 요약 `award-stats.cjs` | `data/cache/awards/<월요일>.json`(7일 창), `data/cache/awards/notices/<공고ID>.json`(예비가격·개찰순위) |
| 수집 조정·호출 제한 | `collection-service.cjs`, `api-usage.cjs`, `cache.cjs` | 재시작 후 수집 필요/대기 판단·호출 기록 |
| 상세 | `notice-details-service.cjs` → `details.cjs`, `notice-view.cjs` | 저장 상세 읽기와 보충 요청 분리 |
| 회사·후보 | `company.js`, `company-registry.cjs`, `company-references.cjs`, `eligibility.js`, `recommendation-defaults.cjs`, `award-stats.cjs`(`/company-bids`) | 브라우저 프로필·공개 참고값·저장된 개찰 결과의 우리 투찰 |
| LLM 검토·추천 | `analysis-service.cjs`, `review-context.cjs`, `review-prompt.cjs`, `analyze.cjs`, `recommendation-service.cjs` | `llm-config.cjs`, `knowledge.cjs`, `data/knowledge/` |
| 첨부·견적 조정 | `estimate-service.cjs` → `attachment-store.cjs`, `document-parser.cjs`, `quantity.cjs` | `estimate.html`/`estimate.js`, manifest |
| 문서 파서 | `scripts/parse_attachment.py`, `drawing_regions.py`, `drawing_layout.py` | 격자·PDF 좌표·시트/셀 출처 |
| 도면 판독 | `drawing-scan.cjs` → `drawing-extract.cjs`, `drawing-page.cjs`, `drawing-sections.cjs`, `drawing-tables.cjs`, `drawing-ghp.cjs` | 페이지/표 진행·원문 근거·`llm-usage.cjs` |
| 품목 연결·수량 비교 | `drawing-identity.cjs`, `drawing-reconcile.cjs`, `drawing-coverage.cjs` | 내역 원수량과 별도의 비교 후보 |
| 가격 계산 | `estimate-pricing.cjs`, `material-pricing.cjs` + `data/pricing/` → `estimate-math.js` | 공개 단가 기본값·직원 수정·엑셀/CSV |
| 회사 과거 견적 후보 | `server.mjs` `/company-estimates` → `company-estimates.cjs` (기존 파서·`quantity.cjs`·`material-pricing.cjs` 후보 규칙 재사용) | `estimate.html` 업로드·목록·삭제, 행별 후보 선택 → 직원 수정값 |
| 첨부 원문 보기 | `server.mjs` `/estimate-document` → `estimate-service.documentView` (저장 추출본 + `document-parser.pageSizes`) | `document.html`·`document.js` (`/document-view`) |

표의 `lib/` 내 파일명은 해당 디렉토리를 기준으로 한다. `estimate-math.js`는 Node 테스트와 브라우저가 공유한다. 계산 로직을 화면과 서버에 따로 복제하지 않는다. LLM은 후보/근거를 추출하고 수량 비교·가격 계산은 코드로 검증한다.

## 저장 위치와 수명

| 위치 | 데이터 | 복구·주의 |
|---|---|---|
| `.env` | 키·모델·서버 설정 | Git 제외. 값 출력·커밋 금지 |
| `~/.bidpilot/account.json` | 관리자 비밀번호 해시 | 기본 위치. `BIDPILOT_ACCOUNT_DIR` 재정의 가능 |
| `~/.bidpilot/companies.json` | 회사 목록(회사명·사업자번호·지역)과 회사별 비밀번호 해시 | `lib/tenants.cjs`. 관리자 페이지(`admin.html`, `/admin`)로 관리. 없으면 첫 실행에 예전 단일 비밀번호 회사로 만듦 |
| `data/notices.json` | 샘플 목록 | 실데이터 없는 환경의 대체 자료 |
| `data/collected.json` | 마지막 성공 수집본·누적 공고·시각 | Git 제외. `BIDPILOT_DATA_FILE` 재정의 가능 |
| `data/cache/` | 구간·상세·LLM 응답·수집 실행 상태·API 사용량 | Git 제외. 함부로 전체 삭제하면 호출·비용·대기 상태에 영향 |
| `data/cache/estimates/<공고 ID 해시>/` | 원본·SHA 메타데이터·파싱·이미지·manifest | Git 제외. 작업 진행·판독 결과와 수량 출처 보존 |
| `data/private/companies/<사업자번호>/state.json` | 회사 정보·공고별 검토·관심 공고·견적 수정값(`bpEstimateDraft:<id>:<fingerprint>` 키) | Git 제외. 회사 단위 공유, 항목 단위 갱신·원자적 저장. 다른 회사 세션은 읽을 수 없음. 서버 PC 백업 대상 |
| `data/private/companies/<사업자번호>/company-estimates/` | 직원이 올린 회사 과거 견적 원본(`<SHA>.bin`)과 단가 있는 행 추출본(`<SHA>.json`) | Git 제외. 요청한 회사 폴더만 읽음(`AsyncLocalStorage` 문맥). 예전 `data/private/company-estimates/`는 첫 실행 때 기존 회사 폴더로 옮김. `BIDPILOT_PRIVATE_DIR`로 위치 변경. 화면 응답의 후보로만 사용하고 manifest·검증 보고서·LLM 입력에 넣지 않음. 삭제 버튼으로 원본과 추출본을 함께 지움 |
| `data/company-references.json` | 출처 있는 공개 회사 참고값 | 현재 직원 증빙과 구분 |
| `data/knowledge/`, `data/pricing/` | 검증한 문헌 요약·품셈·단가 카탈로그 | 출처·판본·유효일·버전과 함께 갱신 |
| `docs/validation/` | 공개 실제 사례의 고정 검증 입력·결과 | 과거 실패/기대값을 유지. 비공개 견적을 섞지 않음 |
| localStorage `bpProfile`, `bpReviews`, `jhBids`, `bpEstimateDraft:*` | 서버 저장이 없는 배포(Vercel)의 직원 입력 | 로컬 서버에서는 기존 회사 로그인 첫 화면에서 서버로 한 번 옮기고(서버 값 우선, 브라우저 값은 지우지 않음) `bpImported:<사업자번호>` 표시를 남김. 저장 경로는 `state.js`(`BidState`) |

로컬 캐시나 수집본은 운영 데이터다. 복구용 삭제를 하기 전에 보관본을 만들고 해당 키/작업만 재처리한다. 직원 초안은 먼저 엑셀 또는 CSV로 내보낸다. 로컬 서버의 직원 입력은 `data/private/companies/`와 `~/.bidpilot/`를 함께 백업한다. Vercel 배포의 브라우저 기록은 파일 백업에 포함되지 않는다.

## 시간·캐시·외부 호출

- 화면 일정·일일 호출량 경계는 한국시간. 데이터의 저장 시각은 형식을 확인하고 비교한다.
- 구간 응답 기본 캐시: 600초. 목록 재수집 생략: 마지막 성공 후 12시간. 상세: 기본 12시간. 동일한 설정이 아니다.
- 서버의 15분 확인 타이머는 `due`일 때만 수집 프로세스를 시작한다. 실패 재시도와 API 제한 대기 상태도 디스크에 남는다.
- 도면 모델 응답은 30일 캐시를 사용한다. 문서 SHA·모델·프롬프트/판독 버전 등 지문에 의존하므로 해당 코드 변경 시 키를 검토한다.
- 목록 GET과 상세 펼치기는 저장값을 읽는다. 상세 보충·분석 버튼·CLI는 작업별 외부 요청을 발생시킬 수 있다. 오프라인 `verify:*`와 실분석을 구분한다.
- 품셈/노임 카탈로그는 검증한 스냅샷이다. 웹페이지가 갱신됐다고 자동 변경되지 않는다.

## 변경에 민감한 경계

인증·origin·다운로드 허용 주소·파일 크기/형식·CSV 수식 처리는 서버와 서버리스 경로를 같이 확인한다. public 결과에 로컬 파일 경로나 비밀이 노출되지 않도록 한다. 브라우저 수정값을 새 manifest로 덮거나 LLM 입력으로 섞지 않는다. 공고 차수·파일 SHA·모델/알고리즘 버전이 바뀐 결과의 재사용 여부는 명시적으로 결정한다.
