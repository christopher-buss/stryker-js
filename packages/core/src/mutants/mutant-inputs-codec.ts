import path from 'path';

import { schema } from '@stryker-mutator/api/core';
import { ExecutedFunction } from '@stryker-mutator/api/test-runner';
import { notEmpty } from '@stryker-mutator/util';

import { toRelativeNormalizedFileName } from './incremental-differ.js';

/**
 * The format of the entries of the report's `inputs`: one JSON array `[relative file name, declaration, hash]` per executed function.
 * Change it when the content of an entry changes, so that older reports aren't misread.
 */
export const MUTANT_INPUTS_FORMAT = 'stryker-executed-functions-1';

/**
 * Writes the executed functions of mutants as indices into one table of entries, so that a function that many mutants executed is stored once.
 */
export class MutantInputsWriter {
  readonly #indexByEntry = new Map<string, number>();
  readonly #entries: string[] = [];

  public write(functions: readonly ExecutedFunction[]): number[] {
    return functions
      .map((fn) => this.#indexOf(toExecutedFunctionEntry(fn)))
      .sort((a, b) => a - b);
  }

  public table(): schema.InputTable | undefined {
    return this.#entries.length
      ? { format: MUTANT_INPUTS_FORMAT, entries: this.#entries }
      : undefined;
  }

  #indexOf(entry: string): number {
    let index = this.#indexByEntry.get(entry);
    if (index === undefined) {
      index = this.#entries.push(entry) - 1;
      this.#indexByEntry.set(entry, index);
    }
    return index;
  }
}

/**
 * Reads the executed functions of the mutants of a report.
 * The reader returns `undefined` for a mutant without inputs, for a report with entries in another format, and for an index or entry it can't read.
 */
export function readMutantInputs(
  report: Pick<schema.MutationTestResult, 'inputs'>,
): (inputs: readonly number[] | undefined) => ExecutedFunction[] | undefined {
  const entries =
    report.inputs?.format === MUTANT_INPUTS_FORMAT &&
    Array.isArray(report.inputs.entries)
      ? report.inputs.entries.map(toExecutedFunction)
      : [];
  return (inputs) => {
    if (!Array.isArray(inputs)) {
      return undefined;
    }
    const functions = inputs.map((index) =>
      Number.isInteger(index) ? entries[index] : undefined,
    );
    return functions.every(notEmpty) ? functions : undefined;
  };
}

function toExecutedFunction(entry: unknown): ExecutedFunction | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(String(entry));
  } catch {
    return undefined;
  }
  if (
    !Array.isArray(parsed) ||
    parsed.length !== 3 ||
    !parsed.every((part) => typeof part === 'string')
  ) {
    return undefined;
  }
  const [relativeFileName, declaration, hash] = parsed;
  return { fileName: path.resolve(relativeFileName), declaration, hash };
}

/**
 * One executed function as an entry of the report's `inputs`, and as a line of a test's fingerprint.
 */
export function toExecutedFunctionEntry({
  fileName,
  declaration,
  hash,
}: ExecutedFunction): string {
  return JSON.stringify([
    toRelativeNormalizedFileName(fileName),
    declaration,
    hash,
  ]);
}
