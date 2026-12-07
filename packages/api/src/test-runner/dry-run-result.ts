import { MutantCoverage } from '../core/index.js';

import { DryRunStatus } from './dry-run-status.js';
import { ExecutedFunction, TestResult } from './test-result.js';

export type DryRunResult =
  CompleteDryRunResult | ErrorDryRunResult | TimeoutDryRunResult;

export interface CompleteDryRunResult {
  /**
   * The individual test results.
   */
  tests: TestResult[];

  mutantCoverage?: MutantCoverage;

  /**
   * Every function of the files that were loaded during the dry run, whether it executed or not (if known).
   * In incremental mode, the executed functions of a mutant from an earlier run are compared with these.
   */
  declaredFunctions?: ExecutedFunction[];

  /**
   * The status of the run
   */
  status: DryRunStatus.Complete;
}
export interface TimeoutDryRunResult {
  /**
   * The status of the run
   */
  status: DryRunStatus.Timeout;
  /**
   * An optional reason for the timeout
   */
  reason?: string;
}

export interface ErrorDryRunResult {
  /**
   * The status of the run
   */
  status: DryRunStatus.Error;

  /**
   * If `state` is `error`, this collection should contain the error messages
   */
  errorMessage: string;
}
