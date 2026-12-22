import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useComponentGenerator } from './useComponentGenerator';

function streamResponse(events: object[]) {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const e of events) controller.enqueue(encoder.encode(JSON.stringify(e) + '\n'));
      controller.close();
    },
  });
  return { ok: true, status: 200, body };
}

const saved = [
  { id: 'a', prompt: '카드', code: 'render(<div/>)', createdAt: '2026-01-02T03:04:05.000Z' },
  { id: 'b', prompt: '버튼', code: 'render(<button/>)', createdAt: '2026-01-02T03:05:05.000Z' },
];

describe('useComponentGenerator 영속성', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.unstubAllGlobals());

  it('저장된 컴포넌트 목록을 복원하고 createdAt을 Date로 되돌린다', () => {
    localStorage.setItem('rcg:components', JSON.stringify(saved));
    const { result } = renderHook(() => useComponentGenerator());
    expect(result.current.components.map((c) => c.id)).toEqual(['a', 'b']);
    expect(result.current.components[0].createdAt).toBeInstanceOf(Date);
  });

  it('컴포넌트를 생성하면 localStorage에 저장한다', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => streamResponse([
      { type: 'delta', text: 'render(' },
      { type: 'done', code: 'render(<i/>)' },
    ])));
    const { result } = renderHook(() => useComponentGenerator());
    await act(() => result.current.generate('아이콘', undefined, 'google'));

    await waitFor(() => {
      const stored = JSON.parse(localStorage.getItem('rcg:components') ?? '[]');
      expect(stored).toHaveLength(1);
      expect(stored[0]).toMatchObject({ prompt: '아이콘', code: 'render(<i/>)' });
    });
  });

  it('컴포넌트를 삭제하면 저장된 목록에서도 사라진다', async () => {
    localStorage.setItem('rcg:components', JSON.stringify(saved));
    const { result } = renderHook(() => useComponentGenerator());
    act(() => result.current.removeComponent('a'));

    await waitFor(() => {
      const stored = JSON.parse(localStorage.getItem('rcg:components') ?? '[]');
      expect(stored.map((c: { id: string }) => c.id)).toEqual(['b']);
    });
  });

  it('전체 삭제하면 저장된 목록도 비운다', async () => {
    localStorage.setItem('rcg:components', JSON.stringify(saved));
    const { result } = renderHook(() => useComponentGenerator());
    act(() => result.current.clearAll());

    await waitFor(() => expect(localStorage.getItem('rcg:components')).toBe('[]'));
  });
});

describe('useComponentGenerator 스트리밍', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.unstubAllGlobals());

  it('delta를 받는 동안 streamingCode에 누적하고 완료 후 null로 되돌린다', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const encoder = new TextEncoder();
    const body = new ReadableStream<Uint8Array>({
      async start(controller) {
        controller.enqueue(encoder.encode('{"type":"delta","text":"const a"}\n'));
        await gate;
        controller.enqueue(encoder.encode('{"type":"done","code":"const a = 1;"}\n'));
        controller.close();
      },
    });
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, body })));

    const { result } = renderHook(() => useComponentGenerator());
    let pending!: Promise<void>;
    act(() => {
      pending = result.current.generate('상수', undefined, 'google');
    });

    await waitFor(() => expect(result.current.streamingCode).toBe('const a'));
    release();
    await act(() => pending);

    expect(result.current.streamingCode).toBeNull();
    expect(result.current.components[0].code).toBe('const a = 1;');
  });

  it('error 이벤트를 받으면 error 상태를 설정하고 컴포넌트를 추가하지 않는다', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => streamResponse([{ type: 'error', error: '실패했습니다' }])));
    const { result } = renderHook(() => useComponentGenerator());
    await act(() => result.current.generate('x', undefined, 'google'));

    expect(result.current.error).toBe('실패했습니다');
    expect(result.current.components).toHaveLength(0);
    expect(result.current.streamingCode).toBeNull();
  });

  it('HTTP 오류 응답이면 JSON의 error 메시지를 보여준다', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: false, status: 400, body: null, json: async () => ({ error: 'API key is required' }),
    })));
    const { result } = renderHook(() => useComponentGenerator());
    await act(() => result.current.generate('x', undefined, 'google'));

    expect(result.current.error).toBe('API key is required');
  });
});

describe('useComponentGenerator 견고성', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.unstubAllGlobals());

  it('done 코드가 비어 있으면 컴포넌트를 만들지 않고 에러를 설정한다', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => streamResponse([{ type: 'done', code: '' }])));
    const { result } = renderHook(() => useComponentGenerator());
    await act(() => result.current.generate('x', undefined, 'google'));

    expect(result.current.components).toHaveLength(0);
    expect(result.current.error).toBe('생성된 코드가 비어 있습니다. 다시 시도해주세요.');
  });

  it('done 없이 스트림이 끝나면 끊김 에러를 설정한다', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => streamResponse([{ type: 'delta', text: 'const a' }])));
    const { result } = renderHook(() => useComponentGenerator());
    await act(() => result.current.generate('x', undefined, 'google'));

    expect(result.current.components).toHaveLength(0);
    expect(result.current.error).toBe('응답이 중간에 끊겼습니다. 다시 시도해주세요.');
  });

  it('요청에 AbortSignal을 전달하고 언마운트하면 중단한다', async () => {
    let signal: AbortSignal | undefined;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init: RequestInit) => {
        signal = init.signal ?? undefined;
        return new Promise(() => {}); // 응답이 오지 않는 요청
      }),
    );
    const { result, unmount } = renderHook(() => useComponentGenerator());
    act(() => {
      void result.current.generate('x', undefined, 'google');
    });
    await waitFor(() => expect(signal).toBeDefined());
    expect(signal?.aborted).toBe(false);

    unmount();
    expect(signal?.aborted).toBe(true);
  });
});

describe('useComponentGenerator 동시 호출', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('새 generate가 시작되면 이전 요청을 중단한다', async () => {
    const signals: AbortSignal[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init: RequestInit) => {
        signals.push(init.signal as AbortSignal);
        return new Promise(() => {});
      }),
    );
    const { result } = renderHook(() => useComponentGenerator());
    act(() => {
      void result.current.generate('첫째', undefined, 'google');
    });
    act(() => {
      void result.current.generate('둘째', undefined, 'google');
    });
    await waitFor(() => expect(signals).toHaveLength(2));

    expect(signals[0].aborted).toBe(true);
    expect(signals[1].aborted).toBe(false);
  });
});
