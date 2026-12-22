# 설정과 운영

현행 안내: 2026-12-21. 기능 범위와 실제 검증은 [현재 상태](docs/STATUS.md), 개발은 [문서 목차](docs/README.md)를 확인한다. 아래 명령은 저장소 루트에서 실행한다.

## 1. 환경 파일과 실행

Node.js 22 이상이 필요하다. 기존 `.env`는 덮어쓰지 않는다.

```sh
[ -f .env ] || cp .env.example .env
chmod 600 .env
npm run doctor
npm start
```

[로컬 앱](http://127.0.0.1:8787/)에서 첫 관리자 비밀번호를 설정한다(`~/.bidpilot/account.json`, 해시). 관리자로 로그인하면 `/admin`에서 회사(회사명·사업자번호·지역)를 추가하고 회사별 비밀번호를 정하거나 재설정한다(`~/.bidpilot/companies.json`, 해시). 직원은 로그인 화면에서 회사를 고르고 회사 비밀번호를 넣는다. 비밀번호는 빈 값 이외의 형식 제한이 없다. 로그인 화면은 등록된 회사 이름 목록을 로그인 전에도 보여준다. 예전 단일 비밀번호 설치는 첫 실행 때 그 비밀번호가 관리자 비밀번호로 남고 `data/company-references.json`의 회사가 같은 비밀번호로 등록된다. 관리자 페이지 경고에 따라 관리자 비밀번호를 바꾼다. 회사 삭제 기능은 없다. 키·비밀번호는 채팅·Git에 넣지 않는다. `doctor`는 설정 유무를 표시하며 기본 실행은 네트워크 요청을 보내지 않는다. 시스템 환경변수는 `.env`보다 우선한다. 실행 중 서버는 코드/환경 변경 후 재시작한다.

## 2. 공공데이터

[조달청 나라장터 입찰공고정보서비스](https://www.data.go.kr/data/15129394/openapi.do)를 활용 신청하고 승인된 기능과 일일 트래픽을 확인한다. 일반 인증키 **Decoding**을 `.env`에 입력한다. Encoding 키를 다시 인코딩하지 않도록 한다.

```dotenv
DATA_GO_KR_SERVICE_KEY='본인의_Decoding_키'
```

사용 중인 공사 목록 주소는 `https://apis.data.go.kr/1230000/ad/BidPublicInfoService02/getBidPblancListInfoCnstwk02`다. 승인 서비스 버전이 다르면 `.env.example`의 `DATA_GO_KR_BID_ENDPOINT` 안내와 활용 신청 상세를 대조한다.

```sh
npm run collect
# 저장된 마지막 성공 시각을 존중하며 목록만 수집
npm run refresh
# 프로세스 실행 중 기본 12시간 간격
npm run collect:watch
# 조건에 맞는 후보 중 한 주기 기본 최대 5건의 부족한/만료된 상세 보충
npm run enrich
# 지정한 공고 상세
npm run enrich -- R26BK01904697-000
```

수집본은 `data/collected.json`에 저장하며 없으면 샘플을 표시한다. 마지막 성공 후 12시간 이내면 수집을 생략하며 서버 재시작 후에도 적용된다. 최초/일일 대조는 최근 6일, 중간 수집은 마지막 성공과 6시간 겹치는 구간을 조회하고 전체 페이지를 대조한다. 기본 6시간 구간을 실패 시 분할하며 한도 응답에는 계속 재시도하지 않는다. 6일 이상 중단된 구간의 자동 복구는 미지원이다.

서버 시작과 실행 중 15분마다 수집 필요 여부를 확인하나, 실제 수집은 위 간격·실패 대기·쿼터 대기를 따른다. `refresh`는 상세/LLM을 자동 실행하지 않는다. 상세 펼치기는 저장값만 읽고 **부족한 항목만 조회** 또는 명시적 `enrich`에서 보충한다. 결과 0건을 제한 없음으로 해석하지 않는다.

설정 구분:

| 변수 | 기본 | 역할 |
|---|---|---|
| `BIDPILOT_COLLECTION_INTERVAL_HOURS` | 12시간 | 마지막 성공 후 목록 재수집 생략 |
| `BIDPILOT_CACHE_TTL_SECONDS` | 600초 | 개별 구간 응답의 캐시 |
| `BIDPILOT_DETAIL_TTL_HOURS` | 12시간 | 공고 상세 캐시 |
| `BIDPILOT_DETAIL_BATCH_SIZE` | 5건 | 명시적 상세 배치 후보 수 |

일일 트래픽은 발급/승인 조건에 따라 다르다. 사용 화면의 API 기록은 이 앱이 기록한 요청이며 같은 키를 사용하는 다른 앱의 전체 호출량을 알 수 없다. 인증키 설정됨은 실제 호출 성공을 의미하지 않는다. `400`은 승인 버전/기능·기간·매개변수를, 요청 한도는 대기 시각과 포털 사용량을 확인한다. 갱신 실패에도 마지막 성공본을 보존한다. 해결을 위해 전체 캐시·수집본부터 지우지 않는다.

## 3. LLM

사내 Ollama를 직접 사용할 수 있다. 이 주소와 모델은 현재 프로젝트에서 사용한 설정 예시이며 실행 시 가용성은 따로 확인한다.

```dotenv
LLM_BASE_URL='http://172.16.30.205:11434/v1'
LLM_API_KEY='ollama'
LLM_MODEL='muse-glimmer-1.5:latest'
LLM_ALLOW_HTTP='true'
LLM_TIMEOUT_SECONDS='180'
```

`ollama`는 인증 없는 Ollama에서 쓰는 더미 값이며 인증을 추가하지 않는다. 외부 연결은 HTTPS를 기본으로 하며 신뢰하는 사내 HTTP만 명시적으로 허용한다. Ollama 자체를 Cloudflare 터널로 공개할 필요는 없다. 원격 서버가 `127.0.0.1:11434`에만 수신하면 다른 PC에서 접속할 수 없으므로 서버의 수신 주소·방화벽·내부망 경로를 관리자가 확인한다.

```sh
npm run doctor
# 인증된 /models 요청. 실제 추론 가능 여부/쿼터 보장은 아님
npm run doctor -- --check-llm
# 실제 공개 공고 검토. 모델 요청 발생 가능
npm run analyze -- R26BK01904697-000
```

화면의 LLM 검토·후보 비교·도면 분석도 사용 가능하다. completion·vision 검증 이력은 [현재 상태](docs/STATUS.md)와 실제 보고서에 있다. 모델 `latest` 태그의 내용이 바뀌면 같은 ID라도 성능이 달라질 수 있어 다시 평가한다. 회사 직원 입력·내부 견적·검토 사유는 모델 입력에 포함하지 않는다. 문헌 검색 범위와 갱신은 [RAG 안내](docs/bid-knowledge-update.md)를 따른다.

FreeLLMAPI 또는 다른 OpenAI 호환 게이트웨이를 쓰려면 해당 서비스의 `/v1` 주소·API 키·정확한 고정 모델 ID로 바꾼다. FreeLLMAPI는 별도 설치/운영 서비스이며 상위 제공자의 키·쿼터도 필요하다. [프로젝트 공식 안내](https://github.com/tashfeenahmed/freellmapi)를 참고하고 자동 라우팅 대신 모델을 고정한다. BidPilot은 이를 자동 설치하지 않는다.

## 4. 문서 파서와 견적

Python 3와 Poppler(`pdftotext`, `pdftoppm`, `pdfinfo`)가 필요하다. uv 또는 가상환경의 pip로 준비한다.

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements-docs.txt
npm run doctor -- --check-docs
```

Ubuntu는 Poppler가 없으면 `poppler-utils` 패키지를 설치한다. `.venv/bin/python`을 자동 선택하며 필요 시 `BIDPILOT_DOC_PYTHON`, `BIDPILOT_PDFTOPPM`, `BIDPILOT_PDFINFO`를 지정한다. GLIBC 오류가 나는 번들 대신 `/usr/bin/pdftoppm` 등 시스템 도구를 사용한다.

[첨부 사용·제한·캐시 안내](docs/quantity-estimate.md)와 [품셈·단가 계산/갱신](docs/estimate-pricing.md)을 따른다. 원본 읽기·모델 분석에는 시간이 걸리고 요청이 발생할 수 있다. 기존 원본·파싱·분석을 재사용하며 전체 캐시를 지우고 다시 시작하지 않는다. 기본 전체 도면 한도는 `BIDPILOT_DRAWING_MAX_PAGES=200`이다. 미처리 범위는 처리 완료와 구분한다.

## 5. Cloudflare 임시 미리보기

Node.js와 `cloudflared` 설치 후 실행한다.

```sh
./publish.sh
# 다른 포트
./publish.sh 8788
```

로컬 서버와 터널을 함께 실행하고 HTTPS 임시 주소를 표시한다. 첫 실행은 터미널에서 비밀번호를 설정한다. 사용 중인 다른 프로세스는 종료하지 않는다. Ctrl+C는 이 스크립트가 시작한 서버와 터널을 종료한다. 고정 도메인·Cloudflare 계정은 필요하지 않다. 코드 변경은 `./publish.sh --reload`로 주소를 유지한 채 반영한다. 주소를 아예 고정하려면 [이름 있는 터널](docs/named-tunnel.md)을 쓴다.

수동 터널은 `PORT`와 정확한 HTTPS origin의 `BIDPILOT_PUBLIC_ORIGIN`을 지정한다. 주소별로 브라우저 데이터가 분리되므로 새 임시 주소에서 회사/검토/견적 입력이 보이지 않을 수 있다. 서버 파일 백업과 브라우저 기록 백업은 별개다.

## 6. Vercel과 저장

Other 프리셋, 저장소 루트, `vercel.json`의 `public` 출력 설정을 사용한다. `BIDPILOT_PASSWORD`(빈 값 이외 제한 없음), 별도 `BIDPILOT_SECRET`(32자 이상)을 배포 환경에 설정한다. 키/비밀번호를 바꾼 뒤 재배포한다. `BIDPILOT_USER`는 사용하지 않는다. 로그아웃은 해당 쿠키를 지우며 복사된 쿠키는 최대 8시간 유효하므로 전체 세션을 무효화하려면 비밀키를 변경한다.

Vercel은 로컬 계정 파일과 로그인 시도 제한을 공유하지 않는다. 문서 분석·상주 수집·로컬 캐시의 영구 운영은 이 구성에서 지원하지 않는다. 기본 샘플 미리보기와 실제 로컬 운영을 혼동하지 않는다. 데이터 저장·백업 경계는 [구조 안내](docs/ARCHITECTURE.md), 작업 후 검증은 [품질 기준](docs/QUALITY.md)을 따른다.
