// ─────────────────────────────────────────────────────────────────────────────
// templates.mjs — interview blueprints.
//
// A template is the plan an interviewer runs: an ordered list of sections with
// a time budget, what to say, which problems to push, and how the rubric is
// weighted for that kind of interview. The dashboard turns a template into a
// room; the room uses the weights when it scores; the report uses the section
// timeline to show where the time went.
//
// Everything here is data plus pure functions, so both tiers can import it.
// ─────────────────────────────────────────────────────────────────────────────
import { v } from './validation.mjs';
import { normalizeWeights, SIGNAL_BY_ID } from './rubric.mjs';
import { PROBLEM_BY_ID } from './problems.mjs';

export const INTERVIEW_LEVELS = [
  { id: 'junior', label: 'Junior', years: '0–2', guidance: 'Focus on fundamentals and learning speed; give hints early.' },
  { id: 'mid', label: 'Mid-level', years: '2–5', guidance: 'Expect a working solution plus one edge case unprompted.' },
  { id: 'senior', label: 'Senior', years: '5–8', guidance: 'Push on trade-offs, complexity and operability.' },
  { id: 'staff', label: 'Staff / Principal', years: '8+', guidance: 'Design quality, ambiguity handling and system-wide consequences.' },
];

export const LEVEL_BY_ID = Object.fromEntries(INTERVIEW_LEVELS.map((l) => [l.id, l]));

export const SECTION_KINDS = ['warmup', 'coding', 'design', 'debugging', 'review', 'discussion', 'wrapup'];

/** Prompts that are not tied to a problem in the bank. */
export const DISCUSSION_PROMPTS = [
  {
    id: 'ownership',
    category: 'Behavioural',
    prompt: 'Tell me about a system you owned end to end. What would you change if you rebuilt it today?',
    probes: ['What was the hardest operational problem?', 'How did you decide what not to build?'],
  },
  {
    id: 'conflict',
    category: 'Behavioural',
    prompt: 'Describe a time you disagreed with a teammate on a technical decision. How did it resolve?',
    probes: ['What evidence did you bring?', 'What would you do differently now?'],
  },
  {
    id: 'failure',
    category: 'Behavioural',
    prompt: 'Walk me through a production incident you were part of. What did you learn?',
    probes: ['What was the detection gap?', 'Which guard rail did you add afterwards?'],
  },
  {
    id: 'ambiguity',
    category: 'Design',
    prompt: 'Design a rate limiter for a public API. Start by telling me what you need to know.',
    probes: ['Where does it live?', 'What happens when the limiter itself fails?'],
  },
  {
    id: 'scaling',
    category: 'Design',
    prompt: 'A URL shortener gets 10k writes/s and 100k reads/s. Sketch the storage and cache layers.',
    probes: ['How do you handle hot keys?', 'What is your eviction policy?'],
  },
  {
    id: 'consistency',
    category: 'Design',
    prompt: 'Two services must update a shared balance atomically. What are the options and their failure modes?',
    probes: ['Idempotency keys?', 'What does the reconciliation job look like?'],
  },
  {
    id: 'observability',
    category: 'Operations',
    prompt: "Your service's p99 doubled after a deploy with no error-rate change. How do you investigate?",
    probes: ['Which dashboards first?', 'How do you decide to roll back?'],
  },
  {
    id: 'testing',
    category: 'Craft',
    prompt: 'How do you decide what to unit-test, integration-test and end-to-end-test in a new service?',
    probes: ['What is your flakiness budget?', 'Where do you put the seams?'],
  },
  {
    id: 'performance',
    category: 'Craft',
    prompt: 'A page takes 6 seconds to become interactive. Talk me through how you would find the bottleneck.',
    probes: ['What do you measure first?', 'Which fix is cheapest?'],
  },
  {
    id: 'security',
    category: 'Security',
    prompt: 'Threat-model a password reset flow. What can go wrong at each step?',
    probes: ['Token lifetime?', 'How do you prevent enumeration?'],
  },
];

export const PROMPT_BY_ID = Object.fromEntries(DISCUSSION_PROMPTS.map((p) => [p.id, p]));

// ── Schemas ─────────────────────────────────────────────────────────────────

const sectionSchema = v.object({
  id: v.string().min(1).max(60),
  title: v.string().min(2).max(120),
  kind: v.enum(SECTION_KINDS),
  minutes: v.number().int().min(1).max(120),
  prompt: v.string().max(4_000).default(''),
  problemIds: v.array(v.string()).max(10).default([]),
  signals: v.array(v.string()).max(20).default([]),
  notes: v.string().max(2_000).default(''),
});

export const templateSchema = v.object({
  id: v.string().min(2).max(60).slug(),
  name: v.string().min(3).max(120),
  description: v.string().min(10).max(1_000),
  level: v.enum(INTERVIEW_LEVELS.map((l) => l.id)),
  durationMinutes: v.number().int().min(10).max(240),
  defaultLanguage: v.string().min(1).max(30),
  tags: v.array(v.string()).max(12),
  sections: v.array(sectionSchema).min(1).max(12),
  rubricWeights: v.record(v.number()),
  followUps: v.array(v.string()).max(10).default([]),
});

/** @type {Array<ReturnType<typeof buildTemplate>>} */
const RAW_TEMPLATES = [
  {
    id: 'algorithms-sprint',
    name: 'Algorithms sprint',
    description: 'Two medium problems back to back. Tests speed, correctness and complexity reasoning under time pressure.',
    level: 'mid',
    durationMinutes: 45,
    defaultLanguage: 'python',
    tags: ['Algorithms', 'Data structures', 'Speed'],
    sections: [
      {
        id: 'intro',
        title: 'Intro & expectations',
        kind: 'warmup',
        minutes: 3,
        prompt: 'Set the stage: they should think aloud, ask questions, and treat you as a pair partner.',
        problemIds: [],
        signals: ['clarifies-ambiguity'],
        notes: '',
      },
      {
        id: 'problem-1',
        title: 'Primary problem',
        kind: 'coding',
        minutes: 22,
        prompt: 'Push one medium problem. Offer the first hint at the 10-minute mark if there is no progress.',
        problemIds: ['two-sum', 'longest-substring-without-repeating-characters', 'group-anagrams'],
        signals: ['states-complexity', 'tests-edge-cases'],
        notes: '',
      },
      {
        id: 'problem-2',
        title: 'Follow-up problem',
        kind: 'coding',
        minutes: 15,
        prompt: 'A second, shorter problem. Prioritise a working solution over an optimal one.',
        problemIds: ['valid-parentheses', 'merge-intervals', 'binary-search'],
        signals: ['recovers-from-bug'],
        notes: '',
      },
      {
        id: 'wrap',
        title: 'Wrap-up & questions',
        kind: 'wrapup',
        minutes: 5,
        prompt: 'Ask what they would improve with more time, then leave room for their questions.',
        problemIds: [],
        signals: [],
        notes: '',
      },
    ],
    rubricWeights: { technicalScore: 0.45, problemSolvingScore: 0.3, communicationScore: 0.1, codeQualityScore: 0.1, collaborationScore: 0.05 },
    followUps: ['What is the complexity of your solution, and can you do better?', 'How would this change if the input did not fit in memory?'],
  },
  {
    id: 'frontend-fundamentals',
    name: 'Frontend fundamentals',
    description: 'JavaScript fluency, component design and layout. Aimed at product engineers who ship UI.',
    level: 'mid',
    durationMinutes: 60,
    defaultLanguage: 'typescript',
    tags: ['Frontend', 'JavaScript', 'React', 'CSS'],
    sections: [
      {
        id: 'intro',
        title: 'Intro',
        kind: 'warmup',
        minutes: 4,
        prompt: 'Ask about the last UI they shipped and what made it hard.',
        problemIds: [],
        signals: ['clarifies-ambiguity'],
        notes: '',
      },
      {
        id: 'js-coding',
        title: 'JavaScript coding',
        kind: 'coding',
        minutes: 20,
        prompt: 'A data-manipulation or async problem. Watch for immutability and error handling.',
        problemIds: ['debounce-throttle', 'flatten-nested-array', 'promise-pool'],
        signals: ['tests-edge-cases', 'states-complexity'],
        notes: '',
      },
      {
        id: 'component',
        title: 'Component design',
        kind: 'design',
        minutes: 20,
        prompt: 'Design a small interactive component (autocomplete, table, or infinite list). Discuss state, accessibility and rendering cost.',
        problemIds: ['lru-cache'],
        signals: ['names-invariants'],
        notes: '',
      },
      {
        id: 'css',
        title: 'Layout & CSS',
        kind: 'discussion',
        minutes: 10,
        prompt: 'A layout scenario: sticky header, responsive grid, long-word overflow. Talk through the approach before writing.',
        problemIds: [],
        signals: [],
        notes: '',
      },
      {
        id: 'wrap',
        title: 'Wrap-up',
        kind: 'wrapup',
        minutes: 6,
        prompt: 'Leave time for questions and explain what happens next.',
        problemIds: [],
        signals: [],
        notes: '',
      },
    ],
    rubricWeights: { technicalScore: 0.3, problemSolvingScore: 0.2, communicationScore: 0.2, codeQualityScore: 0.2, collaborationScore: 0.1 },
    followUps: ['How would you test this component?', 'What would you lazy-load here?'],
  },
  {
    id: 'backend-systems',
    name: 'Backend & APIs',
    description: 'Data modelling, API shape, correctness and failure modes. Includes a small coding warm-up.',
    level: 'senior',
    durationMinutes: 60,
    defaultLanguage: 'python',
    tags: ['Backend', 'APIs', 'Databases', 'Reliability'],
    sections: [
      {
        id: 'intro',
        title: 'Intro',
        kind: 'warmup',
        minutes: 4,
        prompt: 'Ask which backend they own and what its SLO is.',
        problemIds: [],
        signals: [],
        notes: '',
      },
      {
        id: 'warmup-code',
        title: 'Coding warm-up',
        kind: 'coding',
        minutes: 15,
        prompt: 'A short algorithmic task to get them typing. Keep it easy; this is about confidence.',
        problemIds: ['rate-limiter', 'valid-parentheses'],
        signals: ['tests-edge-cases'],
        notes: '',
      },
      {
        id: 'api-design',
        title: 'API & data model',
        kind: 'design',
        minutes: 22,
        prompt: 'Design the endpoints, payloads and storage for a small product feature. Probe pagination, idempotency and versioning.',
        problemIds: [],
        signals: ['names-invariants', 'clarifies-ambiguity'],
        notes: '',
      },
      {
        id: 'failure-modes',
        title: 'Failure modes',
        kind: 'discussion',
        minutes: 13,
        prompt: 'What breaks at 10× traffic? What is the retry story? Where do you put the queue?',
        problemIds: [],
        signals: ['states-complexity'],
        notes: '',
      },
      {
        id: 'wrap',
        title: 'Wrap-up',
        kind: 'wrapup',
        minutes: 6,
        prompt: 'Questions from the candidate.',
        problemIds: [],
        signals: [],
        notes: '',
      },
    ],
    rubricWeights: { technicalScore: 0.35, problemSolvingScore: 0.25, communicationScore: 0.15, codeQualityScore: 0.15, collaborationScore: 0.1 },
    followUps: ['How would you migrate this schema with zero downtime?', 'What do you cache, and how do you invalidate it?'],
  },
  {
    id: 'system-design',
    name: 'System design',
    description: 'A single open-ended design problem, run as a structured conversation rather than a coding exercise.',
    level: 'senior',
    durationMinutes: 60,
    defaultLanguage: 'markdown',
    tags: ['System design', 'Architecture', 'Scalability'],
    sections: [
      {
        id: 'requirements',
        title: 'Requirements & scope',
        kind: 'warmup',
        minutes: 8,
        prompt: 'Do not let them design until they have stated functional and non-functional requirements and a scale estimate.',
        problemIds: [],
        signals: ['clarifies-ambiguity'],
        notes: '',
      },
      {
        id: 'high-level',
        title: 'High-level architecture',
        kind: 'design',
        minutes: 15,
        prompt: 'Components, data flow and storage choices. Use the whiteboard.',
        problemIds: [],
        signals: ['names-invariants'],
        notes: '',
      },
      {
        id: 'deep-dive',
        title: 'Deep dive',
        kind: 'design',
        minutes: 22,
        prompt: 'Pick the most interesting component and go deep: partitioning, consistency, failure handling.',
        problemIds: ['lru-cache'],
        signals: ['states-complexity'],
        notes: '',
      },
      {
        id: 'tradeoffs',
        title: 'Trade-offs & wrap-up',
        kind: 'wrapup',
        minutes: 15,
        prompt: 'What would you cut for a first version? What would you monitor on day one?',
        problemIds: [],
        signals: [],
        notes: '',
      },
    ],
    rubricWeights: { technicalScore: 0.3, problemSolvingScore: 0.35, communicationScore: 0.25, codeQualityScore: 0.0, collaborationScore: 0.1 },
    followUps: ['Where is the single point of failure?', 'How does this behave during a region failover?'],
  },
  {
    id: 'fullstack-pairing',
    name: 'Full-stack pairing',
    description: 'A long pairing session: build a small feature end to end with the interviewer as the product owner.',
    level: 'mid',
    durationMinutes: 90,
    defaultLanguage: 'typescript',
    tags: ['Full-stack', 'Pairing', 'Product'],
    sections: [
      {
        id: 'kickoff',
        title: 'Kickoff',
        kind: 'warmup',
        minutes: 8,
        prompt: 'Read the brief together. Let them drive the tooling choices.',
        problemIds: [],
        signals: ['clarifies-ambiguity'],
        notes: '',
      },
      {
        id: 'build',
        title: 'Build the feature',
        kind: 'coding',
        minutes: 55,
        prompt: 'Pair. Keep the candidate driving; ask before correcting.',
        problemIds: ['rate-limiter', 'lru-cache'],
        signals: ['uses-hint-well', 'tests-edge-cases'],
        notes: '',
      },
      {
        id: 'review',
        title: 'Self-review',
        kind: 'review',
        minutes: 15,
        prompt: 'Ask them to review their own diff as if it were a pull request.',
        problemIds: [],
        signals: ['writes-tests-first'],
        notes: '',
      },
      {
        id: 'wrap',
        title: 'Wrap-up',
        kind: 'wrapup',
        minutes: 12,
        prompt: 'What would they ship next? Questions.',
        problemIds: [],
        signals: [],
        notes: '',
      },
    ],
    rubricWeights: { technicalScore: 0.25, problemSolvingScore: 0.2, communicationScore: 0.2, codeQualityScore: 0.2, collaborationScore: 0.15 },
    followUps: ['What would you extract into a shared package?', 'Where are the tests weakest?'],
  },
  {
    id: 'bug-squash',
    name: 'Bug squash',
    description: 'Start from broken code. Measures debugging method: reproducing, isolating, fixing, and verifying.',
    level: 'mid',
    durationMinutes: 45,
    defaultLanguage: 'python',
    tags: ['Debugging', 'Testing', 'Code reading'],
    sections: [
      {
        id: 'reproduce',
        title: 'Reproduce',
        kind: 'debugging',
        minutes: 10,
        prompt: 'Hand over a failing test. Do not explain the bug.',
        problemIds: ['flatten-nested-array'],
        signals: ['recovers-from-bug'],
        notes: '',
      },
      {
        id: 'isolate',
        title: 'Isolate & fix',
        kind: 'debugging',
        minutes: 20,
        prompt: 'Ask them to state a hypothesis before each change.',
        problemIds: ['merge-intervals'],
        signals: ['names-invariants', 'tests-edge-cases'],
        notes: '',
      },
      {
        id: 'harden',
        title: 'Harden',
        kind: 'review',
        minutes: 10,
        prompt: 'Which test would have caught this? Add it.',
        problemIds: [],
        signals: ['writes-tests-first'],
        notes: '',
      },
      {
        id: 'wrap',
        title: 'Wrap-up',
        kind: 'wrapup',
        minutes: 5,
        prompt: 'Questions.',
        problemIds: [],
        signals: [],
        notes: '',
      },
    ],
    rubricWeights: { technicalScore: 0.25, problemSolvingScore: 0.4, communicationScore: 0.15, codeQualityScore: 0.15, collaborationScore: 0.05 },
    followUps: ['How would you have found this in production?', 'What other code paths share the bug?'],
  },
  {
    id: 'code-review',
    name: 'Code review & refactor',
    description: 'Review a pull request with planted defects, then refactor the worst part live.',
    level: 'senior',
    durationMinutes: 45,
    defaultLanguage: 'typescript',
    tags: ['Code review', 'Refactoring', 'Quality'],
    sections: [
      {
        id: 'read',
        title: 'Read the diff',
        kind: 'review',
        minutes: 12,
        prompt: 'Give a 150-line diff with three planted defects. Ask for comments, not fixes.',
        problemIds: [],
        signals: ['no-verification'],
        notes: '',
      },
      {
        id: 'discuss',
        title: 'Discuss findings',
        kind: 'discussion',
        minutes: 13,
        prompt: 'Rank the findings by severity. Push on which one blocks the merge.',
        problemIds: [],
        signals: ['clarifies-ambiguity'],
        notes: '',
      },
      {
        id: 'refactor',
        title: 'Refactor live',
        kind: 'coding',
        minutes: 15,
        prompt: 'Pick the function with the worst structure and refactor it without changing behaviour.',
        problemIds: ['group-anagrams'],
        signals: ['tests-edge-cases'],
        notes: '',
      },
      {
        id: 'wrap',
        title: 'Wrap-up',
        kind: 'wrapup',
        minutes: 5,
        prompt: 'Questions.',
        problemIds: [],
        signals: [],
        notes: '',
      },
    ],
    rubricWeights: { technicalScore: 0.3, problemSolvingScore: 0.15, communicationScore: 0.25, codeQualityScore: 0.25, collaborationScore: 0.05 },
    followUps: ['How do you keep review latency low on a busy team?', 'What belongs in a style guide versus a linter?'],
  },
  {
    id: 'data-sql',
    name: 'Data & SQL',
    description: 'Query writing, window functions, and a short Python data-manipulation task.',
    level: 'mid',
    durationMinutes: 60,
    defaultLanguage: 'sql',
    tags: ['SQL', 'Data', 'Analytics'],
    sections: [
      {
        id: 'schema',
        title: 'Schema tour',
        kind: 'warmup',
        minutes: 6,
        prompt: 'Walk the schema. Ask them to describe one join they would expect.',
        problemIds: [],
        signals: ['clarifies-ambiguity'],
        notes: '',
      },
      {
        id: 'queries',
        title: 'Query writing',
        kind: 'coding',
        minutes: 25,
        prompt: 'Two reporting queries, one of which needs a window function.',
        problemIds: ['top-earners-per-department', 'monthly-active-users'],
        signals: ['tests-edge-cases'],
        notes: '',
      },
      {
        id: 'python-data',
        title: 'Data manipulation',
        kind: 'coding',
        minutes: 20,
        prompt: 'Aggregate or clean a dataset in Python. Watch for vectorised thinking.',
        problemIds: ['group-anagrams'],
        signals: ['states-complexity'],
        notes: '',
      },
      {
        id: 'wrap',
        title: 'Wrap-up',
        kind: 'wrapup',
        minutes: 9,
        prompt: 'How would they validate the numbers? Questions.',
        problemIds: [],
        signals: [],
        notes: '',
      },
    ],
    rubricWeights: { technicalScore: 0.4, problemSolvingScore: 0.25, communicationScore: 0.15, codeQualityScore: 0.15, collaborationScore: 0.05 },
    followUps: ['How would you index this for the reporting workload?', 'What breaks when the table hits a billion rows?'],
  },
  {
    id: 'junior-screen',
    name: 'Junior screen',
    description: 'A friendly 30-minute screen: one easy problem with generous hints, plus a short conversation.',
    level: 'junior',
    durationMinutes: 30,
    defaultLanguage: 'python',
    tags: ['Screen', 'Fundamentals', 'Friendly'],
    sections: [
      {
        id: 'intro',
        title: 'Intro',
        kind: 'warmup',
        minutes: 4,
        prompt: 'Explain the format and reassure them that hints are normal.',
        problemIds: [],
        signals: [],
        notes: '',
      },
      {
        id: 'problem',
        title: 'Easy problem',
        kind: 'coding',
        minutes: 20,
        prompt: 'One easy problem. Give the first hint after five minutes.',
        problemIds: ['valid-parentheses', 'two-sum', 'binary-search'],
        signals: ['uses-hint-well', 'tests-edge-cases'],
        notes: '',
      },
      {
        id: 'wrap',
        title: 'Wrap-up',
        kind: 'wrapup',
        minutes: 6,
        prompt: 'Ask what they are learning right now. Questions.',
        problemIds: [],
        signals: [],
        notes: '',
      },
    ],
    rubricWeights: { technicalScore: 0.3, problemSolvingScore: 0.3, communicationScore: 0.2, codeQualityScore: 0.1, collaborationScore: 0.1 },
    followUps: ['What would you do next with this code?', 'Which part felt hardest?'],
  },
  {
    id: 'staff-architecture',
    name: 'Staff-level architecture',
    description: 'A cross-cutting design problem with organisational consequences, plus a short coding check.',
    level: 'staff',
    durationMinutes: 75,
    defaultLanguage: 'markdown',
    tags: ['Architecture', 'Leadership', 'Strategy'],
    sections: [
      {
        id: 'framing',
        title: 'Framing',
        kind: 'warmup',
        minutes: 10,
        prompt: 'Establish the business constraint, not just the technical one. Push on who the stakeholders are.',
        problemIds: [],
        signals: ['clarifies-ambiguity'],
        notes: '',
      },
      {
        id: 'architecture',
        title: 'Architecture',
        kind: 'design',
        minutes: 30,
        prompt: 'Multi-team system: boundaries, contracts, migration path.',
        problemIds: [],
        signals: ['names-invariants'],
        notes: '',
      },
      {
        id: 'coding-check',
        title: 'Coding check',
        kind: 'coding',
        minutes: 20,
        prompt: 'A hard algorithmic or concurrency problem. Expect a working core, not perfection.',
        problemIds: ['lru-cache', 'rate-limiter'],
        signals: ['states-complexity'],
        notes: '',
      },
      {
        id: 'rollout',
        title: 'Rollout & risk',
        kind: 'discussion',
        minutes: 10,
        prompt: 'How do you get the org to adopt it? What is the rollback plan?',
        problemIds: [],
        signals: [],
        notes: '',
      },
      {
        id: 'wrap',
        title: 'Wrap-up',
        kind: 'wrapup',
        minutes: 5,
        prompt: 'Questions.',
        problemIds: [],
        signals: [],
        notes: '',
      },
    ],
    rubricWeights: { technicalScore: 0.3, problemSolvingScore: 0.3, communicationScore: 0.25, codeQualityScore: 0.05, collaborationScore: 0.1 },
    followUps: ['Which team owns this on call?', 'What is the first thing you would delete?'],
  },
  {
    id: 'security-review',
    name: 'Security & threat modelling',
    description: 'Find vulnerabilities in a small feature, propose fixes, and reason about severity.',
    level: 'senior',
    durationMinutes: 60,
    defaultLanguage: 'python',
    tags: ['Security', 'Threat modelling', 'Review'],
    sections: [
      {
        id: 'context',
        title: 'Context',
        kind: 'warmup',
        minutes: 6,
        prompt: 'Describe the trust boundaries of the feature under review.',
        problemIds: [],
        signals: ['clarifies-ambiguity'],
        notes: '',
      },
      {
        id: 'threat-model',
        title: 'Threat model',
        kind: 'design',
        minutes: 20,
        prompt: 'Enumerate threats per boundary. Ask for the attacker model.',
        problemIds: [],
        signals: ['names-invariants'],
        notes: '',
      },
      {
        id: 'exploit',
        title: 'Exploit & fix',
        kind: 'coding',
        minutes: 24,
        prompt: 'Write the exploit for the worst finding, then the fix.',
        problemIds: ['rate-limiter'],
        signals: ['tests-edge-cases'],
        notes: '',
      },
      {
        id: 'wrap',
        title: 'Wrap-up',
        kind: 'wrapup',
        minutes: 10,
        prompt: 'How would you prevent this class of bug? Questions.',
        problemIds: [],
        signals: [],
        notes: '',
      },
    ],
    rubricWeights: { technicalScore: 0.4, problemSolvingScore: 0.25, communicationScore: 0.15, codeQualityScore: 0.15, collaborationScore: 0.05 },
    followUps: ['What is the CVSS-relevant impact?', 'Which control would have caught this in CI?'],
  },
];

function buildTemplate(raw) {
  const parsed = templateSchema.parse(raw);
  const total = parsed.sections.reduce((sum, section) => sum + section.minutes, 0);
  const sectionIds = new Set();
  for (const section of parsed.sections) {
    if (sectionIds.has(section.id)) throw new Error(`Duplicate section id \"${section.id}\" in template \"${parsed.id}\"`);
    sectionIds.add(section.id);
    const unknownProblems = section.problemIds.filter((problemId) => !PROBLEM_BY_ID[problemId]);
    if (unknownProblems.length) throw new Error(`Unknown problem id(s) in template \"${parsed.id}\": ${unknownProblems.join(', ')}`);
    const unknownSignals = section.signals.filter((signalId) => !SIGNAL_BY_ID[signalId]);
    if (unknownSignals.length) throw new Error(`Unknown rubric signal(s) in template \"${parsed.id}\": ${unknownSignals.join(', ')}`);
  }
  return {
    ...parsed,
    rubricWeights: normalizeWeights(parsed.rubricWeights),
    sectionMinutes: total,
    // A template whose sections overrun its budget is a planning bug, not a
    // runtime error: surface it so the UI can warn instead of silently drifting.
    overBudget: total > parsed.durationMinutes,
  };
}

export const TEMPLATES = RAW_TEMPLATES.map(buildTemplate);

if (new Set(TEMPLATES.map((template) => template.id)).size !== TEMPLATES.length) {
  throw new Error('Interview template ids must be unique');
}

export const TEMPLATE_BY_ID = Object.fromEntries(TEMPLATES.map((t) => [t.id, t]));
export const TEMPLATE_TAGS = [...new Set(TEMPLATES.flatMap((t) => t.tags))].sort();

/**
 * Absolute timeline for a template: every section gets `startsAtMinute` and
 * `endsAtMinute`, plus a proportional share of the declared duration when the
 * sections do not add up to it.
 */
export function templateSchedule(template, { durationMinutes } = {}) {
  const sectionCount = Math.max(1, template.sections.length);
  const requested = Number(durationMinutes);
  const fallback = Number(template.durationMinutes) || sectionCount;
  const budget = Math.min(240, Math.max(sectionCount, Math.round(Number.isFinite(requested) && requested > 0 ? requested : fallback)));
  const planned = template.sections.reduce((sum, section) => sum + section.minutes, 0) || 1;
  const distributable = budget - template.sections.length;
  const exact = template.sections.map((section) => (section.minutes / planned) * distributable);
  const minutes = exact.map((value) => 1 + Math.floor(value));
  let remainder = budget - minutes.reduce((sum, value) => sum + value, 0);
  const order = exact
    .map((value, index) => ({ index, fraction: value - Math.floor(value) }))
    .sort((a, b) => b.fraction - a.fraction || a.index - b.index);
  for (let index = 0; remainder > 0; index += 1, remainder -= 1) {
    minutes[order[index % order.length].index] += 1;
  }

  let cursor = 0;
  const sections = template.sections.map((section, index) => {
    const entry = {
      ...section,
      startsAtMinute: cursor,
      endsAtMinute: cursor + minutes[index],
      minutes: minutes[index],
      share: Math.round((section.minutes / planned) * 100),
    };
    cursor += minutes[index];
    return entry;
  });
  const scale = budget / planned;
  return {
    templateId: template.id,
    durationMinutes: budget,
    plannedMinutes: planned,
    scaled: Math.abs(scale - 1) > 0.02,
    sections,
  };
}

/**
 * Turn a template into a concrete session plan: a title, the language, the
 * problems to pre-load, the schedule and the rubric weights.
 */
export function instantiate(template, overrides = {}) {
  const schedule = templateSchedule(template, overrides);
  const problemIds = [
    ...(overrides.problemIds || []),
    ...template.sections.flatMap((section) => section.problemIds),
  ];
  return {
    templateId: template.id,
    title: overrides.title || template.name,
    language: overrides.language || template.defaultLanguage,
    level: template.level,
    durationMinutes: schedule.durationMinutes,
    schedule,
    problemIds: [...new Set(problemIds)],
    rubricWeights: normalizeWeights({ ...template.rubricWeights, ...(overrides.rubricWeights || {}) }),
    candidateName: overrides.candidateName || null,
    interviewerName: overrides.interviewerName || null,
    createdAt: overrides.now || Date.now(),
  };
}

/**
 * Rank templates for a role/level/time budget. Returns the templates sorted by
 * fit, each with the reasons it matched so the UI can explain the suggestion.
 */
export function suggestTemplates({ level, tags = [], minutes, limit = 4 } = {}) {
  const wanted = new Set(tags.map((tag) => String(tag).toLowerCase()));
  return TEMPLATES.map((template) => {
    let score = 0;
    const reasons = [];
    if (level && LEVEL_BY_ID[level] && template.level === level) {
      score += 4;
      reasons.push(`Designed for ${LEVEL_BY_ID[level].label} candidates`);
    }
    if (wanted.size) {
      const overlap = template.tags.filter((tag) => wanted.has(tag.toLowerCase()));
      if (overlap.length) {
        score += overlap.length * 2;
        reasons.push(`Matches ${overlap.join(', ')}`);
      }
    }
    if (minutes) {
      const delta = Math.abs(template.durationMinutes - minutes);
      if (delta <= 10) {
        score += 3;
        reasons.push(`Fits a ${minutes}-minute slot`);
      } else if (template.durationMinutes <= minutes) {
        score += 1;
        reasons.push(`Leaves ${minutes - template.durationMinutes} minutes of slack`);
      } else {
        score -= Math.min(3, Math.round(delta / 15));
      }
    }
    return { template, score, reasons };
  })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, Math.max(0, Math.min(TEMPLATES.length, Math.floor(Number(limit) || 4))));
}

/** Validate an externally supplied template (template builder, API import). */
export function validateTemplate(input) {
  const parsed = templateSchema.safeParse(input);
  if (!parsed.ok) return { ok: false, issues: parsed.issues };
  const total = parsed.value.sections.reduce((sum, section) => sum + section.minutes, 0);
  try {
    return {
      ok: true,
      template: buildTemplate(parsed.value),
      warnings:
        total > parsed.value.durationMinutes
          ? [`Sections add up to ${total} minutes but the template declares ${parsed.value.durationMinutes}.`]
          : [],
    };
  } catch (error) {
    return { ok: false, issues: [{ path: '', message: error?.message || 'Invalid template', code: 'custom' }] };
  }
}

/** Section kind → accent, so the timeline and the room header agree. */
export const SECTION_ACCENTS = {
  warmup: 'muted',
  coding: 'spark',
  design: 'violet',
  debugging: 'amber',
  review: 'neon',
  discussion: 'neon',
  wrapup: 'muted',
};

export default TEMPLATES;
