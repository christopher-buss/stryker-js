import {
  CompleteDryRunResult,
  ExecutedFunction,
} from '@stryker-mutator/api/test-runner';

import { coreTokens } from '../di/index.js';

import { toRelativeNormalizedFileName } from './incremental-differ.js';

/**
 * The executed functions of each mutant, and the functions that the dry run declared to compare them with.
 */
export class MutantInputs {
  /**
   * Whether the test runner reported the functions it declared, so that the executed functions of mutants can be compared with them.
   */
  public readonly hasDeclaredFunctions: boolean;
  readonly #hashesByFunction: ReadonlyMap<string, ReadonlySet<string>>;
  readonly #executedFunctionsByMutantId = new Map<
    string,
    readonly ExecutedFunction[]
  >();

  constructor(declaredFunctions: readonly ExecutedFunction[] | undefined) {
    this.hasDeclaredFunctions = declaredFunctions !== undefined;
    const hashesByFunction = new Map<string, Set<string>>();
    for (const { fileName, declaration, hash } of declaredFunctions ?? []) {
      const key = toFunctionKey(fileName, declaration);
      const hashes = hashesByFunction.get(key) ?? new Set();
      hashes.add(hash);
      hashesByFunction.set(key, hashes);
    }
    this.#hashesByFunction = hashesByFunction;
  }

  /**
   * Whether every function still has the same hash. A function of a file that the dry run didn't load counts as changed.
   */
  public unchanged(functions: readonly ExecutedFunction[]): boolean {
    return functions.every(({ fileName, declaration, hash }) =>
      this.#hashesByFunction
        .get(toFunctionKey(fileName, declaration))
        ?.has(hash),
    );
  }

  public set(mutantId: string, functions: readonly ExecutedFunction[]): void {
    this.#executedFunctionsByMutantId.set(mutantId, functions);
  }

  public get(mutantId: string): readonly ExecutedFunction[] | undefined {
    return this.#executedFunctionsByMutantId.get(mutantId);
  }

  public static from = mutantInputsFrom;
}

function mutantInputsFrom({
  declaredFunctions,
}: CompleteDryRunResult): MutantInputs {
  return new MutantInputs(declaredFunctions);
}
mutantInputsFrom.inject = [coreTokens.dryRunResult] as const;

function toFunctionKey(fileName: string, declaration: string) {
  return JSON.stringify([toRelativeNormalizedFileName(fileName), declaration]);
}
