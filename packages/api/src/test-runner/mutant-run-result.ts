import { ExecutedFunctions } from './test-result.js';

export enum MutantRunStatus {
  Killed = 'killed',
  Survived = 'survived',
  Timeout = 'timeout',
  Error = 'error',
}

export type MutantRunResult =
  | ErrorMutantRunResult
  | KilledMutantRunResult
  | SurvivedMutantRunResult
  | TimeoutMutantRunResult;

export interface TimeoutMutantRunResult {
  status: MutantRunStatus.Timeout;
  /**
   * An optional reason for the timeout
   */
  reason?: string;
  /**
   * The time it took before the timeout occurred in milliseconds.
   */
  duration?: number;
}

export interface KilledMutantRunResult {
  status: MutantRunStatus.Killed;
  /**
   * An array with the ids of the tests that killed this mutant
   */
  killedBy: string[];
  /**
   * The failure message that was reported by first the test
   */
  failureMessage: string;
  /**
   * The number of total tests ran in this test run.
   */
  nrOfTests: number;
  /**
   * The net time it took to run the tests for this mutant in milliseconds (without the overhead of the test runner).
   */
  duration?: number;
  /**
   * The functions that executed while the tests ran against this mutant (if known).
   * In incremental mode, the result is only reused while these functions are unchanged.
   */
  executedFunctions?: ExecutedFunctions;
}

export interface SurvivedMutantRunResult {
  status: MutantRunStatus.Survived;
  /**
   * The number of total tests ran in this test run.
   */
  nrOfTests: number;
  /**
   * The net time it took to run the tests for this mutant in milliseconds (without the overhead of the test runner).
   */
  duration?: number;
  /**
   * The functions that executed while the tests ran against this mutant (if known).
   * In incremental mode, the result is only reused while these functions are unchanged.
   */
  executedFunctions?: ExecutedFunctions;
}

export interface ErrorMutantRunResult {
  status: MutantRunStatus.Error;
  errorMessage: string;
}
