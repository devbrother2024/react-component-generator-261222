import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useComponentGenerator } from './useComponentGenerator';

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
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, json: async () => ({ code: 'render(<i/>)' }) })),
    );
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
