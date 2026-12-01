# 카드 가독성과 프로필 사진 기록 재검증

2026년 12월 2일 · 게시물 피드 → 상세 → 프로필 사진 기록, 공유 미디어 피드와 상세.

## 검증 범위

기능 수정 직후의 [main `01470a8`](https://github.com/angelos0424/fromistargram/commit/01470a84063e569380ae18d9f3d6633516410c0b)과 [디자인 수정본 `faf70c0`](https://github.com/angelos0424/fromistargram/commit/faf70c0a507573dd122728cb6fde2afc013c7681)를 비교했다. 프런트엔드는 React·Vite와 Tailwind CSS를 쓰며, 768px 미만에서 카드를 세 열로 배치한다. 색상과 타이포그래피는 [디자인 시스템](../../../DESIGN.md), 반응형 구현은 로컬 개발 문서 `docs/FRONTEND_GUIDE.md`와 `CLAUDE.md`를 참고했다. 캡처는 변경 후 앱을 로컬에서 실행한 화면이다. 계정 하나, 명암이 다른 시험 이미지, 서로 다른 날짜의 프로필 사진 세 장과 API 응답을 합성 데이터로 제공했다.

## 이용자에게 영향이 컸던 두 가지 변경

| 영향 | 변경 전 | 변경 후와 검증 |
| --- | --- | --- |
| **HIGH · 사진 위 글자를 읽을 수 없음** | 두 카드에서 유형과 날짜의 배경 스타일이 빌드된 CSS에 없었다. 흰 사진에서 흰 글자 대비가 1:1까지 내려갔다. | 유형과 날짜에 같은 불투명 배경 `#2D3748`과 흰 글자를 쓴다. 밝고 어두운 시험 이미지에서 관찰한 색 조합의 대비는 **11.99:1**이다. 좁은 카드에서는 날짜가 다음 줄로 내려간다. [MediaCardBadges](../../../frontend/src/components/common/MediaCardBadges.tsx) · [#99](https://github.com/angelos0424/fromistargram/issues/99) |
| **MEDIUM · 기록이 길수록 Tab을 반복해야 함** | 가로 목록의 사진마다 Tab이 멈췄고 방향키로 선택한 사진을 바꿀 수 없었다. | 선택한 사진 하나만 Tab으로 진입한다. 좌우 방향키·Home·End로 선택과 미리보기가 함께 바뀐다. Tab으로 목록을 나갈 수 있고, Escape로 닫으면 게시물의 ‘프로필 히스토리 보기’로 복귀한다. [ProfileHistoryTimeline](../../../frontend/src/components/post/ProfileHistoryTimeline.tsx) · [#100](https://github.com/angelos0424/fromistargram/issues/100) |

![1280px 데스크톱 게시물 피드에서 밝은 사진과 어두운 사진 위에 표시된 유형과 날짜](evidence/feed-desktop.png)

![320px 모바일 공유 미디어 피드에서 유형과 날짜가 두 줄로 배치된 모습](evidence/shared-mobile.png)

![데스크톱 게시물 위에 열린 프로필 사진 기록과 선택한 사진](evidence/profile-desktop.png)

## 분야별 점검

| 분야 | 살펴본 화면·상태 | 결과 |
| --- | --- | --- |
| 접근성 | 게시물 안에 열린 프로필 기록, 업로드 대화상자, 검색·날짜 필드. Tab·화살표·Home·End·Escape와 접근성 트리를 확인했다. | 사진 선택, 목록 이탈, 부모 창 복귀가 가능했다. |
| 레이아웃 | 320px 세 열의 배지, 1280px에서 명암이 다른 카드, 200% 확대 프로필 기록, 844×390 업로드 창 | 측정한 창과 배지에서 수평 잘림을 발견하지 못했다. |
| 문구 | 피드·공유 탭과 카드 분류명, 빈 검색 결과, 피드 요청 503 | 같은 자료 유형에 같은 한글 이름을 쓴다. 검색 결과가 비면 다른 계정이나 날짜를 제안하고, API 오류에는 ‘다시 시도’ 버튼을 표시했다. |
| 타이포그래피 | 유형·날짜의 계산된 글자 크기, 글자 줄바꿈, 프로필 옵션 날짜 | 작은 글자에 4.5:1 기준을 적용했다. 날짜 배지는 11px, 기록 날짜는 10.4px다. 200% 확대에서 사진을 선택할 수 있었다. |
| 색상 | 두 카드의 흰색·검은색 시험 이미지, 선택·미선택 프로필 날짜 | 카드 배지는 11.99:1. 라이트 테마의 프로필 날짜는 글자 `#465264`로, 흰 배경에서 7.92:1, 선택 배경 그라데이션의 양 끝에서 약 7.1:1이었다. |
| UI | 양 카드의 유형·날짜, 프로필 선택·미선택 상태, 외곽선, 업로드 미리보기 삭제 버튼 | 유형과 날짜가 분리되어 밝은 사진 위에서도 읽을 수 있다. 프로필 사진은 선택 상태와 전체 날짜를 함께 제공한다. |
| 모션 | 카드·이미지 hover, 설명의 노출, 피드·공유 로딩 상태 | 모션 줄이기 설정을 반영했다. 아래 검증 기록에서 실제 변형과 전환 시간을 확인할 수 있다. |

## 화면별 확인 방법

- **카드 너비와 대비** — 1280×900과 320×760에서 밝고 어두운 시험 사진을 게시물·공유 카드에 띄웠다. 계산된 글자색과 배경색을 읽어 상대 휘도로 대비를 구했다. 320px에서 ‘게시물’ 47px, ‘공유 미디어’ 71px, 날짜 74px였고 각 배지의 콘텐츠 너비와 표시 너비가 같았다. 문서에 가로 스크롤이 생기지 않았다. 데스크톱에서 7열을 선택한 뒤 640px로 줄이면 날짜 오른쪽 11.5px가 잘리는 경우도 발견했다. 열 선택기를 숨기는 너비에서는 3열을 사용하도록 고친 뒤 320·640·767px에서 3열, 768·820·1024·1280px에서 7열 복귀와 전체 문구 표시를 확인했다.
- **사진 기록 키보드 조작** — 게시물 상세에서 ‘프로필 히스토리 보기’를 열었다. 닫기 버튼에서 Tab으로 12월 1일 사진에 진입하고 →로 11월 1일, End로 10월 1일, Home으로 12월 1일을 선택했다. 각 단계에서 선택한 옵션 하나만 `aria-selected=true`와 `tabIndex=0`이었다. Tab은 닫기 버튼으로, Escape는 부모 창의 호출 버튼으로 이동했다.
- **스크린리더** — Debian 13의 Orca 48.1과 Chromium 156으로 프로필 기록을 열고 음성 합성기로 보낸 문구를 확인했다. Tab으로 진입하자 “프로필 이미지 타임라인 List with 3 items”와 12월 1일을 안내했다. 오른쪽 화살표·End·Home 순서로 11월 1일 → 10월 1일 → 12월 1일을 읽었고, 매번 포커스한 옵션의 `aria-selected`가 `true`였다. 다시 Tab을 누르면 닫기 버튼, Escape를 누르면 “프로필 히스토리 보기 button”을 안내했다.
- **모바일 공유 상세** — 320px에서 공유 카드를 열었을 때 대화상자의 이름은 ‘공유 미디어 상세’였고 사진과 본문이 표시됐다. 문서 너비는 320px였다. Escape로 닫자 해당 카드로 포커스가 돌아왔다.
- **200% 확대** — Chrome 탭의 실제 확대율을 2로 바꿨다. 뷰포트가 1280×813에서 640×406 CSS px로, 장치 픽셀 비율이 1에서 2로 바뀌었다. 문서 폭은 640 CSS px였고, 프로필 기록으로 들어가 →로 11월 1일 사진을 선택했다.
- **모션 줄이기** — 설정을 켠 상태에서도 수정 전 피드에서 포인터를 올리면 카드가 200ms, 사진이 300ms 동안 움직였다. 최종 빌드에서는 두 카드와 이미지 모두 변형이 `none`, 전환 시간이 `0s`였다. 설명은 포커스 또는 hover 때 즉시 표시하며, 로딩 자리표시자의 맥동은 일반 모션 설정에서만 실행한다. [게시물 카드](../../../frontend/src/components/feed/PostCard.tsx) · [공유 카드](../../../frontend/src/components/shared/SharedMediaCard.tsx) · [로딩 그리드](../../../frontend/src/components/feed/PostGrid.tsx)
- **자동 검사** — `pnpm --filter @fromistargram/frontend lint`, `pnpm --filter @fromistargram/frontend test --run`, `pnpm --filter @fromistargram/frontend build` 통과. 프런트 테스트 24개에는 중첩 대화상자의 포커스 처리와 사진 기록의 키보드 탐색이 포함된다.

## 10월 지적 9건의 현재 상태

아래 9건의 첫 수정은 모두 [PR #87](https://github.com/angelos0424/fromistargram/pull/87)에 들어갔다. 10월 당시의 브라우저 결과와 이번에 다시 실행한 검사를 구분했다. [최초 디자인 리뷰](../2026-10-23/03-design.md) · [10월 수정 후 화면·검사](../2026-10-23/07-remediation-results.md)

| 항목과 기존 이슈 | 현재 상태 | 근거와 남은 확인 |
| --- | --- | --- |
| D-01 업로드 창 상·하단 잘림 [#74](https://github.com/angelos0424/fromistargram/issues/74) | 해결, 브라우저 확인 | [Dialog](../../../frontend/src/components/common/Dialog.tsx)는 포털과 `100dvh` 최대 높이를 쓰고, [UploadModal](../../../frontend/src/components/common/UploadModal.tsx)은 본문만 스크롤한다. 합성 PNG 세 개를 선택해도 320×760에서 닫기·하단 버튼이 118~162px·596~642px, 844×390에서 28~72px·316~362px 안에 들어왔다. 다수 파일로 가로 화면에서 200% 확대했을 때의 버튼 위치는 확인하지 못했다. |
| D-02 업로드 창 키보드·이름 [#75](https://github.com/angelos0424/fromistargram/issues/75) | 해결, 브라우저·테스트 확인 | 320px에서 키보드로 업로드를 열면 ‘미디어 업로드 닫기’에 포커스했고 Escape로 닫자 ‘업로드’로 돌아왔다. [Dialog 테스트](../../../frontend/src/components/common/__tests__/Dialog.test.tsx)에서 포커스 가두기, 배경 접근 차단, Escape로 닫기, 호출 버튼 복귀를 재검증했다. 운영체제의 파일 선택 대화상자는 범위 밖이다. |
| D-03 중첩 창의 키보드 충돌 [#76](https://github.com/angelos0424/fromistargram/issues/76) | 해결 | [게시물 상세](../../../frontend/src/components/feed/PostModal.tsx)의 프로필 창과 전체화면이 공통 Dialog를 사용한다. 중첩 창에서 Escape를 누르면 호출 버튼으로 돌아오는 경로를 [회귀 테스트](../../../frontend/src/components/feed/__tests__/PostModal.test.tsx)로 확인했다. 실제 브라우저에서도 하위 창만 닫혔다. 사진 목록 내부의 이동은 [#100](https://github.com/angelos0424/fromistargram/issues/100)에서 별도로 수정했다. |
| D-04 파스텔 선택 버튼 대비 [#77](https://github.com/angelos0424/fromistargram/issues/77) | 해결, 선언 색상 기준 | [활성 버튼](../../../frontend/src/index.css)의 글자 `#2D3748`과 하늘·민트·보라 그라데이션 정지점의 대비는 각각 6.62:1, 8.32:1, 5.48:1이다. 모든 hover·focus 상태와 다크 모드에서의 픽셀은 미검증이다. [#99](https://github.com/angelos0424/fromistargram/issues/99)는 사진 위 배지를 다룬다. |
| D-05 필터 선택·입력 이름·포커스 [#78](https://github.com/angelos0424/fromistargram/issues/78) | 해결, 소스 확인 | [계정](../../../frontend/src/components/account/AccountStrip.tsx)과 [정렬·분류](../../../frontend/src/routes/FeedPage.tsx)는 `aria-pressed`로 현재 선택을 전달한다. 검색에는 이름이 있고, [날짜 필드](../../../frontend/src/components/filter/FiltersPanel.tsx)는 시작·종료 레이블과 포커스 테두리를 갖는다. 필터 전부를 스크린리더로 순회하지는 않았다. |
| D-06 파일 삭제가 hover에 종속 [#79](https://github.com/angelos0424/fromistargram/issues/79) | 해결, 브라우저·테스트 확인 | [파일별 삭제 버튼](../../../frontend/src/components/common/upload/PreviewGrid.tsx)은 항상 표시되며 44×44 CSS px이고 파일명이 접근 가능한 이름에 포함된다. 실제 브라우저에서 두 번째 버튼에 포커스를 주고 Space를 누르자 해당 파일 하나만 사라졌고 다음 삭제 버튼이 포커스를 받았다. [업로드 테스트](../../../frontend/src/components/common/__tests__/UploadModal.test.tsx)도 통과했다. |
| D-07 관리자 화면 모바일 배치 [#80](https://github.com/angelos0424/fromistargram/issues/80) | 이번 브라우저 미검증 | [관리 메뉴](../../../frontend/src/components/admin/AdminLayout.tsx)와 [수동 업로드 폼](../../../frontend/src/routes/admin/AdminUploadsPage.tsx)에 작은 화면의 세로 배치를 유지했다. 10월에는 390px에서 본문 358px, 문서 너비 390px였다. 이번에는 관리자 계정으로 재측정하지 않았다. |
| D-08 고정 헤더 높이 [#85](https://github.com/angelos0424/fromistargram/issues/85) | 구조 변경 확인, 이용 효과 미검증 | [AppShell](../../../frontend/src/components/layout/AppShell.tsx)은 제목·현재 필터·검색 도구를 고정하고 계정·날짜 영역을 본문에 둔다. 개편 전후 첫 화면에서 보이는 자료 면적과 필터 조작 횟수는 비교하지 않았다. |
| D-09 분류 용어·공통 UI 규칙 [#86](https://github.com/angelos0424/fromistargram/issues/86) | 구현 확인, 사용자 검증 미실시 | [피드 탭](../../../frontend/src/routes/FeedPage.tsx)은 ‘전체·게시물·스토리·공유 미디어’로 이동한다. 단일 자료의 카드 배지에도 필터와 같은 용어를 사용한다. 공통 버튼·포커스·오류 색은 [스타일시트](../../../frontend/src/index.css)에 있다. 처음 방문한 사람이 공유 업로드를 찾는 데 걸리는 시간은 측정하지 않았다. |


## 판정과 확인 범위

**Approve · 위에서 검증한 공개 피드·공유 카드·프로필 기록에 적용한다.** 작은 화면에서 유형·날짜를 읽고, 키보드로 과거 사진을 선택한 뒤 게시물로 돌아오는 경로가 통과했다. 이용자가 실제 사진과 긴 본문을 볼 때의 읽기 속도, 첫 방문자의 탐색 시간, iOS VoiceOver와 Android TalkBack은 이번 검사에 포함하지 않았다. [디자인 재검증 이슈 #101](https://github.com/angelos0424/fromistargram/issues/101)
