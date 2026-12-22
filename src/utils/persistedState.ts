import type { GeneratedComponent, Provider } from '../types';
import { MAX_HISTORY } from './promptHistory';

export const STORAGE_KEYS = {
  provider: 'rcg:provider',
  apiKeys: 'rcg:apiKeys',
  history: 'rcg:promptHistory',
  components: 'rcg:components',
} as const;

export const DEFAULT_PROVIDER: Provider = 'google';
const PROVIDERS: Provider[] = ['anthropic', 'google'];

export function normalizeProvider(raw: unknown): Provider {
  return PROVIDERS.includes(raw as Provider) ? (raw as Provider) : DEFAULT_PROVIDER;
}

export function normalizeApiKeys(raw: unknown): Record<Provider, string> {
  const source = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const pick = (provider: Provider) =>
    typeof source[provider] === 'string' ? (source[provider] as string) : '';
  return { anthropic: pick('anthropic'), google: pick('google') };
}

/** 저장된 JSON에서 컴포넌트 목록을 복원한다. createdAt은 Date로 되돌리고 형식이 틀린 항목은 버린다. */
export function normalizeComponents(raw: unknown): GeneratedComponent[] {
  if (!Array.isArray(raw)) return [];
  const result: GeneratedComponent[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const { id, prompt, code, createdAt } = item as Record<string, unknown>;
    if (typeof id !== 'string' || typeof prompt !== 'string' || typeof code !== 'string') continue;
    if (typeof createdAt !== 'string') continue;
    const date = new Date(createdAt);
    if (Number.isNaN(date.getTime())) continue;
    result.push({ id, prompt, code, createdAt: date });
  }
  return result;
}

export function normalizeHistory(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((item): item is string => typeof item === 'string').slice(0, MAX_HISTORY);
}
