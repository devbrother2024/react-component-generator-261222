// PreToolUse(Bash) 훅: `git commit` 실행 전 전체 테스트를 돌리고, 하나라도 실패하면 차단한다.
// exit 2 = 도구 호출 차단 (stderr가 Claude에게 전달됨)
const input = JSON.parse(await Bun.stdin.text())
const command: string = input?.tool_input?.command ?? ''

if (!/\bgit\s+(?:-\S+\s+)*commit\b/.test(command)) process.exit(0)

const result = Bun.spawnSync(['bun', 'run', 'test'], {
  cwd: input.cwd ?? process.cwd(),
  stdout: 'pipe',
  stderr: 'pipe',
})

if (result.exitCode === 0) process.exit(0)

const output = `${result.stdout.toString()}\n${result.stderr.toString()}`
  .split('\n')
  .slice(-40)
  .join('\n')
console.error(
  `테스트가 실패하여 커밋을 차단했습니다. 테스트를 모두 통과시킨 뒤 다시 커밋하세요.\n\n${output}`,
)
process.exit(2)
