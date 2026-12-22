import { describe, it, expect } from 'vitest';
import { parseSseData, anthropicDelta, googleDelta } from './stream';

async function* chunks(...parts: string[]) {
  for (const p of parts) yield p;
}

async function collect(iter: AsyncIterable<string>) {
  const out: string[] = [];
  for await (const v of iter) out.push(v);
  return out;
}

describe('parseSseData', () => {
  it('data 줄의 페이로드를 순서대로 반환한다', async () => {
    const out = await collect(parseSseData(chunks('data: a\n\ndata: b\n\n')));
    expect(out).toEqual(['a', 'b']);
  });

  it('청크 경계에서 잘린 이벤트를 이어 붙인다', async () => {
    const out = await collect(parseSseData(chunks('data: hel', 'lo\n\nda', 'ta: x\n\n')));
    expect(out).toEqual(['hello', 'x']);
  });

  it('data 외 줄(event:)과 CRLF를 무시한다', async () => {
    const out = await collect(parseSseData(chunks('event: ping\r\ndata: z\r\n\r\n')));
    expect(out).toEqual(['z']);
  });
});

describe('anthropicDelta', () => {
  it('content_block_delta의 text를 반환한다', () => {
    const data = JSON.stringify({ type: 'content_block_delta', delta: { type: 'text_delta', text: 'hi' } });
    expect(anthropicDelta(data)).toBe('hi');
  });

  it('다른 이벤트는 빈 문자열을 반환한다', () => {
    expect(anthropicDelta(JSON.stringify({ type: 'message_start' }))).toBe('');
  });
});

describe('googleDelta', () => {
  it('candidates의 parts 텍스트를 이어 반환한다', () => {
    const data = JSON.stringify({ candidates: [{ content: { parts: [{ text: 'a' }, { text: 'b' }] } }] });
    expect(googleDelta(data)).toEqual({ text: 'ab', truncated: false });
  });

  it('finishReason이 MAX_TOKENS면 truncated를 true로 반환한다', () => {
    const data = JSON.stringify({ candidates: [{ content: { parts: [{ text: 'a' }] }, finishReason: 'MAX_TOKENS' }] });
    expect(googleDelta(data).truncated).toBe(true);
  });
});

import { toNdjsonStream, friendlyError } from './stream';

async function* texts(...parts: string[]) {
  for (const p of parts) yield p;
}

async function readLines(stream: ReadableStream<Uint8Array>) {
  const text = await new Response(stream).text();
  return text.split('\n').filter(Boolean).map((l) => JSON.parse(l));
}

describe('toNdjsonStream', () => {
  it('조각마다 delta를 내보내고 마지막에 정규화된 코드를 done으로 보낸다', async () => {
    const lines = await readLines(toNdjsonStream(texts('```jsx\nconst Card = () => <i/>;', '\n```')));
    expect(lines.slice(0, 2)).toEqual([
      { type: 'delta', text: '```jsx\nconst Card = () => <i/>;' },
      { type: 'delta', text: '\n```' },
    ]);
    expect(lines[2]).toEqual({ type: 'done', code: 'const Card = () => <i/>;\n\nrender(<Card />);' });
  });

  it('소스가 예외를 던지면 error 이벤트를 보낸다', async () => {
    async function* failing() {
      yield 'a';
      throw new Error('Claude API error: 429');
    }
    const lines = await readLines(toNdjsonStream(failing()));
    expect(lines.at(-1)).toEqual({ type: 'error', error: '요청이 너무 많습니다. 잠시 후 다시 시도해주세요.' });
  });
});

describe('friendlyError', () => {
  it('503이면 과부하 안내를 반환한다', () => {
    expect(friendlyError('Gemini API error: 503')).toContain('과부하');
  });

  it('알 수 없는 메시지는 그대로 반환한다', () => {
    expect(friendlyError('boom')).toBe('boom');
  });
});

describe('스트림 견고성', () => {
  it('Anthropic error 이벤트는 상태 매핑 가능한 에러로 던진다', () => {
    const data = JSON.stringify({ type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } });
    expect(() => anthropicDelta(data)).toThrow('503');
  });

  it('Anthropic max_tokens 종료는 잘림 에러로 던진다', () => {
    const data = JSON.stringify({ type: 'message_delta', delta: { stop_reason: 'max_tokens' } });
    expect(() => anthropicDelta(data)).toThrow('잘렸습니다');
  });

  it('비JSON SSE 데이터는 한국어 에러로 던진다', () => {
    expect(() => anthropicDelta('not json')).toThrow('응답을 해석할 수 없습니다');
    expect(() => googleDelta('{broken')).toThrow('응답을 해석할 수 없습니다');
  });

  it('소비자가 cancel하면 소스를 중단하고 예외 없이 끝난다', async () => {
    let closed = false;
    async function* endless() {
      try {
        while (true) yield 'x';
      } finally {
        closed = true;
      }
    }
    const reader = toNdjsonStream(endless()).getReader();
    await reader.read();
    await reader.cancel();
    await new Promise((r) => setTimeout(r, 10));
    expect(closed).toBe(true);
  });
});

describe('toNdjsonStream 빈 응답/취소', () => {
  it('소스가 아무 텍스트도 내지 않으면 error 이벤트를 보낸다', async () => {
    const lines = await readLines(toNdjsonStream(texts()));
    expect(lines).toEqual([{ type: 'error', error: '생성된 코드가 비어 있습니다. 다시 시도해주세요.' }]);
  });

  it('공백만 있는 응답도 error 이벤트를 보낸다', async () => {
    const lines = await readLines(toNdjsonStream(texts('  \n ')));
    expect(lines.at(-1)?.type).toBe('error');
  });

  it('소비자가 cancel하면 onCancel을 호출한다', async () => {
    let called = 0;
    async function* endless() {
      while (true) {
        await new Promise((r) => setTimeout(r, 1));
        yield 'x';
      }
    }
    const reader = toNdjsonStream(endless(), () => called++).getReader();
    await reader.read();
    await reader.cancel();
    expect(called).toBe(1);
  });
});

describe('toNdjsonStream 코드펜스만 있는 응답', () => {
  it('펜스를 걷어내면 비는 응답은 error 이벤트를 보낸다', async () => {
    const lines = await readLines(toNdjsonStream(texts('```jsx\n', '```')));
    expect(lines.at(-1)).toEqual({ type: 'error', error: '생성된 코드가 비어 있습니다. 다시 시도해주세요.' });
  });
});
