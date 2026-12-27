/**
 * The free level test on the landing page: 20 questions in three parts.
 * The page scores itself to show the level at once; the server
 * (functions/levelTest.js) keeps the same key and scores again from the raw
 * answers before anything reaches the Telegram chat. Change both together.
 *
 * @module level-test/questions
 */

/** Raise it with every change to the questions, and add the key to the server. */
export const TEST_VERSION = 2;

export const PASSAGE = {
  title: 'How to Remember More',
  paragraphs: [
    'In the 1880s, German psychologist Hermann Ebbinghaus learned lists of meaningless syllables and tested his own memory. He found that without review, people forget about 70% of new information within 24 hours. He also noticed that meaningful material, such as poetry, was about ten times easier to learn.',
    'The good news is that each review makes a memory stronger, and short reviews spread over several days work better than one long session. This method, called spaced repetition, is now used in many language-learning apps. The advice for students is simple: understand first, memorise second, and review little and often.',
  ],
};

const mc = (text, options, answer) => ({ kind: 'mc', text, options, answer });
const tfng = (text, answer) => ({ kind: 'tfng', text, options: ['True', 'False', 'Not Given'], answer });

export const PARTS = [
  {
    id: 'grammar',
    questions: [
      mc('She ___ to the gym three times a week.', ['go', 'is going', 'goes', 'going'], 'C'),
      mc('If I ___ more time, I would learn another language.', ['had', 'have', 'will have', 'would have'], 'A'),
      mc('By the time we arrived, the concert ___.', ['already starts', 'has already started', 'will already start', 'had already started'], 'D'),
      mc('I’m used to ___ up early.', ['get', 'getting', 'got', 'have got'], 'B'),
      mc('The project ___ by the manager yesterday.', ['approved', 'has approved', 'was approved', 'is approving'], 'C'),
      mc('Hardly ___ home when my friends called with good news.', ['I had got', 'I got', 'did I get', 'had I got'], 'D'),
      mc('You ___ have come to the party. It was great fun!', ['should', 'can', 'shall', 'need'], 'A'),
    ],
  },
  {
    id: 'vocabulary',
    questions: [
      mc('Good editors always ___ attention to detail.', ['make', 'put', 'do', 'pay'], 'D'),
      mc('Her instructions were so ___ that everyone knew exactly what to do.', ['vague', 'precise', 'previous', 'precious'], 'B'),
      mc('Choose the closest meaning of “enormous”.', ['tiny', 'ordinary', 'huge', 'narrow'], 'C'),
      mc('The discovery was a real ___ in solar energy research.', ['breakthrough', 'breakout', 'breakaway', 'breakpoint'], 'A'),
      mc('He’s very ___. He always keeps his promises.', ['reliant', 'relieved', 'relative', 'reliable'], 'D'),
      mc('The new timetable will ___ effect next month.', ['make', 'take', 'bring', 'hold'], 'B'),
      mc('We decided to ___ the picnic until Sunday so that more friends could join us.', ['put up', 'put on', 'put off', 'put out'], 'C'),
    ],
  },
  {
    id: 'reading',
    passage: true,
    questions: [
      mc('Without review, how much new information do people forget within 24 hours?', ['about 30%', 'about 50%', 'almost none', 'about 70%'], 'D'),
      tfng('Ebbinghaus did his memory experiments in the 19th century.', 'T'),
      tfng('Ebbinghaus found poetry harder to learn than meaningless syllables.', 'F'),
      tfng('Several short reviews work better than one long study session.', 'T'),
      tfng('A German university paid for Ebbinghaus’s research.', 'NG'),
      mc('What is the writer’s main advice in the final paragraph?', ['Memorise everything in one session', 'Review only once a week', 'Understand the material before memorising it', 'Study only with language apps'], 'C'),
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
