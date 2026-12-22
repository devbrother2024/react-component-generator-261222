import { describe, it, expect, vi } from 'vitest';
import { withModelFallback, withStreamFallback } from './fallback';

describe('withModelFallback', () => {
  it('첫 모델이 성공하면 그 결과를 반환하고 다음 모델은 시도하지 않는다', async () => {
    const attempt = vi.fn(async (model: string) => `ok:${model}`);

    const result = await withModelFallback(['a', 'b'], attempt);

    expect(result).toBe('ok:a');
    expect(attempt).toHaveBeenCalledTimes(1);
    expect(attempt).toHaveBeenCalledWith('a');
  });

  it('첫 모델이 실패하면 다음 모델로 폴백한다', async () => {
    const attempt = vi.fn(async (model: string) => {
      if (model === 'a') throw new Error('a 실패');
      return `ok:${model}`;
    });

    const result = await withModelFallback(['a', 'b'], attempt);

    expect(result).toBe('ok:b');
    expect(attempt).toHaveBeenCalledTimes(2);
  });

  it('모든 모델이 실패하면 마지막 에러를 던진다', async () => {
    const attempt = vi.fn(async (model: string) => {
      throw new Error(`${model} 실패`);
    });

    await expect(withModelFallback(['a', 'b'], attempt)).rejects.toThrow('b 실패');
    expect(attempt).toHaveBeenCalledTimes(2);
  });

  it('모델 목록이 비어 있으면 에러를 던진다', async () => {
    const attempt = vi.fn();

    await expect(withModelFallback([], attempt)).rejects.toThrow();
    expect(attempt).not.toHaveBeenCalled();
  });
});

describe('withStreamFallback', () => {
  async function collectAll(iter: AsyncIterable<string>) {
    const out: string[] = [];
    for await (const v of iter) out.push(v);
    return out;
  }

  it('첫 조각 전에 실패하면 다음 모델의 결과를 쓴다', async () => {
    const out = await collectAll(
      withStreamFallback(['a', 'b'], async function* (model) {
        if (model === 'a') throw new Error('Gemini API error: 503');
        yield 'from-b';
      }),
    );
    expect(out).toEqual(['from-b']);
  });

  it('조각을 낸 뒤 실패하면 폴백하지 않고 에러를 전파한다', async () => {
    const tried: string[] = [];
    const run = collectAll(
      withStreamFallback(['a', 'b'], async function* (model) {
        tried.push(model);
        yield 'partial';
        throw new Error('Gemini API error: 500');
      }),
    );
    await expect(run).rejects.toThrow('500');
    expect(tried).toEqual(['a']);
  });

  it('모든 모델이 실패하면 마지막 에러를 던진다', async () => {
    const run = collectAll(
      withStreamFallback(['a', 'b'], async function* (model) {
        yield* [];
        throw new Error(`fail-${model}`);
      }),
    );
    await expect(run).rejects.toThrow('fail-b');
  });

  it('signal이 중단되면 다음 모델로 폴백하지 않는다', async () => {
    const controller = new AbortController();
    const tried: string[] = [];
    const run = collectAll(
      withStreamFallback(
        ['a', 'b'],
        async function* (model) {
          tried.push(model);
          controller.abort();
          yield* [];
          throw new Error('aborted');
        },
        controller.signal,
      ),
    );
    await expect(run).rejects.toThrow('aborted');
    expect(tried).toEqual(['a']);
  });
});
