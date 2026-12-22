// PreToolUse(Edit|Write|MultiEdit) 훅: 프로덕션 코드 수정 전에 TDD 규칙(.claude/rules/tdd.md)을 상기시킨다.
// 차단하지 않고(exit 0) additionalContext로 Claude에게 프롬프트만 주입한다.
const input = JSON.parse(await Bun.stdin.text())
const filePath: string = (input?.tool_input?.file_path ?? '').replaceAll('\\', '/')

const isSource = /\/(src|server)\/.+\.(ts|tsx)$/.test(filePath)
const isTest = /\.test\.(ts|tsx)$/.test(filePath)

if (!isSource || isTest) process.exit(0)

const reminder = [
  `[TDD 리마인더] ${filePath} 는 프로덕션 코드입니다. .claude/rules/tdd.md 규칙(Rigid)을 지키세요.`,
  '1. RED: 이 변경이 요구하는 동작 하나당 실패하는 테스트를 먼저 작성하고, 실제로 `bun run test`로 실행해 "기능 미구현" 사유로 실패하는 것을 확인한다.',
  '2. GREEN: 테스트를 통과시키는 최소한의 코드만 작성한다(YAGNI). 신규+기존 테스트 전체가 통과해야 한다.',
  '3. REFACTOR: green 상태에서 정리만 하고, 새 동작은 RED부터 다시 시작한다.',
  '4. 버그 수정은 버그를 재현하는 실패 테스트가 먼저다. 이미 테스트 없이 프로덕션 코드를 썼다면 삭제하고 RED부터 재시작한다.',
  '단, 타입 정의·설정·순수 UI(스타일/정적 마크업)·문서는 TDD 대상이 아니다. 판단이 애매하면 대상으로 취급한다.',
].join('\n')

console.log(
  JSON.stringify({
    hookSpecificOutput: { hookEventName: 'PreToolUse', additionalContext: reminder },
  }),
)
