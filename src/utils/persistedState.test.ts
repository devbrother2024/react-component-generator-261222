import { describe, it, expect } from 'vitest';
import {
  normalizeProvider,
  normalizeApiKeys,
  normalizeComponents,
  normalizeHistory,
} from './persistedState';

describe('normalizeProvider', () => {
  it('유효한 provider는 그대로 반환한다', () => {
    expect(normalizeProvider('anthropic')).toBe('anthropic');
  });

  it('알 수 없는 값이면 기본값 google을 반환한다', () => {
    expect(normalizeProvider('openai')).toBe('google');
    expect(normalizeProvider(null)).toBe('google');
  });
});

describe('normalizeApiKeys', () => {
  it('provider별 문자열 키를 유지한다', () => {
    expect(normalizeApiKeys({ anthropic: 'a', google: 'g' })).toEqual({ anthropic: 'a', google: 'g' });
  });

  it('문자열이 아닌 값과 없는 키는 빈 문자열로 채운다', () => {
    expect(normalizeApiKeys({ anthropic: 1 })).toEqual({ anthropic: '', google: '' });
  });

  it('객체가 아니면 빈 키를 반환한다', () => {
    expect(normalizeApiKeys('oops')).toEqual({ anthropic: '', google: '' });
  });
});

describe('normalizeComponents', () => {
  it('createdAt 문자열을 Date로 복원한다', () => {
    const iso = '2026-01-02T03:04:05.000Z';
    const [c] = normalizeComponents([{ id: '1', prompt: 'p', code: 'c', createdAt: iso }]);
    expect(c.createdAt).toBeInstanceOf(Date);
    expect(c.createdAt.toISOString()).toBe(iso);
  });

  it('형식이 잘못된 항목은 걸러낸다', () => {
    const iso = '2026-01-02T03:04:05.000Z';
    const result = normalizeComponents([
      { id: '1', prompt: 'p', code: 'c', createdAt: iso },
      { id: 2, prompt: 'p', code: 'c', createdAt: iso },
      { id: '3', prompt: 'p', code: 'c', createdAt: 'not a date' },
      null,
    ]);
    expect(result.map((c) => c.id)).toEqual(['1']);
  });

  it('배열이 아니면 빈 배열을 반환한다', () => {
    expect(normalizeComponents({})).toEqual([]);
  });
});

describe('normalizeHistory', () => {
  it('문자열만 남기고 최대 개수로 자른다', () => {
    const raw = ['a', 1, 'b', ...Array.from({ length: 20 }, (_, i) => `x${i}`)];
    const result = normalizeHistory(raw);
    expect(result.slice(0, 2)).toEqual(['a', 'b']);
    expect(result).toHaveLength(10);
  });

  it('배열이 아니면 빈 배열을 반환한다', () => {
    expect(normalizeHistory(undefined)).toEqual([]);
  });
});
