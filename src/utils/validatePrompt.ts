export const MAX_PROMPT_LENGTH = 500;

export interface PromptValidation {
  valid: boolean;
  length: number;
  max: number;
}

/** 프롬프트 길이를 검증한다. 앞뒤 공백은 제외하고 코드 포인트 기준으로 센다. */
export function validatePrompt(prompt: string): PromptValidation {
  const length = [...prompt.trim()].length;
  return { valid: length <= MAX_PROMPT_LENGTH, length, max: MAX_PROMPT_LENGTH };
}
