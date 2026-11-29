// ─────────────────────────────────────────────────────────────────────────────
// @sparkpad/ai — the agent layer, shared by both server runtimes.
//
// apps/api imports { aiRouter } and mounts it on Express.
// apps/web imports the individual modules from its route handlers, so the AI
// works on Vercel, where the Express engine is not deployed at all.
//
// Deliberately NOT re-exported from here: ./http.js, which imports Express.
// The barrel has to stay loadable in a Next server bundle.
// ─────────────────────────────────────────────────────────────────────────────

export { config, bool, int, list } from './src/config.js';
export { analyzeCode } from './src/analyze.js';
export {
  AGENTS,
  AGENT_LIST,
  buildUserMessage,
  runAgent,
  runAgentStream,
} from './src/agents.js';
export {
  PROMPTS,
  PROMPT_VERSION,
  codeContext,
  problemContext,
  runContext,
} from './src/prompts.js';
export {
  AiError,
  aiStatus,
  chat,
  isConfigured,
  speak,
  stream,
} from './src/provider.js';
export {
  authorizeToken,
  requireToken,
  signToken,
  tokenFromHeaders,
  verifyToken,
} from './src/tokens.js';
export {
  aiPersistenceEnabled,
  recordConversation,
  recordFeedback,
  recordSpeech,
} from './src/persistence.js';
export {
  SSE_HEADERS,
  SSE_HEARTBEAT,
  pumpAgentStream,
  sseFrame,
} from './src/sse.js';
export {
  ALPHABET,
  ROOM_CODE_PATTERN,
  capabilities,
  clientIceServers,
  generateCode,
  iceCapabilities,
  isValidCode,
  mintRoomToken,
  normalizeCode,
  roomSummary,
} from './src/rooms.js';
// Budget helpers are exported here, NOT from http.js: http.js imports Express,
// and re-exporting through it would drag Express into the web bundle.
export { aiUsage, setBudgetStore } from './src/budget.js';
