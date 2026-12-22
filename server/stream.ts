import { stripCodeFences, ensureRenderCall } from './generator';
// provider SSE 스트림을 텍스트 조각으로 변환하는 순수 함수들. (Bun 전역 미사용)

/** SSE 바이트/문자열 스트림에서 `data:` 페이로드만 순서대로 꺼낸다. */
export async function* parseSseData(
  source: AsyncIterable<string | Uint8Array>,
): AsyncGenerator<string> {
  const decoder = new TextDecoder();
  let buffer = '';

  for await (const chunk of source) {
    buffer += typeof chunk === 'string' ? chunk : decoder.decode(chunk, { stream: true });
    buffer = buffer.replace(/\r\n/g, '\n');

    let idx: number;
    while ((idx = buffer.indexOf('\n\n')) !== -1) {
      const event = buffer.slice(0, idx);
      buffer = buffer.slice(idx + 2);
      const data = event
        .split('\n')
        .filter((line) => line.startsWith('data:'))
        .map((line) => line.slice(5).trimStart())
        .join('\n');
      if (data) yield data;
    }
  }
}

const PARSE_ERROR = '응답을 해석할 수 없습니다. 다시 시도해주세요.';

function parseJson<T>(data: string): T {
  try {
    return JSON.parse(data) as T;
  } catch {
    throw new Error(PARSE_ERROR);
  }
}

export function anthropicDelta(data: string): string {
  const event = parseJson<{
    type?: string;
    delta?: { type?: string; text?: string; stop_reason?: string };
    error?: { type?: string };
  }>(data);
  if (event.type === 'error') {
    // friendlyError가 상태 코드 숫자로 안내 문구를 매핑한다.
    if (event.error?.type === 'overloaded_error') throw new Error('Claude API error: 503');
    if (event.error?.type === 'rate_limit_error') throw new Error('Claude API error: 429');
    throw new Error('Claude API error: 500');
  }
  if (event.type === 'message_delta' && event.delta?.stop_reason === 'max_tokens') {
    throw new Error('생성된 코드가 너무 길어 잘렸습니다. 더 간단한 컴포넌트를 요청해주세요.');
  }
  if (event.type === 'content_block_delta' && event.delta?.type === 'text_delta') {
    return event.delta.text ?? '';
  }
  return '';
}

export function googleDelta(data: string): { text: string; truncated: boolean } {
  const event = parseJson<{
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> }; finishReason?: string }>;
  }>(data);
  const candidate = event.candidates?.[0];
  return {
    text: candidate?.content?.parts?.map((p) => p.text ?? '').join('') ?? '',
    truncated: candidate?.finishReason === 'MAX_TOKENS',
  };
}

/** provider 에러 메시지(상태 코드 포함)를 사용자 안내 문구로 바꾼다. */
export function friendlyError(message: string): string {
  if (message.includes('503')) return 'API 서버가 일시적으로 과부하 상태입니다. 잠시 후 다시 시도해주세요.';
  if (message.includes('429')) return '요청이 너무 많습니다. 잠시 후 다시 시도해주세요.';
  return message;
}

/** 텍스트 조각 스트림을 delta/done/error NDJSON 스트림으로 변환한다. */
export function toNdjsonStream(
  source: AsyncIterable<string>,
  onCancel?: () => void,
): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  let cancelled = false;
  return new ReadableStream<Uint8Array>({
    async start(controller) {
      // 클라이언트가 끊으면 enqueue/close가 던지므로 삼킨다.
      const send = (event: object) => {
        try {
          controller.enqueue(encoder.encode(JSON.stringify(event) + '\n'));
        } catch {
          cancelled = true;
        }
      };
      let raw = '';
      try {
        for await (const text of source) {
          if (cancelled) return;
          raw += text;
          send({ type: 'delta', text });
        }
        const code = ensureRenderCall(stripCodeFences(raw));
        if (!code.trim()) throw new Error('생성된 코드가 비어 있습니다. 다시 시도해주세요.');
        send({ type: 'done', code });
      } catch (err) {
        send({ type: 'error', error: friendlyError(err instanceof Error ? err.message : 'Unknown error') });
      }
      try {
        controller.close();
      } catch {
        // 이미 취소된 스트림
      }
    },
    cancel() {
      cancelled = true;
      onCancel?.();
    },
  });
}
