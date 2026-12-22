---
name: create-pr
description: 현재 브랜치의 변경사항을 분석해 GitHub Pull Request를 생성한다. 브랜치 푸시, 제목·본문 작성, `gh pr create` 실행까지 처리한다. "PR 만들어줘", "PR 올려줘", "풀리퀘 생성", "create a pull request", "open a PR" 같은 요청이면 명시적으로 스킬 이름을 말하지 않아도 반드시 이 스킬을 사용한다. 커밋만 하는 작업이나 이미 열린 PR의 리뷰 반영에는 사용하지 않는다.
context: fork
---

# Create PR

현재 브랜치의 커밋과 diff를 분석해 PR을 만들고 URL을 돌려준다.

이 스킬은 `context: fork`로 실행되어 **대화 기록 없이 서브 에이전트 안에서 돈다.** 호출자가 넘긴 프롬프트에 없는 정보(무엇을 왜 바꿨는지)는 git에서 직접 읽어 알아내야 하므로, 아래 1단계에서 필요한 맥락을 모두 수집한다.

## 절차

### 1. 상태 수집
아래를 병렬로 실행한다.

- `git branch --show-current` — 현재 브랜치
- `git status --short` — 커밋되지 않은 변경
- `git remote get-url origin` — 원격 주소 (템플릿 선택에 사용)
- `gh repo view --json defaultBranchRef -q .defaultBranchRef.name` — base 브랜치
- `gh pr list --head <현재 브랜치> --json url,state` — 이미 열린 PR 여부

중단하고 이유를 보고해야 하는 경우:

- 현재 브랜치가 base 브랜치와 같다. PR은 다른 브랜치에서만 만들 수 있다. 브랜치를 임의로 만들지 말고, 어떤 브랜치명을 쓸지 호출자가 정하도록 돌려보낸다.
- base 대비 커밋이 없다 (`git log <base>..HEAD`가 비어 있다).
- 이미 같은 브랜치의 열린 PR이 있다. 그 URL을 알려주고 끝낸다.

커밋되지 않은 변경이 있으면 PR에 포함되지 않는다는 점을 최종 보고에 적는다. 대신 커밋하지 않는다. 커밋은 `commit` 스킬의 역할이다.

### 2. 변경사항 분석
- `git log <base>..HEAD --format='%h %s%n%b'` — PR에 담길 커밋 전체
- `git diff <base>...HEAD --stat` 와 필요한 파일의 `git diff <base>...HEAD -- <경로>` — 실제 변경

최신 커밋 하나가 아니라 **base 이후 모든 커밋**을 기준으로 쓴다. PR은 브랜치 전체의 변경을 설명하는 문서이기 때문이다.

### 3. 템플릿 선택
`git remote get-url origin` 결과로 정한다.

| 조건 | 템플릿 |
|------|--------|
| URL에 `react-component-generator`가 포함됨 (현재 프로젝트) | [references/pr-template-kr.md](references/pr-template-kr.md) |
| 그 외 모든 프로젝트 | [references/pr-template-en.md](references/pr-template-en.md) |

선택한 파일 하나만 읽는다. 원격이 없거나 URL을 알 수 없으면 `en`을 쓴다. 호출자가 언어를 명시했다면 그 지시가 위 표보다 우선한다.

### 4. 제목과 본문 작성
- 제목은 70자 이내, `<타입>: <요약>` 형식 (`feat`, `fix`, `refactor`, `chore`). 언어는 템플릿 언어를 따른다.
- 본문은 템플릿의 섹션 구조를 그대로 채운다. 해당 없는 섹션은 지우지 말고 "해당 없음" / "N/A"로 둔다.
- 변경 내용은 파일 목록이 아니라 **무엇이 달라졌고 왜 그랬는지**로 쓴다. 이유가 diff에서 드러나지 않으면 추측해서 쓰지 말고 커밋 본문에서 찾고, 없으면 쓰지 않는다.
- 테스트 항목은 실제로 실행한 것만 체크한다. 실행하지 않은 항목을 체크 표시로 두지 않는다.
- 비밀값(API 키, `.env` 내용)이나 개인정보를 본문에 넣지 않는다. 저장소가 public일 수 있다.
- 본문 맨 끝에 환경이 지정한 attribution 줄이 있으면 붙인다. (예: `🤖 Generated with [Claude Code](https://claude.com/claude-code)`)

### 5. 푸시와 PR 생성
1. 원격에 브랜치가 없거나 로컬이 앞서 있으면 `git push -u origin <브랜치>`. 강제 푸시(`--force`)는 하지 않는다.
2. 본문은 HEREDOC로 전달한다.

```bash
gh pr create --base <base> --title "<제목>" --body "$(cat <<'EOF'
<본문>
EOF
)"
```

3. 실패하면(권한, 충돌, 인증) 오류 메시지를 그대로 보고한다. 우회하지 않는다.

### 6. 보고
호출자는 이 서브 에이전트의 마지막 메시지만 받는다. 아래를 포함해 짧게 정리한다.

- PR URL
- 사용한 템플릿(kr/en)과 base 브랜치
- 제목
- 주의할 점 (커밋되지 않은 변경, 실행하지 못한 테스트 등)

## 하지 않는 것
- PR 머지 (`gh pr merge`)
- 강제 푸시, base 브랜치로의 직접 푸시
- 커밋 생성 — 필요하면 호출자에게 `commit` 스킬을 먼저 쓰라고 알린다.
