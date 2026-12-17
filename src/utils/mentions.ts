const MENTION_REGEX = /(?:^|[\s(])@([a-zA-Z0-9_](?:[a-zA-Z0-9_.]*[a-zA-Z0-9_])?)/g;

export function extractMentions(message: string): string[] {
  if (!message || typeof message !== 'string') {
    return [];
  }

  const seen = new Set<string>();
  const mentions: string[] = [];

  for (const match of message.matchAll(MENTION_REGEX)) {
    const username = match[1];
    if (username && !seen.has(username)) {
      seen.add(username);
      mentions.push(username);
    }
  }

  return mentions;
}

export function escapeRegex(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
