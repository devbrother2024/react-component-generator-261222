// 모델 목록을 순서대로 시도하고, 실패하면 다음 모델로 폴백한다.
// 첫 성공 결과를 반환하고, 모두 실패하면 마지막 에러를 던진다.
export async function withModelFallback<T>(
  models: string[],
  attempt: (model: string) => Promise<T>,
): Promise<T> {
  if (models.length === 0) {
    throw new Error('시도할 모델이 없습니다.');
  }

  let lastError: unknown;
  for (const model of models) {
    try {
      return await attempt(model);
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError;
}

/**
 * 스트리밍 버전 폴백. 첫 조각을 내보내기 전에 실패한 모델만 다음 모델로 넘어간다.
 * 이미 조각을 내보냈거나 signal이 중단되었다면 에러를 그대로 전파한다.
 */
export async function* withStreamFallback(
  models: string[],
  attempt: (model: string) => AsyncIterable<string>,
  signal?: AbortSignal,
): AsyncGenerator<string> {
  if (models.length === 0) {
    throw new Error('시도할 모델이 없습니다.');
  }

  let lastError: unknown;
  for (const model of models) {
    let started = false;
    try {
      for await (const text of attempt(model)) {
        started = true;
        yield text;
      }
      return;
    } catch (err) {
      if (started || signal?.aborted) throw err;
      lastError = err;
    }
  }
  throw lastError;
}
