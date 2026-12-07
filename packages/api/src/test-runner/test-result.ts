import { Position } from '../core/index.js';

import { TestStatus } from './test-status.js';

/**
 * Indicates the result of a single test
 */
export interface BaseTestResult {
  /**
   * The id of this test. Can be the name if the test runner doesn't have an 'id'
   */
  id: string;
  /**
   * The full human readable name of the test
   */
  name: string;
  /**
   * The time it took to run the test
   */
  timeSpentMs: number;

  /**
   * The file where this test was defined in (if known)
   */
  fileName?: string;

  /**
   * The position of the test (if known)
   */
  startPosition?: Position;

  /**
   * The functions that executed while this test ran (if known).
   * Includes the functions of its hooks, its setup files and the loading of its test file.
   * In incremental mode, a test whose executed functions changed is treated as a changed test.
   */
  executedFunctions?: ExecutedFunctions;
}

export interface ExecutedFunctions {
  /**
   * The executed functions, each one listed once.
   */
  functions: ExecutedFunction[];
  /**
   * `false` if the test runner might have missed functions that executed.
   * A test without complete executed functions is never treated as unchanged in incremental mode.
   */
  complete: boolean;
}

export interface ExecutedFunction {
  /**
   * The file that declares the function.
   */
  fileName: string;
  /**
   * Identifies the function within its file, for example by the names of its enclosing declarations.
   */
  declaration: string;
  /**
   * A hash of the function's code. Changes when the function's code changes.
   */
  hash: string;
}

export interface FailedTestResult extends BaseTestResult {
  status: TestStatus.Failed;
  failureMessage: string;
}

export interface SkippedTestResult extends BaseTestResult {
  status: TestStatus.Skipped;
}

export interface SuccessTestResult extends BaseTestResult {
  status: TestStatus.Success;
}

export type TestResult =
  FailedTestResult | SkippedTestResult | SuccessTestResult;
