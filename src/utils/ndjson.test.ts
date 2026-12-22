import { describe, it, expect } from 'vitest';
import { createNdjsonParser, toDisplayCode } from './ndjson';

describe('createNdjsonParser', () => {
  it('완성된 줄마다 JSON 객체를 반환한다', () => {
    const push = createNdjsonParser();
    expect(push('{"type":"delta","text":"a"}\n{"type":"done","code":"c"}\n')).toEqual([
      { type: 'delta', text: 'a' },
      { type: 'done', code: 'c' },
    ]);
  });

  it('줄 중간에서 잘린 청크는 다음 청크와 합쳐 파싱한다', () => {
    const push = createNdjsonParser();
    expect(push('{"type":"delta","te')).toEqual([]);
    expect(push('xt":"a"}\n')).toEqual([{ type: 'delta', text: 'a' }]);
  });
});

describe('toDisplayCode', () => {
  it('스트리밍 중 코드펜스 줄을 숨긴다', () => {
    expect(toDisplayCode('```jsx\nconst a = 1;')).toBe('const a = 1;');
  });
});

describe('createNdjsonParser 오류', () => {
  it('JSON이 아닌 줄은 한국어 에러로 던진다', () => {
    const push = createNdjsonParser();
    expect(() => push('garbage\n')).toThrow('응답을 해석할 수 없습니다');
  });
});
