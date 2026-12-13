/**
 * The free level test on the landing page: 20 questions in three parts.
 * The page scores itself to show the level at once; the server
 * (functions/levelTest.js) keeps the same key and scores again from the raw
 * answers before anything reaches the Telegram chat. Change both together.
 *
 * @module level-test/questions
 */

export const PASSAGE = {
  title: 'The Forgetting Curve',
  paragraphs: [
    'In the 1880s, German psychologist Hermann Ebbinghaus memorised lists of meaningless syllables and tested himself at intervals. His finding was striking: within twenty-four hours, people forget roughly seventy percent of new information unless they review it. He called this decline the “forgetting curve”.',
    'The curve, however, can be flattened. Each time material is reviewed, the memory trace becomes stronger and the rate of forgetting slows. Crucially, reviews work best when they are spaced out — a short review one day later, then three days later, then a week later — rather than massed into a single long session. This technique, known as spaced repetition, is now built into many language-learning apps.',
    'Ebbinghaus also discovered that meaningful material is far easier to retain: he needed roughly ten times more effort to memorise nonsense syllables than verses of poetry. The lesson for students is simple — understand first, memorise second, and review little and often.',
  ],
};

const mc = (text, options, answer) => ({ kind: 'mc', text, options, answer });
const tfng = (text, answer) => ({ kind: 'tfng', text, options: ['True', 'False', 'Not Given'], answer });

export const PARTS = [
  {
    id: 'grammar',
    questions: [
      mc('She ___ to the gym three times a week.', ['go', 'goes', 'going', 'is go'], 'B'),
      mc('If I ___ more time, I would learn another language.', ['have', 'had', 'will have', 'would have'], 'B'),
      mc('By the time we arrived, the film ___.', ['already started', 'has already started', 'had already started', 'was already starting'], 'C'),
      mc('I’m not used to ___ up so early.', ['get', 'getting', 'got', 'have got'], 'B'),
      mc('The report ___ by the manager yesterday.', ['reviewed', 'was reviewed', 'has reviewed', 'is reviewing'], 'B'),
      mc('Hardly ___ the house when it started to rain.', ['I had left', 'had I left', 'I left', 'did I leave'], 'B'),
      mc('You ___ have told me earlier — now it’s too late.', ['should', 'must', 'can', 'would'], 'A'),
    ],
  },
  {
    id: 'vocabulary',
    questions: [
      mc('Good editors always ___ attention to detail.', ['pay', 'give', 'make', 'put'], 'A'),
      mc('His instructions were so ___ that nobody knew what to do.', ['vague', 'vivid', 'valid', 'vast'], 'A'),
      mc('Choose the closest meaning of “enormous”.', ['tiny', 'huge', 'ordinary', 'narrow'], 'B'),
      mc('The new medicine was a real ___ for cancer treatment.', ['breakthrough', 'breakdown', 'breakout', 'break-in'], 'A'),
      mc('He’s very ___ — he always keeps his promises.', ['reliable', 'reliant', 'relieved', 'relative'], 'A'),
      mc('The new rules will ___ effect next month.', ['take', 'make', 'bring', 'hold'], 'A'),
      mc('We had to ___ the meeting until Friday because the CEO was ill.', ['put off', 'put up', 'put on', 'put out'], 'A'),
    ],
  },
  {
    id: 'reading',
    passage: true,
    questions: [
      mc('Without review, roughly how much new information is forgotten within 24 hours?', ['about 30%', 'about 50%', 'about 70%', 'almost none'], 'C'),
      tfng('Ebbinghaus ran his memory experiments in the 19th century.', 'T'),
      tfng('Ebbinghaus found poetry more difficult to memorise than nonsense syllables.', 'F'),
      tfng('According to the passage, spaced reviews work better than one long study session.', 'T'),
      tfng('Ebbinghaus’s research received funding from a German university.', 'NG'),
      mc('What is the writer’s main advice in the final paragraph?', ['Memorise everything in one session', 'Understand the material before memorising it', 'Avoid learning meaningless material', 'Review only once a week'], 'B'),
    ],
  },
];

/** Every question in order, each knowing its part and number. */
export const QUESTIONS = PARTS.flatMap((part) =>
  part.questions.map((q) => ({ ...q, part: part.id, passage: !!part.passage })),
).map((q, i) => ({ ...q, n: i + 1 }));

/** The value a choice stores: A–D, or T / F / NG. */
export function choiceValue(q, index) {
  return q.kind === 'tfng' ? ['T', 'F', 'NG'][index] : 'ABCD'[index];
}

export const LEVELS = [
  { id: 'A1', min: 0 },
  { id: 'A2', min: 6 },
  { id: 'B1', min: 10 },
  { id: 'B2', min: 14 },
  { id: 'C1', min: 18 },
];

export function score(answers) {
  const right = QUESTIONS.map((q, i) => answers[i] === q.answer);
  const total = right.filter(Boolean).length;
  const level = [...LEVELS].reverse().find((l) => total >= l.min);
  const parts = Object.fromEntries(PARTS.map((p) => {
    const idx = QUESTIONS.map((q, i) => (q.part === p.id ? i : -1)).filter((i) => i >= 0);
    return [p.id, { score: idx.filter((i) => right[i]).length, total: idx.length }];
  }));
  return { score: total, total: QUESTIONS.length, level, parts };
}
