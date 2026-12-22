# AGENTS.md

## Operational Commands

패키지 매니저는 bun 고정. npm/yarn/pnpm 사용 금지 (`bun.lock` 기준).

```bash
bun run dev        # API(bun --watch, :3002) + Vite(:5173) 동시 실행
bun run test       # vitest run (src/ + server/ 전체)
bun run lint       # eslint .
bun run build      # tsc -b && vite build
```

- 테스트는 반드시 `bun run test`로 실행한다. `bun test`는 Bun 내장 러너를 호출해 vitest 설정(jsdom, setupFiles)을 무시한다.
- 변경 후 최소 `bun run test`, `bun run lint`, `bun run build`를 통과시킨 뒤 완료로 보고한다.

## Golden Rules

### Immutable

- API 키 값을 클라이언트 응답, 로그, 에러 메시지에 절대 노출하지 않는다. `/api/config`는 키 존재 여부(boolean)만 반환한다. (`server/index.ts:147-153`)
- `.env`는 커밋하지 않는다. (`.gitignore`) 워크트리에는 `.worktreeinclude`가 복사한다.
- 민감 파일(`.env`, `.env.*`, `*credential*`, `*secret*`, `*.pem`, `*.key`, SSH/AWS 설정 등)은 읽기·수정·출력·검색 결과 인용을 모두 금지한다. `.claude/settings.json`의 `permissions.deny`가 차단하며, 이 목록을 삭제·완화하거나 Bash(`cat`, `printenv` 등)로 우회하지 않는다. 키 설정 여부 확인이 필요하면 `/api/config`의 boolean 응답을 쓴다.
- 포트 3002는 두 곳에 있다. 바꾸면 반드시 함께 수정한다. (`server/index.ts:139`, `vite.config.ts:11`)

### Do's & Don'ts

- Do: 서버 로직 중 테스트가 필요한 것은 `server/generator.ts`, `server/fallback.ts`처럼 부수효과 없는 순수 모듈로 분리한다. `server/index.ts`는 `Bun.serve`를 실행하므로 import하면 서버가 뜬다. (`server/generator.ts:1-2`, `server/index.ts:138`)
- Do: 사용자 대면 문자열은 한국어로 작성한다.
- Do: 타입 전용 import는 `import type`을 쓴다. (`verbatimModuleSyntax`, `tsconfig.app.json`)
- Don't: `enum`, `namespace`, 생성자 파라미터 프로퍼티를 쓰지 않는다. (`erasableSyntaxOnly`, `tsconfig.app.json`)
- Don't: 미사용 변수/파라미터를 남기지 않는다. 빌드가 실패한다. (`noUnusedLocals`, `noUnusedParameters`)
- Do: 코드를 생성·수정하는 작업을 마치면 사용자에게 완료 보고하기 전에 `evaluator` 서브 에이전트(`.claude/agents/evaluator.md`)를 호출한다. 변경 파일 경로와 작업 의도를 넘기고, 확정된 결함은 수정한 뒤 보고한다. evaluator는 읽기 전용이라 테스트·린트·빌드는 메인 에이전트가 실행한다.
- Don't: 요청 없이 `git push`, 강제 푸시, `--no-verify`를 하지 않는다.

### 팀 고유 규칙 (코드 근거)

- Hard Constraint: 미리보기는 react-live `noInline` 모드라서 생성 코드 끝에 `render(<Component />)`가 없으면 아무것도 그려지지 않는다. 생성 코드는 import 없이 전역 `React`만 쓰고 순수 JS여야 한다. (`server/generator.ts:12-15`, `server/index.ts:11-20`, `src/components/LivePreview.tsx`)
- Double Defense: 같은 위험을 시스템 프롬프트와 후처리 두 곳에서 막는다. 한쪽만 지우면 재발한다. 코드펜스는 프롬프트 규칙(`server/index.ts:16`)과 `stripCodeFences`(`server/index.ts:188`), render 호출은 프롬프트 규칙(`server/index.ts:12`)과 `ensureRenderCall`(`server/index.ts:188`)이 각각 담당한다.
- Asymmetry: Google 경로에만 모델 폴백(`GOOGLE_MODELS`)과 `MAX_TOKENS` 잘림 검사가 있고, Anthropic 경로에는 없다. 한쪽 provider를 고칠 때 다른 쪽에 같은 처리가 필요한지 확인하되, 자동으로 대칭을 맞추지 않는다. (`server/index.ts:5`, `server/index.ts:123`, `server/index.ts:68-96`)
- Test Boundary: 테스트는 순수 함수(`server/fallback.test.ts`, `server/generator.test.ts`)와 `PromptInput`에만 있다. HTTP 핸들러, `useComponentGenerator`, `ComponentCard`는 테스트가 없으므로 수정 시 수동 확인 또는 테스트 추가가 필요하다.

## Project Context

프롬프트를 받아 AI가 React 컴포넌트 코드를 생성하고 미리보기/코드를 보여주는 도구.

Tech Stack: React 19, TypeScript 5.9, Vite 8, Bun(API 서버), react-live, Vitest + Testing Library.

## Standards & References

- 실행 방법과 기능 설명은 `README.md` 참조.
- 커밋: `<feat|fix|refactor|chore>: <한국어 요약>` 형식. `/commit` 스킬(`.claude/skills/commit/SKILL.md`)을 따른다.
- UI 테마는 클래식 Mac + 앰버 CRT 컨셉이다. 색상/폰트는 `src/index.css`의 `:root` 변수만 사용하고 하드코딩하지 않는다.
- Maintenance Policy: 이 문서의 규칙과 코드가 어긋난 것을 발견하면 임의로 따르지 말고 업데이트를 제안한다.

## Context Map

- **[서버/API 수정](./server/AGENTS.md)** — provider 호출, 모델 폴백, 응답 정규화, 에러 매핑 작업 시.
- **[프론트엔드/UI 수정](./src/AGENTS.md)** — 컴포넌트, 훅, 스타일, 프론트 테스트 작업 시.
