import { ResponseError } from '../middleware/error.middleware';

export function isExternalUrl(value: string): boolean {
  return /^https?:\/\//i.test(value);
}

function normalizeRawPhotoInput(raw: unknown): string[] {
  if (!raw) {
    return [];
  }

  if (Array.isArray(raw)) {
    return raw.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
  }

  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) {
      return [];
    }
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          return parsed.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
        }
      } catch {
        throw new ResponseError(400, 'Invalid photoUrls JSON array');
      }
    }
    return [trimmed];
  }

  throw new ResponseError(400, 'Photo URLs must be a string or an array of strings');
}

export function extractExternalPhotoUrls(data: { photoUrls?: unknown; photo?: unknown }): string[] {
  const candidates = [
    ...normalizeRawPhotoInput(data.photoUrls),
    ...normalizeRawPhotoInput(data.photo),
  ];

  const validUrls: string[] = [];
  const seen = new Set<string>();

  for (const candidate of candidates) {
    const trimmed = candidate.trim();
    let parsed: URL;
    try {
      parsed = new URL(trimmed);
    } catch {
      throw new ResponseError(400, `Invalid photo URL: ${trimmed}`);
    }

    if (parsed.protocol !== 'https:') {
      throw new ResponseError(400, `Photo URL must use https://: ${trimmed}`);
    }

    if (!seen.has(trimmed)) {
      seen.add(trimmed);
      validUrls.push(trimmed);
    }
  }

  return validUrls;
}
