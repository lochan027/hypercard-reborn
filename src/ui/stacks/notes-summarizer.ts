import type { Stack } from '../../engine/index';

/**
 * Notes Summarizer demo stack: one card, one agent button.
 * "Summarize" sends the Notes text plus a fixed instruction and writes the
 * reply into the Summary field. Script text is ASCII only.
 */
export const notesSummarizerStack: Stack = {
  id: 'notes-stack',
  name: 'Notes Summarizer',
  backgrounds: [{ id: 'notes-bg-1', name: 'Main Background', fields: [] }],
  cards: [
    {
      id: 'notes-card-1',
      name: 'Notes Card',
      backgroundId: 'notes-bg-1',
      buttons: [
        {
          id: 'notes-btn-summarize',
          name: 'Summarize',
          style: 'default',
          rect: { x: 10, y: 300, w: 110, h: 28 },
          persona: 'You are a precise note-taker.',
          script:
            'on mouseUp\n' +
            '  put field "Notes" into notesText\n' +
            '  put "Summarize the following notes in one sentence: " & notesText into promptText\n' +
            '  ask agent promptText into field "Summary"\n' +
            'end mouseUp',
        },
      ],
      fields: [
        {
          id: 'notes-fld-welcome',
          name: 'Welcome',
          rect: { x: 10, y: 10, w: 490, h: 50 },
          text:
            'Edit the notes below, then click Summarize to get a one-sentence summary of them.',
        },
        {
          id: 'notes-fld-notes',
          name: 'Notes',
          rect: { x: 10, y: 70, w: 490, h: 150 },
          text:
            'Team meeting, Monday. The launch date moved from March 3 to March 17 because ' +
            'the payment provider needs two more weeks to finish its security review. ' +
            'Dana will update the website copy and the pricing page by March 10. ' +
            'Luis will run a final round of tests on the mobile app and report any ' +
            'blocking bugs by March 12. Support will receive a short training session ' +
            'on March 14. Budget is unchanged. Next meeting is on Friday to confirm ' +
            'that everything is on track.',
        },
        {
          id: 'notes-fld-summary',
          name: 'Summary',
          rect: { x: 10, y: 230, w: 490, h: 60 },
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
