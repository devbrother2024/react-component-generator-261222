# server/AGENTS.md

## Module Context

Bun 런타임에서 실행되는 AI provider 프록시. 프론트는 Vite 프록시(`/api` -> :3002)를 통해서만 접근한다.

## Tech Stack & Constraints

- 런타임은 Bun(`Bun.serve`, `process.env`). 외부 HTTP 라이브러리 없이 전역 `fetch`만 쓴다.
- 의존성 추가 없이 provider REST API를 직접 호출한다. (`server/index.ts:69`, `server/index.ts:99`)
- vitest가 `server/**/*.test.ts`를 jsdom 환경에서 실행한다. (`vite.config.ts:16-20`) 테스트 대상 모듈에서 `Bun` 전역을 참조하지 않는다.

## Implementation Patterns

- 새 로직은 `generator.ts`, `fallback.ts`처럼 순수 함수 모듈로 만들고 옆에 `*.test.ts`를 둔다. `index.ts`에는 라우팅과 provider 호출 조립만 둔다.
- Google 모델 우선순위는 `GOOGLE_MODELS` 배열 순서가 곧 폴백 순서다. (`server/index.ts:5`)
- 응답 파이프라인은 `provider 호출 -> stripCodeFences -> ensureRenderCall` 순서다. (`server/index.ts:183-188`)

## Testing Strategy

```bash
bun run test server    # server/ 테스트만 실행
```

- 순수 함수는 `describe/it`으로 케이스를 나눠 한국어 설명으로 작성한다. (`server/fallback.test.ts`)
- `index.ts`의 핸들러는 현재 테스트가 없다. 핸들러 로직을 바꾸면 해당 로직을 순수 모듈로 추출해 테스트한다.

## Local Golden Rules

- Security Boundary: Google API 키는 URL 쿼리에 들어간다. 이 URL을 로그, 에러 메시지, 응답에 포함하지 않는다. (`server/index.ts:99`) 에러에는 상태 코드만 담는다. (`server/index.ts:85`, `server/index.ts:112`)
- Hard Constraint: 에러 -> HTTP 상태 매핑은 `message.includes('503')`, `message.includes('429')` 문자열 매칭이다. provider 에러 메시지에는 반드시 상태 코드 숫자를 포함해야 한다. 메시지 형식을 바꾸면 503/429 안내가 500으로 떨어진다. (`server/index.ts:194-206`)
- Asymmetry: `provider` 기본값은 서버에서 `anthropic`(`server/index.ts:161`)이고 UI 초기값은 `google`(`src/App.tsx`)이다. 클라이언트가 항상 `provider`를 명시해 보내는 전제이므로 기본값을 바꿀 때 양쪽을 함께 확인한다.
- Do: 응답 JSON과 에러 응답 모두 `CORS_HEADERS`를 붙인다. 누락하면 브라우저에서 실패한다. (`server/index.ts:51-55`)
- Don't: 시스템 프롬프트의 규칙(import 금지, TS 문법 금지, `render()` 호출)을 완화하지 않는다. 미리보기가 깨진다. 후처리가 있어도 프롬프트 쪽을 지우지 않는다. (`server/index.ts:7-20`)
