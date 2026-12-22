# src/AGENTS.md

## Module Context

React 19 SPA. `App.tsx`가 상태를 소유하고, `useComponentGenerator` 훅이 `/api/generate` 호출과 결과 목록을 관리한다.

## Tech Stack & Constraints

- 스타일은 일반 CSS 두 파일이다. 디자인 토큰은 `index.css`의 `:root`, 레이아웃/컴포넌트 스타일은 `App.css`. CSS-in-JS, Tailwind, 외부 UI 라이브러리를 추가하지 않는다.
- 폰트는 갈무리(Galmuri11, GalmuriMono11)를 `index.html`의 CDN 링크로 로드한다. 폰트 변수는 `--font-ui`, `--font-code`.
- 미리보기 렌더링은 `react-live`만 사용한다. (`src/components/LivePreview.tsx`)

## Implementation Patterns

- 창 형태 UI는 `.window` > `.window-title` > `.window-body` 구조를 재사용한다. (`App.tsx`, `ComponentCard.tsx`)
- 버튼은 공통 규칙(2px 테두리, 하드 그림자, `:active` 시 이동)을 `App.css`의 버튼 공통 셀렉터 목록에 클래스를 추가하는 방식으로 상속한다.
- 컴포넌트는 `src/components/`에 named export, 훅은 `src/hooks/`, 공용 타입은 `src/types/index.ts`.

## Testing Strategy

```bash
bun run test src       # src/ 테스트만 실행
```

- Testing Library + user-event로 역할(role)과 접근 가능한 이름으로 요소를 찾는다. (`src/components/PromptInput.test.tsx`)
- DOM 정리는 `src/test/setup.ts`의 `afterEach(cleanup)`이 담당한다.

## Local Golden Rules

- Test Boundary: `PromptInput.test.tsx`가 버튼 이름 `컴포넌트 생성`과 `생성 중...`을 문자열로 조회한다. 이 문구를 바꾸면 테스트가 깨지므로 문구와 테스트를 함께 수정한다. (`PromptInput.tsx`, `PromptInput.test.tsx:7,23`)
- Security Boundary: API 키는 `App.tsx`의 로컬 state에만 둔다. localStorage, 쿼리스트링, 로그에 저장하지 않는다. provider를 바꾸면 키를 비운다. (`App.tsx`의 `handleProviderChange`)
- Hard Constraint: 서버 호출은 상대 경로 `/api/...`만 쓴다. 절대 URL을 쓰면 Vite 프록시를 우회해 CORS/포트 문제가 생긴다. (`src/hooks/useComponentGenerator.ts:23`, `vite.config.ts:9-14`)
- Do: 새 색상은 `index.css`의 `:root` 변수로 추가하고 사용한다. 이미 정의된 `--ink`, `--amber`, `--coral`, `--platinum`, `--paper`, `--desk`를 먼저 재사용한다.
- Do: 키보드 포커스는 전역 `:focus-visible` 규칙이 처리한다. 요소별로 `outline: none`을 넣지 않는다. (`src/index.css`)
- Don't: 정지 상태에서 움직이는 장식 애니메이션을 추가하지 않는다. 움직임은 로딩 진행 바 하나뿐이며 `prefers-reduced-motion`에서 멈춘다. (`App.css`의 `.loading-bar`)
