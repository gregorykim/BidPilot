# 문서 목차

마지막 현행 동작 대조: 2026-12-21. 새 작업은 아래 순서로 시작한다.

1. [저장소 작업 지침](../AGENTS.md): 이어서 코딩할 때 유지할 동작.
2. [현재 상태](STATUS.md): 구현 범위·실제 검증·미지원 범위.
3. [구조와 저장 위치](ARCHITECTURE.md): 변경할 코드와 데이터 경계.
4. [개발 절차](DEVELOPMENT.md)와 [품질 기준](QUALITY.md): 작업 유형별 검사·완료 조건.
5. [개선 과제](ROADMAP.md): 우선순위와 각 작업의 검증 목표.

## 사용·운영·자료 갱신

| 문서 | 역할 |
|---|---|
| [시작 안내](../README.md) | 실행 방법과 기능 개요 |
| [환경 설정](../SETUP.md) | API·LLM·파서·미리보기·운영 점검 |
| [고정 주소 터널](named-tunnel.md) | Cloudflare 이름 있는 터널로 주소 고정(수동 절차, 미검증) |
| [첨부 수량·견적](quantity-estimate.md) | 지원 형식·읽기 범위·중단/재개·수량 근거 |
| [장비·자재 자료](material-price-sources.md) | 공식 엑셀 조회·확보 상태, 정확 규격·연월·세금 기준 |
| [품셈·단가](estimate-pricing.md) | 직원 수정, 계산 범위, 출처·기준연도 갱신 |
| [회사 참고값 갱신](company-reference-update.md) | 공개 회사 자료를 다시 찾는 출처와 절차 |
| [회사 공개 자료 조사](company-public-research.md) | 수집한 공개 참고값과 증빙 한계 |
| [입찰 문헌 갱신](bid-knowledge-update.md) | RAG 원문·적용 조건·버전 관리 |

## 실제 검증과 회귀 입력

| 대상 | 현재 참고할 기록 | 과거 실패·조사 기록 |
|---|---|---|
| 광신고 팬·후드 | [개선 후 검증](drawing-validation-improved-2026-12-21.md) | [개선 전 실패](drawing-validation-2026-12-21.md) |
| 중앙대 GHP | [개선 후 검증·토큰](drawing-ghp-validation-2026-12-21.md) | [GHP 지원 전 별도 공고 평가 실패](drawing-holdout-cau-2026-12-21.md) |
| 중앙대 단가 | [자재 추가 적용](material-pricing-validation-2026-12-21.md) · [현재 초안 CSV](validation/cau-material-estimate-draft-2026-12-21.csv) | [인건비만 연결한 최초 결과](estimate-pricing-validation-2026-12-21.md) |

`validation/`의 JSON은 공개 원문 근거·실제 모델 추출·수동 확인 행을 고정한 재현 입력이다. `verify:*`는 이를 다시 계산하는 오프라인 회귀 검사다. 원본 PDF/XLSX를 새로 읽거나 모델을 다시 호출하는 검증과 구분한다.

## 역사 문서의 읽는 법

[초기 기획](../PROJECT.md), [외부 프로젝트 비교](../repository-review.md), [통합 전 README](history/readme-before-consolidation-2026-12-21.md), [통합 전 설정 안내](history/setup-before-consolidation-2026-12-21.md)는 당시 판단을 보존한다. 가격·연결 상태·‘미구현’ 설명을 현재 상태로 사용하지 않는다. 실제 코드와 현행 문서가 충돌하면 코드를 확인해 현행 문서를 정정하고 변경 이유를 남긴다.
