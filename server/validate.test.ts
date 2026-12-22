import { describe, it, expect } from 'vitest';
import { parseGenerateBody, corsHeadersFor } from './validate';

describe('parseGenerateBody', () => {
  it('정상 본문은 prompt/apiKey/provider를 반환한다', () => {
    expect(parseGenerateBody({ prompt: '버튼', apiKey: 'k', provider: 'google' })).toEqual({
      ok: true,
      prompt: '버튼',
      apiKey: 'k',
      provider: 'google',
    });
  });

  it('provider가 없으면 anthropic을 기본값으로 쓴다', () => {
    expect(parseGenerateBody({ prompt: 'x' })).toMatchObject({ ok: true, provider: 'anthropic' });
  });

  it('허용되지 않은 provider는 거부한다', () => {
    expect(parseGenerateBody({ prompt: 'x', provider: 'openai' })).toMatchObject({ ok: false });
  });

  it('prompt가 문자열이 아니거나 비어 있으면 거부한다', () => {
    expect(parseGenerateBody({ prompt: 123 })).toMatchObject({ ok: false });
    expect(parseGenerateBody({ prompt: '' })).toMatchObject({ ok: false });
    expect(parseGenerateBody({})).toMatchObject({ ok: false });
  });

  it('너무 긴 prompt는 거부한다', () => {
    expect(parseGenerateBody({ prompt: 'a'.repeat(10001) })).toMatchObject({ ok: false });
  });

  it('apiKey가 문자열이 아니면 거부한다', () => {
    expect(parseGenerateBody({ prompt: 'x', apiKey: { a: 1 } })).toMatchObject({ ok: false });
  });

  it('본문이 객체가 아니면 거부한다', () => {
    expect(parseGenerateBody(null)).toMatchObject({ ok: false });
    expect(parseGenerateBody('str')).toMatchObject({ ok: false });
  });
});

describe('corsHeadersFor', () => {
  it('localhost Origin은 그대로 허용한다', () => {
    expect(corsHeadersFor('http://localhost:5173')['Access-Control-Allow-Origin']).toBe('http://localhost:5173');
    expect(corsHeadersFor('http://127.0.0.1:5174')['Access-Control-Allow-Origin']).toBe('http://127.0.0.1:5174');
  });

  it('외부 Origin에는 Allow-Origin을 주지 않는다', () => {
    expect(corsHeadersFor('https://evil.example')['Access-Control-Allow-Origin']).toBeUndefined();
  });

  it('Origin이 없으면 Allow-Origin을 주지 않는다', () => {
    expect(corsHeadersFor(null)['Access-Control-Allow-Origin']).toBeUndefined();
  });

  it('localhost처럼 보이는 외부 도메인은 거부한다', () => {
    expect(corsHeadersFor('http://localhost.evil.com')['Access-Control-Allow-Origin']).toBeUndefined();
  });
});

import { rejectRequest } from './validate';

describe('rejectRequest', () => {
  const json = 'application/json';

  it('로컬 Origin의 JSON POST는 통과시킨다', () => {
    expect(rejectRequest('POST', 'http://localhost:5173', json)).toBeNull();
  });

  it('Origin이 없는 JSON POST(프록시/curl)는 통과시킨다', () => {
    expect(rejectRequest('POST', null, json)).toBeNull();
  });

  it('외부 Origin 요청은 403으로 거부한다', () => {
    expect(rejectRequest('POST', 'https://evil.example', json)?.status).toBe(403);
  });

  it('Content-Type이 JSON이 아닌 POST는 415로 거부한다 (preflight 없는 no-cors 우회 차단)', () => {
    expect(rejectRequest('POST', null, 'text/plain')?.status).toBe(415);
    expect(rejectRequest('POST', null, null)?.status).toBe(415);
  });

  it('charset이 붙은 application/json은 통과시킨다', () => {
    expect(rejectRequest('POST', null, 'application/json; charset=utf-8')).toBeNull();
  });

  it('GET은 Content-Type을 검사하지 않는다', () => {
    expect(rejectRequest('GET', 'http://localhost:5173', null)).toBeNull();
  });

  it('OPTIONS preflight는 Origin이 외부여도 거부하지 않고 CORS 헤더 생략으로 막는다', () => {
    expect(rejectRequest('OPTIONS', 'https://evil.example', null)).toBeNull();
  });
});

describe('parseGenerateBody 경계값', () => {
  it('정확히 10000자 prompt는 허용한다', () => {
    expect(parseGenerateBody({ prompt: 'a'.repeat(10000) })).toMatchObject({ ok: true });
  });

  it('apiKey 512자는 허용하고 513자는 거부한다', () => {
    expect(parseGenerateBody({ prompt: 'x', apiKey: 'k'.repeat(512) })).toMatchObject({ ok: true });
    expect(parseGenerateBody({ prompt: 'x', apiKey: 'k'.repeat(513) })).toMatchObject({ ok: false });
  });

  it('배열 본문은 거부한다', () => {
    expect(parseGenerateBody([])).toMatchObject({ ok: false });
  });

  it('검증 오류 메시지는 한국어다', () => {
    const r = parseGenerateBody({ prompt: '' });
    expect(r).toEqual({ ok: false, error: '프롬프트를 입력해주세요.' });
  });
});
