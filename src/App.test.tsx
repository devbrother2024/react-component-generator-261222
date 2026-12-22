import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from './App';

const previewRenders = vi.hoisted(() => ({ count: 0 }));
vi.mock('./components/LivePreview', () => ({
  LivePreview: ({ code }: { code: string }) => {
    previewRenders.count += 1;
    return <div data-testid="preview">{code}</div>;
  },
}));

function ndjsonBody(events: object[]) {
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const e of events) controller.enqueue(encoder.encode(JSON.stringify(e) + '\n'));
      controller.close();
    },
  });
}

function stubFetch() {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url === '/api/config') {
        return { ok: true, json: async () => ({ envKeys: { anthropic: false, google: false } }) };
      }
      return {
        ok: true,
        status: 200,
        body: ndjsonBody([
          { type: 'delta', text: 'render(<div>hi' },
          { type: 'done', code: 'render(<div>hi</div>)' },
        ]),
      };
    }),
  );
}

describe('App 상태 유지', () => {
  beforeEach(() => {
    localStorage.clear();
    stubFetch();
  });
  afterEach(() => vi.unstubAllGlobals());

  it('저장된 Provider를 복원한다', () => {
    localStorage.setItem('rcg:provider', JSON.stringify('anthropic'));
    render(<App />);
    expect(screen.getByLabelText('Provider')).toHaveValue('anthropic');
  });

  it('Provider를 바꾸면 저장한다', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.selectOptions(screen.getByLabelText('Provider'), 'anthropic');
    expect(localStorage.getItem('rcg:provider')).toBe('"anthropic"');
  });

  it('저장된 API 키를 복원한다', () => {
    localStorage.setItem('rcg:provider', JSON.stringify('anthropic'));
    localStorage.setItem('rcg:apiKeys', JSON.stringify({ anthropic: 'sk-ant-saved', google: '' }));
    render(<App />);
    expect(screen.getByLabelText('API Key')).toHaveValue('sk-ant-saved');
  });

  it('API 키를 입력하면 Provider별로 저장한다', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.type(screen.getByLabelText('API Key'), 'AIza-test');
    const stored = JSON.parse(localStorage.getItem('rcg:apiKeys') ?? '{}');
    expect(stored).toEqual({ anthropic: '', google: 'AIza-test' });
  });

  it('Provider를 오가도 각 Provider의 키가 유지된다', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.type(screen.getByLabelText('API Key'), 'AIza-test');

    await user.selectOptions(screen.getByLabelText('Provider'), 'anthropic');
    expect(screen.getByLabelText('API Key')).toHaveValue('');

    await user.selectOptions(screen.getByLabelText('Provider'), 'google');
    expect(screen.getByLabelText('API Key')).toHaveValue('AIza-test');
  });

  it('저장된 컴포넌트 목록을 새로고침 후에도 보여준다', () => {
    localStorage.setItem(
      'rcg:components',
      JSON.stringify([
        { id: 'a', prompt: '저장된 카드 프롬프트', code: 'render(<div>hi</div>)', createdAt: '2026-01-02T03:04:05.000Z' },
      ]),
    );
    render(<App />);
    expect(screen.getByText('저장된 카드 프롬프트')).toBeInTheDocument();
  });

  it('생성하면 프롬프트 히스토리에 저장하고 화면에 보여준다', async () => {
    localStorage.setItem('rcg:apiKeys', JSON.stringify({ anthropic: '', google: 'AIza-test' }));
    const user = userEvent.setup();
    render(<App />);

    await user.type(screen.getByRole('textbox', { name: '' }), '내 프롬프트');
    await user.click(screen.getByRole('button', { name: '컴포넌트 생성' }));

    await waitFor(() =>
      expect(JSON.parse(localStorage.getItem('rcg:promptHistory') ?? '[]')).toEqual(['내 프롬프트']),
    );
    expect(await screen.findByRole('button', { name: '내 프롬프트' })).toBeInTheDocument();
  });
});

describe('App 스트리밍 흐름', () => {
  beforeEach(() => {
    localStorage.clear();
    previewRenders.count = 0;
  });
  afterEach(() => vi.unstubAllGlobals());

  it('생성이 끝나면 에러 없이 완료된 카드의 미리보기 탭이 선택된다', async () => {
    stubFetch();
    localStorage.setItem('rcg:apiKeys', JSON.stringify({ anthropic: '', google: 'AIza-test' }));
    const user = userEvent.setup();
    render(<App />);

    await user.type(screen.getByRole('textbox', { name: '' }), '카드');
    await user.click(screen.getByRole('button', { name: '컴포넌트 생성' }));

    expect(await screen.findByTestId('preview')).toHaveTextContent('render(<div>hi</div>)');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('tab', { name: '미리보기' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.queryByText('생성 중')).not.toBeInTheDocument();
  });

  it('스트리밍 중에는 코드 탭이 선택된 생성 중 카드를 보여준다', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const encoder = new TextEncoder();
    const body = new ReadableStream<Uint8Array>({
      async start(controller) {
        controller.enqueue(encoder.encode('{"type":"delta","text":"const Card"}\n'));
        await gate;
        controller.enqueue(encoder.encode('{"type":"done","code":"render(<i/>)"}\n'));
        controller.close();
      },
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) =>
        url === '/api/config'
          ? { ok: true, json: async () => ({ envKeys: { anthropic: false, google: false } }) }
          : { ok: true, status: 200, body },
      ),
    );
    localStorage.setItem('rcg:apiKeys', JSON.stringify({ anthropic: '', google: 'AIza-test' }));
    const user = userEvent.setup();
    render(<App />);

    await user.type(screen.getByRole('textbox', { name: '' }), '카드');
    await user.click(screen.getByRole('button', { name: '컴포넌트 생성' }));

    expect(await screen.findByText('const Card')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: '코드' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: '미리보기' })).toBeDisabled();
    release();
    expect(await screen.findByTestId('preview')).toBeInTheDocument();
  });

  it('스트리밍 중 delta가 와도 기존 카드의 미리보기는 다시 렌더되지 않는다', async () => {
    localStorage.setItem(
      'rcg:components',
      JSON.stringify([
        { id: 'a', prompt: '저장된 카드', code: 'render(<b/>)', createdAt: '2026-01-02T03:04:05.000Z' },
      ]),
    );
    localStorage.setItem('rcg:apiKeys', JSON.stringify({ anthropic: '', google: 'AIza-test' }));
    let push!: (line: string) => void;
    const encoder = new TextEncoder();
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        push = (line) => controller.enqueue(encoder.encode(line + '\n'));
      },
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) =>
        url === '/api/config'
          ? { ok: true, json: async () => ({ envKeys: { anthropic: false, google: false } }) }
          : { ok: true, status: 200, body },
      ),
    );
    const user = userEvent.setup();
    render(<App />);
    await user.type(screen.getByRole('textbox', { name: '' }), '새 카드');
    await user.click(screen.getByRole('button', { name: '컴포넌트 생성' }));

    push('{"type":"delta","text":"a"}');
    await screen.findByText('a');
    const before = previewRenders.count;
    push('{"type":"delta","text":"b"}');
    push('{"type":"delta","text":"c"}');
    await screen.findByText('abc');

    expect(previewRenders.count).toBe(before);
  });
});
