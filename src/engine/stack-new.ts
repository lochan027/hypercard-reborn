import type { Stack } from './stack-types';

export function createBlankStack(now?: string): Stack {
  const timestamp = now ?? new Date().toISOString();
  const backgroundId = crypto.randomUUID();
  return {
    id: crypto.randomUUID(),
    name: 'Untitled',
    backgrounds: [{ id: backgroundId, name: 'Background 1', fields: [] }],
    cards: [
      {
        id: crypto.randomUUID(),
        name: 'Card 1',
        backgroundId,
        buttons: [],
        fields: [],
      },
    ],
    currentCardIndex: 0,
    metadata: { createdAt: timestamp, modifiedAt: timestamp },
  };
}
