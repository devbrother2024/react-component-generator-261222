// 요청 본문 검증과 CORS 헤더 계산 순수 함수. (Bun 전역 미사용)

export type Provider = 'anthropic' | 'google';

const PROVIDERS: readonly string[] = ['anthropic', 'google'];
const MAX_PROMPT_LENGTH = 10000;
const MAX_API_KEY_LENGTH = 512;

export type ParsedBody =
  | { ok: true; prompt: string; apiKey?: string; provider: Provider }
  | { ok: false; error: string };

export function parseGenerateBody(body: unknown): ParsedBody {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return { ok: false, error: '요청 본문이 올바르지 않습니다.' };
  }
  const { prompt, apiKey, provider = 'anthropic' } = body as Record<string, unknown>;

  if (typeof provider !== 'string' || !PROVIDERS.includes(provider)) {
    return { ok: false, error: '지원하지 않는 provider입니다.' };
  }
  if (typeof prompt !== 'string' || !prompt.trim()) {
    return { ok: false, error: '프롬프트를 입력해주세요.' };
  }
  if (prompt.length > MAX_PROMPT_LENGTH) {
    return { ok: false, error: `프롬프트는 ${MAX_PROMPT_LENGTH}자 이하로 입력해주세요.` };
  }
  if (apiKey !== undefined && (typeof apiKey !== 'string' || apiKey.length > MAX_API_KEY_LENGTH)) {
    return { ok: false, error: 'API 키 형식이 올바르지 않습니다.' };
  }

  return { ok: true, prompt, ...(apiKey ? { apiKey } : {}), provider: provider as Provider };
}

const LOCAL_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

/** 로컬 개발 Origin에만 CORS를 허용한다. 외부 웹사이트는 서버의 env 키를 쓸 수 없다. */
export function corsHeadersFor(origin: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    Vary: 'Origin',
  };
  if (origin && LOCAL_ORIGIN.test(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
  }
  return headers;
}

/**
 * 외부 웹사이트가 로컬 서버의 env 키로 provider를 호출하지 못하게 요청 자체를 거부한다.
 * CORS는 응답 읽기만 막으므로, preflight 없는 단순 요청(text/plain no-cors)은 여기서 차단한다.
 */
export function rejectRequest(
  method: string,
  origin: string | null,
  contentType: string | null,
): { status: number; error: string } | null {
  if (method === 'OPTIONS') return null;
  if (origin && !LOCAL_ORIGIN.test(origin)) {
    return { status: 403, error: '허용되지 않은 Origin입니다.' };
  }
  if (method === 'POST' && !/^application\/json\s*(;|$)/i.test(contentType ?? '')) {
    return { status: 415, error: 'Content-Type은 application/json이어야 합니다.' };
  }
  return null;
}
