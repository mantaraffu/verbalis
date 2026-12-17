import type { LanguagePack, LexiconEntry } from './types';

/** ENGLISH LEXICON — basic parity to prove the multi-language architecture. */
const entries: LexiconEntry[] = [
  { id: 'en-insult-idiot', category: 'insult', severity: 60, terms: ['idiot', 'idiots', 'moron', 'morons', 'imbecile'], note: 'personal insult' },
  { id: 'en-insult-stupid', category: 'insult', severity: 56, terms: ['stupid', 'dumb', 'dumbass'], note: 'personal insult' },
  { id: 'en-insult-loser', category: 'insult', severity: 64, terms: ['loser', 'losers', 'failure'], note: 'personal devaluation' },
  { id: 'en-insult-bastard', category: 'insult', severity: 62, terms: ['bastard', 'bitch', 'asshole', 'dickhead', 'prick'], note: 'vulgar insult' },
  { id: 'en-aggr-shutup', category: 'aggression', severity: 54, terms: ['shut up', 'shut your mouth', 'fuck off'], note: 'hostile demand' },
  { id: 'en-threat-kill', category: 'threat', severity: 96, patterns: ['\\bi (will|am going to|gonna) kill you\\b', '\\bi\'ll kill you\\b'], note: 'death threat', flags: ['escalation'] },
  { id: 'en-threat-hurt', category: 'threat', severity: 88, terms: ['i will hurt you', 'i\u2019ll hurt you', 'you will pay for this', 'you\u2019ll pay for this', 'i will make you pay', 'i\u2019ll make you pay', 'make you pay', 'i know where you live'], note: 'threat of harm' },
  { id: 'en-disc-slur', category: 'discrimination', severity: 88, terms: ['faggot', 'faggots', 'nigger', 'retard', 'retards'], note: 'discriminatory slur', target: 'group', flags: ['escalation'] },
  { id: 'en-hate-death', category: 'hate', severity: 94, terms: ['death to', 'should be exterminated', 'should not exist'], note: 'hate speech', target: 'group', flags: ['escalation'] },
  { id: 'en-hum-worthless', category: 'humiliation', severity: 80, terms: ['you are worthless', 'nobody wants you', 'you are nothing', 'you are pathetic'], note: 'personal devaluation', negationSensitive: false },
  { id: 'en-man-manipulation', category: 'manipulation', severity: 74, terms: ['nobody will believe you', 'you are crazy', 'if you leave me', 'you owe me'], note: 'coercive control' },
  { id: 'en-prof-fuck', category: 'profanity', severity: 34, terms: ['fuck', 'fucking', 'shit', 'bullshit', 'damn'], note: 'profanity' },
  { id: 'en-sarc-genius', category: 'sarcasm', severity: 42, terms: ['nice job genius', 'what a genius', 'well done genius'], note: 'derisive sarcasm' },
];

export const englishPack: LanguagePack = {
  code: 'en',
  label: 'English',
  speechCode: 'en-US',
  entries,
  criticism: {
    terms: [
      'i disagree',
      'i don\u2019t agree',
      'this idea is wrong',
      'that is incorrect',
      'i don\u2019t think so',
      'bad idea',
      'that is a mistake',
      'i don\u2019t like it',
      'your argument is flawed',
    ],
  },
  disagreement: {
    terms: ['i disagree', 'i don\u2019t agree', 'i see it differently', 'we can disagree', 'not true'],
  },
  positive: {
    terms: ['well done', 'great job', 'thank you', 'i agree', 'interesting', 'good point'],
  },
  groupTargets: {
    terms: ['you people', 'those people', 'immigrants', 'women', 'gay people', 'black people', 'jews', 'muslims', 'disabled people', 'your kind', 'your race'],
  },
  ideaTargets: {
    terms: ['this idea', 'your point', 'your argument', 'the project', 'your opinion', 'what you say', 'your proposal', 'your work'],
  },
  selfTargets: {
    terms: ['i am', 'i feel', 'i\u2019m such', 'i am such'],
  },
  directTargets: {
    terms: ['you', 'your', 'you are', 'you\u2019re', 'with you'],
  },
  negators: ['not', 'never', 'no', 'without'],
  negationBlockers: ['no doubt', 'without a doubt', 'not only'],
  intensifiers: ['really', 'very', 'totally', 'completely', 'absolutely', 'always'],
  diminishers: ['a bit', 'a little', 'kind of', 'maybe', 'just joking', 'just kidding'],
  sarcasmMarkers: {
    terms: ['just kidding', 'just joking', 'joking', 'nice job genius', 'what a genius', 'sure you are'],
  },
  reportedMarkers: {
    terms: ['he said', 'she said', 'they said', 'said that', 'according to', 'told me'],
  },
  hypotheticalMarkers: {
    terms: ['imagine', 'suppose', 'for example', 'hypothetically', 'if someone', 'if i were'],
  },
  quotationIntro: { terms: ['quote', 'said:', 'their words'] },
  labels: {
    respectfulNeutral: 'No relevant toxicity detected: neutral or descriptive content.',
    criticism: 'Criticism of the content, not the person: not classified as toxicity.',
    disagreement: 'Respectful disagreement: not toxicity.',
    negation: 'Negation weakens or cancels the expression.',
    quoted: 'Quoted or reported expression, not a direct attack.',
    reported: 'Reference to someone else\u2019s words.',
    hypothetical: 'Hypothetical or example context.',
    irony: 'Possible irony or declared joke: reduced intensity.',
    selfDirected: 'Self-referential devaluation, not aimed at others.',
    escalation: 'Severe or repeated expression: escalation detected.',
    intensifier: 'Intensifier present',
    diminisher: 'Mitigator present',
    directAddress: 'Directly addressed to the listener',
    targetPerson: 'Target: a person',
    targetGroup: 'Target: a social group',
    targetIdea: 'Target: an idea, not a person',
    targetSelf: 'Target: the speaker',
    targetUnknown: 'Target not identifiable',
    matched: 'Matched expressions',
  },
};
