export { compareAnswers } from "./service/compare-answers";
export type { AnswerComparison } from "./service/compare-answers";
export { evaluateClaim, evaluateNumber, STATEMENT_RELATIONS } from "./service/claims";
export type { Claim, ClaimResult, StatementRelation } from "./service/claims";
export {
  machineReadings,
  numbersEquivalent,
  parseMachineNumber,
  parseNumber,
  sameNumber,
} from "./service/number";
export {
  differOnlyByPi,
  evaluateUnderPi,
  solverUnderPi,
  piStatement,
} from "./service/stated-pi";
export type { PiContext, StatedPi } from "./service/stated-pi";
export { fitsWritten } from "./service/number";
export type { WrittenNumber } from "./service/number";
export { verifyClaims } from "./service/verify";
export type { VerificationStatus } from "./service/verify";
export {
  CROSS_CHECK_DISAGREES,
  crossCheckVerdict,
  decideStatus,
  VERIFIER_VERSION,
} from "./service/decide-status";
export type {
  CrossCheckVerdict,
  QuestionStatus,
  StatedResult,
} from "./service/decide-status";
