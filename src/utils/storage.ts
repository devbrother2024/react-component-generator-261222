/** localStorage에서 JSON 값을 읽는다. 값이 없거나 깨져 있거나 접근할 수 없으면 fallback을 반환한다. */
export function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

/** localStorage에 JSON으로 저장한다. 용량 초과나 접근 불가 상황에서도 예외를 던지지 않는다. */
export function writeStorage(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // 저장 실패는 앱 동작을 막지 않는다. 새로고침 시 복원만 되지 않는다.
  }
}
