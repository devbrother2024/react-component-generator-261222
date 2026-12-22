import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from './App';

function stubFetch() {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url === '/api/config') {
        return { ok: true, json: async () => ({ envKeys: { anthropic: false, google: false } }) };
      }
      return { ok: true, json: async () => ({ code: 'render(<div>hi</div>)' }) };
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
