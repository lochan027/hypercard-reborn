import type { Stack } from '../../engine/index';

/**
 * Story Adventure: the player types an idea and an agent button continues the
 * story. The agent reply goes into a variable first, because
 * `ask agent ... into field "Story"` would replace the story instead of
 * appending to it. The string literal in the last `put` contains a real line
 * break pair (blank line), since `\n` is not an escape in HyperTalk strings.
 */
const continueScript = [
  'on mouseUp',
  '  put field "Story" into storySoFar',
  '  put field "Your idea" into idea',
  '  put storySoFar & " " & idea & " Continue the story in 2 to 3 sentences." into prompt',
  '  ask agent prompt into reply',
  '  put storySoFar & "\n\n" & reply into field "Story"',
  'end mouseUp',
].join('\n');

const rollScript = 'on mouseUp\n  put random(6) into field "Dice"\nend mouseUp';

export const storyAdventureStack: Stack = {
  id: 'story-stack',
  name: 'Story Adventure',
  backgrounds: [{ id: 'story-bg-1', name: 'Main Background', fields: [] }],
  cards: [
    {
      id: 'story-card-1',
      name: 'Story Card',
      backgroundId: 'story-bg-1',
      buttons: [
        {
          id: 'story-btn-continue',
          name: 'Continue story',
          style: 'default',
          rect: { x: 10, y: 300, w: 140, h: 28 },
          script: continueScript,
          persona:
            'You are a warm, imaginative storyteller. Continue the story the player gives you in a vivid, friendly voice. ' +
            'Follow the idea the player suggests, keep the tone suitable for all ages, and write only the continuation.',
        },
        {
          id: 'story-btn-roll',
          name: 'Roll the dice',
          style: 'default',
          rect: { x: 160, y: 300, w: 140, h: 28 },
          script: rollScript,
        },
      ],
      fields: [
        {
          id: 'story-fld-welcome',
          name: 'Welcome',
          rect: { x: 10, y: 10, w: 490, h: 40 },
          text: 'Write a story together. Type an idea, then click "Continue story". Click "Roll the dice" for a random number.',
        },
        {
          id: 'story-fld-story',
          name: 'Story',
          rect: { x: 10, y: 56, w: 490, h: 140 },
          text:
            'Once upon a time, a small lighthouse keeper named Mara found a glowing bottle washed up on the rocks. ' +
            'Inside was a tiny map, and the ink was still wet. Far out at sea, a light blinked back at her.',
        },
        {
          id: 'story-fld-idea',
          name: 'Your idea',
          rect: { x: 10, y: 204, w: 490, h: 40 },
          text: '',
        },
        {
          id: 'story-fld-dice',
          name: 'Dice',
          rect: { x: 10, y: 252, w: 80, h: 32 },
          text: '',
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
