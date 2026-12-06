export { VERSION, REGISTRY_VERSION, THRESHOLDS } from './version.js';
export { REGISTRY, QUESTIONS } from './registry.js';
export { buildSignature } from './signature.js';
export { createDetector } from './detector.js';
export { parseUserAgent, readEnv, readWindow } from './env.js';
export { windowDelta, ResizeTracker, DELTA_ABS, DELTA_GROWTH, JUMP_MIN } from './probes/movement.js';
export { matchShortcut, classifyShortcut } from './probes/shortcut.js';
export { classifyConsoleGetter, classifyConsoleTiming, classifyDebuggerTiming, TABLE_MS, DEBUGGER_MS } from './probes/console.js';
export {
  classifyWebdriver, classifyBindings, classifyPrepareStack, classifyStringError, findBindings, BINDING_NAMES,
} from './probes/cdp.js';
export { retiredProbes } from './probes/retired.js';
export { gradeRun, buildReport, formatReport, expectDriverSession, expectCleanSession } from './report.js';
