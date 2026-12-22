import { useState, useEffect } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import { readStorage, writeStorage } from '../utils/storage';

/**
 * useState와 같지만 값을 localStorage에 저장하고 새로고침 시 복원한다.
 * normalize는 저장된 원본(unknown)을 검증·변환한다. 없으면 저장된 값을 그대로 쓴다.
 */
export function usePersistentState<T>(
  key: string,
  initial: T,
  normalize?: (raw: unknown) => T,
): [T, Dispatch<SetStateAction<T>>] {
  const [value, setValue] = useState<T>(() => {
    const raw = readStorage<unknown>(key, undefined);
    if (raw === undefined) return initial;
    return normalize ? normalize(raw) : (raw as T);
  });

  useEffect(() => {
    writeStorage(key, value);
  }, [key, value]);

  return [value, setValue];
}
