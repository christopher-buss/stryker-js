import path from 'path';

import {
  BaseTestResult,
  ExecutedFunction,
  ExecutedFunctions,
  TestResult,
  TestStatus,
} from '@stryker-mutator/api/test-runner';
import { type RunMode, type RunnerTestSuite, type TaskState } from 'vitest';
import { RunnerTestCase, TestCase, TestModule } from 'vitest/node';
import {
  INSTRUMENTER_CONSTANTS,
  MutantCoverage,
} from '@stryker-mutator/api/core';
import { collectTestName, toRawTestId } from './test-helpers.js';

function convertTaskStateToTestStatus(
  taskState: TaskState | undefined,
  testMode: RunMode,
): TestStatus {
  if (testMode === 'skip') {
    return TestStatus.Skipped;
  }
  switch (taskState) {
    case 'pass':
      return TestStatus.Success;
    case 'fail':
      return TestStatus.Failed;
    case 'skip':
    case 'todo':
      return TestStatus.Skipped;
    default: // taskState is undefined | "run" | "only". This should not happen
  }
  return TestStatus.Failed;
}

export function convertTestToTestResult(
  test: RunnerTestCase,
  separator?: string,
): TestResult {
  const status = convertTaskStateToTestStatus(test.result?.state, test.mode);
  const baseTestResult: BaseTestResult = {
    id: normalizeTestId(toRawTestId(test, separator)),
    name: collectTestName(test, separator),
    timeSpentMs: test.result?.duration ?? 0,
    fileName: test.file?.filepath && path.resolve(test.file.filepath),
    startPosition: test.location && {
      // Stryker works 0-based internally, vitest reports 1-based: https://vitest.dev/config/#includetasklocation
      line: test.location.line - 1,
      column: test.location.column - 1,
    },
  };
  if (status === TestStatus.Failed) {
    return {
      ...baseTestResult,
      status,
      failureMessage:
        test.result?.errors?.[0]?.message ?? 'StrykerJS: Unknown test failure',
    };
  } else if (status === TestStatus.Skipped) {
    const suiteError = findSuiteError(test.suite);
    if (suiteError) {
      return {
        ...baseTestResult,
        status: TestStatus.Failed,
        failureMessage: suiteError,
      };
    }
  }

  return {
    ...baseTestResult,
    status,
  };
}

function findSuiteError(
  suite: RunnerTestSuite | undefined,
): string | undefined {
  if (!suite) {
    return undefined;
  }

  if (suite.result?.state === 'fail') {
    return (
      suite.result?.errors?.[0]?.message ?? 'StrykerJS: Suite execution failed'
    );
  }

  return findSuiteError(suite.suite);
}

/**
 * The `experimental.recordExecutedFunctions` option of Vitest, if this Vitest version has it.
 */
export interface RecordExecutedFunctionsConfig {
  experimental?: {
    recordExecutedFunctions?: boolean;
    [option: string]: unknown;
  };
}

interface VitestExecutedFunction {
  file: string;
  declaration: string;
  hash: string;
}

interface ExecutedFunctionsTestCase {
  executedFunctions?(): readonly VitestExecutedFunction[];
}

interface ExecutedFunctionsTestModule {
  executedFunctions?(): readonly VitestExecutedFunction[];
  declaredFunctions?(): readonly VitestExecutedFunction[];
}

export function collectExecutedFunctions(
  testCase: TestCase,
  excludedFileName: string,
): ExecutedFunctions | undefined {
  const { executedFunctions } = testCase as ExecutedFunctionsTestCase;
  if (!executedFunctions) {
    return undefined;
  }
  return {
    functions: toExecutedFunctions(
      [executedFunctions.call(testCase)],
      excludedFileName,
    ),
    complete: true,
  };
}

/**
 * The functions that executed in the given test modules, or `undefined` if one of them can't report them.
 */
export function collectModuleExecutedFunctions(
  testModules: readonly TestModule[],
  excludedFileName: string,
): ExecutedFunctions | undefined {
  const lists = testModules.map((testModule) =>
    (testModule as ExecutedFunctionsTestModule).executedFunctions?.call(
      testModule,
    ),
  );
  if (!lists.every(isRecorded)) {
    return undefined;
  }
  return {
    functions: toExecutedFunctions(lists, excludedFileName),
    complete: true,
  };
}

/**
 * Every function of the files that the given test modules loaded, or `undefined` if this vitest version can't report them.
 */
export function collectDeclaredFunctions(
  testModules: readonly TestModule[],
  excludedFileName: string,
): ExecutedFunction[] | undefined {
  const lists = testModules
    .map((testModule) =>
      (testModule as ExecutedFunctionsTestModule).declaredFunctions?.call(
        testModule,
      ),
    )
    .filter(isRecorded);
  return lists.length
    ? toExecutedFunctions(lists, excludedFileName)
    : undefined;
}

function isRecorded(
  list: readonly VitestExecutedFunction[] | undefined,
): list is readonly VitestExecutedFunction[] {
  return !!list?.length;
}

const INSTRUMENTATION_HELPERS = [
  INSTRUMENTER_CONSTANTS.NAMESPACE_HELPER,
  INSTRUMENTER_CONSTANTS.COVER_MUTANT_HELPER,
  INSTRUMENTER_CONSTANTS.IS_MUTANT_ACTIVE_HELPER,
].map((name) => `function ${name}#0`);

function isInstrumentationHelper(declaration: string): boolean {
  const [outermost] = declaration.split(' > ');
  return INSTRUMENTATION_HELPERS.includes(outermost);
}

function toExecutedFunctions(
  lists: readonly (readonly VitestExecutedFunction[])[],
  excludedFileName: string,
): ExecutedFunction[] {
  const functions = new Map<string, ExecutedFunction>();
  for (const { file, declaration, hash } of lists.flat()) {
    const fileName = path.resolve(file);
    if (fileName === excludedFileName || isInstrumentationHelper(declaration)) {
      continue;
    }
    functions.set(JSON.stringify([fileName, declaration, hash]), {
      fileName,
      declaration,
      hash,
    });
  }
  return [...functions.values()];
}

export function fromTestId(id: string): { file: string; test: string } {
  const [file, ...name] = id.split('#');
  return { file, test: name.join('#') };
}

export function normalizeTestId(id: string): string {
  const { file, test } = fromTestId(id);
  return `${path.relative(process.cwd(), file).replace(/\\/g, '/')}#${test}`;
}

export function normalizeCoverage(rawCoverage: MutantCoverage): MutantCoverage {
  return {
    perTest: Object.fromEntries(
      Object.entries(rawCoverage.perTest).map(
        ([rawTestId, coverageData]) =>
          [normalizeTestId(rawTestId), coverageData] as const,
      ),
    ),
    static: rawCoverage.static,
  };
}

export function collectTestsFromSuite(
  suite: RunnerTestSuite,
): RunnerTestCase[] {
  return suite.tasks.flatMap((task) => {
    if (task.type === 'suite') {
      return collectTestsFromSuite(task);
    } else if (task.type === 'test') {
      return task;
    } else {
      return [];
    }
  });
}

export function isErrorCodeError(
  error: unknown,
): error is Error & { code: string } {
  return (
    error instanceof Error && 'code' in error && typeof error.code === 'string'
  );
}

/** @see https://github.com/vitest-dev/vitest/blob/main/packages/vitest/src/node/errors.ts */
export const VITEST_ERROR_CODES = Object.freeze({
  FILES_NOT_FOUND: 'VITEST_FILES_NOT_FOUND',
});
