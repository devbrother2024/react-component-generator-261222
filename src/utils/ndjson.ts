// 서버 스트림(NDJSON) 파서와 스트리밍 중 표시용 코드 정리 함수.

export type StreamEvent =
  | { type: 'delta'; text: string }
  | { type: 'done'; code: string }
  | { type: 'error'; error: string };

/** 청크를 넣으면 완성된 줄만 JSON으로 파싱해 돌려주는 파서를 만든다. */
export function createNdjsonParser() {
  let buffer = '';
  return (chunk: string): StreamEvent[] => {
    buffer += chunk;
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    return lines
      .filter((l) => l.trim())
      .map((l) => {
        try {
          return JSON.parse(l) as StreamEvent;
        } catch {
          throw new Error('응답을 해석할 수 없습니다. 다시 시도해주세요.');
        }
      });
  };
}

/** 스트리밍 중에 보여줄 코드에서 마크다운 코드펜스 줄을 숨긴다. */
export function toDisplayCode(text: string): string {
  return text.replace(/^```\w*\n?/gm, '').replace(/```$/gm, '');
}
