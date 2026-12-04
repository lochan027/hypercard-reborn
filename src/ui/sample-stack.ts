import type { Stack } from '../engine/index';

/**
 * A hard-coded sample stack used to seed the Browse Mode UI on startup.
 * Contains two cards, one shared background, with at least one button and
 * one field per card. Must pass validateStack() from the engine.
 */
export const sampleStack: Stack = {
  id: 'stack-1',
  name: 'Welcome to HyperCard Reborn',
  backgrounds: [
    {
      id: 'bg-1',
      name: 'Main Background',
      fields: [],
    },
  ],
  cards: [
    {
      id: 'card-1',
      name: 'Welcome Card',
      backgroundId: 'bg-1',
      buttons: [
        {
          id: 'btn-1-1',
          name: 'Next Card →',
          style: 'default',
          rect: { x: 390, y: 300, w: 110, h: 28 },
          script: 'on mouseUp\n  go next card\nend mouseUp',
        },
        {
          id: 'btn-1-2',
          name: 'About',
          style: 'default',
          rect: { x: 10, y: 300, w: 80, h: 28 },
          script: 'on mouseUp\n  go to card 2\nend mouseUp',
        },
      ],
      fields: [
        {
          id: 'fld-1-1',
          name: 'Title',
          rect: { x: 10, y: 10, w: 490, h: 40 },
          text: 'Welcome to HyperCard Reborn!',
        },
        {
          id: 'fld-1-2',
          name: 'Body',
          rect: { x: 10, y: 60, w: 490, h: 220 },
          text:
            'HyperCard Reborn is a faithful recreation of the classic HyperCard environment.\n\n' +
            'Navigate between cards using the buttons below or the Previous / Next controls in the menu bar.\n\n' +
            'You can edit this text directly — click anywhere in a field to begin typing.',
        },
      ],
    },
    {
      id: 'card-2',
      name: 'About Card',
      backgroundId: 'bg-1',
      buttons: [
        {
          id: 'btn-2-1',
          name: '← Previous Card',
          style: 'default',
          rect: { x: 10, y: 300, w: 130, h: 28 },
          script: 'on mouseUp\n  go previous card\nend mouseUp',
        },
        {
          id: 'btn-2-2',
          name: 'Back to Start',
          style: 'default',
          rect: { x: 390, y: 300, w: 110, h: 28 },
          script: 'on mouseUp\n  go to card 1\nend mouseUp',
        },
      ],
      fields: [
        {
          id: 'fld-2-1',
          name: 'Title',
          rect: { x: 10, y: 10, w: 490, h: 40 },
          text: 'About This Stack',
        },
        {
          id: 'fld-2-2',
          name: 'Info',
          rect: { x: 10, y: 60, w: 490, h: 220 },
          text:
            'This is the sample stack bundled with HyperCard Reborn.\n\n' +
            'Stack: Welcome to HyperCard Reborn\n' +
            'Cards: 2\n' +
            'Engine: HyperTalk interpreter v1\n\n' +
            'Feel free to modify this stack — your changes are stored in React state while the app is running.',
        },
      ],
    },
  ],
  currentCardIndex: 0,
  metadata: {
    createdAt: '2025-01-01T00:00:00.000Z',
    modifiedAt: '2025-01-01T00:00:00.000Z',
  },
};
