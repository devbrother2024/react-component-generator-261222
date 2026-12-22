import { stripCodeFences, ensureRenderCall } from './generator';
import { withModelFallback, withStreamFallback } from './fallback';
import { parseGenerateBody, corsHeadersFor, rejectRequest } from './validate';
import type { Provider } from './validate';
import { parseSseData, anthropicDelta, googleDelta, toNdjsonStream, friendlyError } from './stream';

// 우선순위 순서. 앞 모델이 실패하면 다음 모델로 폴백한다.
const GOOGLE_MODELS = ['gemini-3.1-flash-lite', 'gemini-3.5-flash'];

const SYSTEM_PROMPT = `You are a React component generator. Generate a single React component based on the user's description.

Rules:
- Use inline styles only (no CSS imports, no CSS modules)
- Do NOT use import statements — React is already available in scope as a global
- Define the component as a function, then call render(<ComponentName />) at the end
- Make the component visually appealing with proper styling
- Use React hooks if needed (e.g., React.useState, React.useEffect)
- The component must be completely self-contained
- Respond with ONLY the code block — no explanations, no markdown fences
- Use descriptive variable names and clean formatting
- For colors, prefer modern palettes (gradients, shadows, etc.)
- Ensure the component is interactive where appropriate (hover states, click handlers, etc.)
- Do NOT use TypeScript syntax — no type annotations, no interfaces, no generics, no "as" casts. Write plain JavaScript only.

Example output format:
const GradientButton = () => {
  const [hovered, setHovered] = React.useState(false);

  return (
    <button
      style={{
        background: hovered
          ? 'linear-gradient(135deg, #667eea, #764ba2)'
          : 'linear-gradient(135deg, #764ba2, #667eea)',
        color: 'white',
        border: 'none',
        padding: '12px 24px',
        borderRadius: '8px',
        fontSize: '16px',
        cursor: 'pointer',
        transition: 'all 0.3s ease',
        transform: hovered ? 'scale(1.05)' : 'scale(1)',
      }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      Click me
    </button>
  );
};

render(<GradientButton />);`;

const ENV_KEYS: Record<Provider, string | undefined> = {
  anthropic: process.env.ANTHROPIC_API_KEY,
  google: process.env.GOOGLE_API_KEY,
};

function resolveApiKey(provider: Provider, clientKey?: string): string | null {
  return clientKey || ENV_KEYS[provider] || null;
}

async function callAnthropic(prompt: string, apiKey: string): Promise<string> {
  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 4096,
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content: prompt }],
    }),
  });

  if (!response.ok) {
    throw new Error(`Claude API error: ${response.status}`);
  }

  const data = (await response.json()) as {
    content: Array<{ type: string; text?: string }>;
  };

  return data.content
    .filter((block) => block.type === 'text')
    .map((block) => block.text)
    .join('');
}

async function callGoogleModel(prompt: string, apiKey: string, model: string): Promise<string> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
    body: JSON.stringify({
      system_instruction: { parts: [{ text: SYSTEM_PROMPT }] },
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { maxOutputTokens: 8192 },
    }),
  });

  if (!response.ok) {
    throw new Error(`Gemini API error: ${response.status}`);
  }

  const data = (await response.json()) as {
    candidates: Array<{
      content: { parts: Array<{ text?: string }> };
      finishReason?: string;
    }>;
  };

  const candidate = data.candidates?.[0];
  if (candidate?.finishReason === 'MAX_TOKENS') {
    throw new Error('생성된 코드가 너무 길어 잘렸습니다. 더 간단한 컴포넌트를 요청해주세요.');
  }

  return (
    candidate?.content?.parts
      ?.map((part) => part.text)
      ?.join('') ?? ''
  );
}

async function callGoogle(prompt: string, apiKey: string): Promise<string> {
  return withModelFallback(GOOGLE_MODELS, (model) => callGoogleModel(prompt, apiKey, model));
}

async function* streamAnthropic(prompt: string, apiKey: string, signal: AbortSignal): AsyncGenerator<string> {
  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 4096,
      stream: true,
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content: prompt }],
    }),
    signal,
  });

  if (!response.ok || !response.body) {
    throw new Error(`Claude API error: ${response.status}`);
  }

  for await (const data of parseSseData(response.body)) {
    const text = anthropicDelta(data);
    if (text) yield text;
  }
}

async function* streamGoogleModel(
  prompt: string,
  apiKey: string,
  model: string,
  signal: AbortSignal,
): AsyncGenerator<string> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse`;

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
    body: JSON.stringify({
      system_instruction: { parts: [{ text: SYSTEM_PROMPT }] },
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { maxOutputTokens: 8192 },
    }),
    signal,
  });

  if (!response.ok || !response.body) {
    throw new Error(`Gemini API error: ${response.status}`);
  }

  for await (const data of parseSseData(response.body)) {
    const { text, truncated } = googleDelta(data);
    if (text) yield text;
    if (truncated) {
      throw new Error('생성된 코드가 너무 길어 잘렸습니다. 더 간단한 컴포넌트를 요청해주세요.');
    }
  }
}

// 폴백 정책(첫 조각 전 실패만 다음 모델로)은 withStreamFallback이 담당한다.
function streamGoogle(prompt: string, apiKey: string, signal: AbortSignal): AsyncGenerator<string> {
  return withStreamFallback(
    GOOGLE_MODELS,
    (model) => streamGoogleModel(prompt, apiKey, model, signal),
    signal,
  );
}

function missingKeyMessage(provider: Provider): string {
  const envName = provider === 'anthropic' ? 'ANTHROPIC_API_KEY' : 'GOOGLE_API_KEY';
  return `API 키가 필요합니다. .env에 ${envName}를 설정하거나 직접 입력해주세요.`;
}

async function handle(req: Request, CORS_HEADERS: Record<string, string>): Promise<Response> {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: CORS_HEADERS });
  }

  const rejected = rejectRequest(req.method, req.headers.get('origin'), req.headers.get('content-type'));
  if (rejected) {
    return Response.json({ error: rejected.error }, { status: rejected.status, headers: CORS_HEADERS });
  }

  const url = new URL(req.url);

  if (req.method === 'GET' && url.pathname === '/api/config') {
    return Response.json(
      {
        envKeys: {
          anthropic: !!ENV_KEYS.anthropic,
          google: !!ENV_KEYS.google,
        },
      },
      { headers: CORS_HEADERS }
    );
  }

  const isStream = url.pathname === '/api/generate/stream';
  if (req.method === 'POST' && (isStream || url.pathname === '/api/generate')) {
    try {
      const body = await req.json().catch(() => null);
      const parsed = parseGenerateBody(body);

      if (!parsed.ok) {
        return Response.json({ error: parsed.error }, { status: 400, headers: CORS_HEADERS });
      }

      const { prompt, apiKey, provider } = parsed;
      const resolvedKey = resolveApiKey(provider, apiKey);

      if (!resolvedKey) {
        return Response.json(
          { error: missingKeyMessage(provider) },
          { status: 400, headers: CORS_HEADERS }
        );
      }

      if (isStream) {
        // 클라이언트가 끊으면(req.signal) 또는 스트림이 취소되면 upstream fetch도 중단한다.
        const upstream = new AbortController();
        req.signal.addEventListener('abort', () => upstream.abort(), { once: true });

        const source =
          provider === 'google'
            ? streamGoogle(prompt, resolvedKey, upstream.signal)
            : streamAnthropic(prompt, resolvedKey, upstream.signal);

        return new Response(toNdjsonStream(source, () => upstream.abort()), {
          headers: { ...CORS_HEADERS, 'Content-Type': 'application/x-ndjson', 'Cache-Control': 'no-cache' },
        });
      }

      const text =
        provider === 'google'
          ? await callGoogle(prompt, resolvedKey)
          : await callAnthropic(prompt, resolvedKey);

      const code = ensureRenderCall(stripCodeFences(text));

      return Response.json({ code }, { headers: CORS_HEADERS });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown error';

      if (message.includes('503')) {
        return Response.json(
          { error: friendlyError(message) },
          { status: 503, headers: CORS_HEADERS }
        );
      }

      if (message.includes('429')) {
        return Response.json(
          { error: friendlyError(message) },
          { status: 429, headers: CORS_HEADERS }
        );
      }

      return Response.json(
        { error: message },
        { status: 500, headers: CORS_HEADERS }
      );
    }
  }

  return Response.json(
    { error: 'Not found' },
    { status: 404, headers: CORS_HEADERS }
  );
}

const server = Bun.serve({
  hostname: '127.0.0.1',
  port: 3002,
  // 본문 전체가 메모리에 올라온 뒤 길이를 검사하므로 서버 단에서 먼저 제한한다.
  maxRequestBodySize: 64 * 1024,
  fetch(req) {
    return handle(req, corsHeadersFor(req.headers.get('origin')));
  },
});

console.log(`API server running at http://127.0.0.1:${server.port}`);
