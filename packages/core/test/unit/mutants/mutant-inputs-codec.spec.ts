import path from 'path';

import { expect } from 'chai';
import { schema } from '@stryker-mutator/api/core';

import {
  MUTANT_INPUTS_FORMAT,
  MutantInputsWriter,
  readMutantInputs,
} from '../../../src/mutants/mutant-inputs-codec.js';

describe('mutant inputs codec', () => {
  const add = {
    fileName: path.resolve('src/add.js'),
    declaration: 'function add#0',
    hash: 'hash-add',
  };
  const guard = {
    fileName: path.resolve('src/guard.js'),
    declaration: 'class Used#0 > method guard#0',
    hash: 'hash-guard',
  };

  it('should store a function that many mutants executed once', () => {
    const writer = new MutantInputsWriter();
    expect(writer.write([add, guard])).deep.eq([0, 1]);
    expect(writer.write([guard])).deep.eq([1]);
    expect(writer.table()).deep.eq({
      format: MUTANT_INPUTS_FORMAT,
      entries: [
        JSON.stringify(['src/add.js', 'function add#0', 'hash-add']),
        JSON.stringify([
          'src/guard.js',
          'class Used#0 > method guard#0',
          'hash-guard',
        ]),
      ],
    });
  });

  it('should write the indices of a mutant in ascending order', () => {
    const writer = new MutantInputsWriter();
    writer.write([guard]);
    expect(writer.write([add, guard])).deep.eq([0, 1]);
  });

  it('should write no table when no mutant has executed functions', () => {
    expect(new MutantInputsWriter().table()).undefined;
  });

  it('should read what it wrote', () => {
    const writer = new MutantInputsWriter();
    const inputs = writer.write([guard, add]);
    const read = readMutantInputs({ inputs: writer.table() });
    expect(read(inputs)).deep.eq([guard, add]);
  });

  it('should read no executed functions from an older report without a table', () => {
    expect(readMutantInputs({})([0])).undefined;
  });

  it('should read no executed functions for a mutant without inputs', () => {
    const writer = new MutantInputsWriter();
    writer.write([add]);
    expect(readMutantInputs({ inputs: writer.table() })(undefined)).undefined;
  });

  it('should read no executed functions from a table in another format', () => {
    const writer = new MutantInputsWriter();
    const inputs = writer.write([add]);
    const read = readMutantInputs({
      inputs: { ...writer.table()!, format: 'stryker-executed-functions-0' },
    });
    expect(read(inputs)).undefined;
  });

  (
    [
      ['out of range', [1]],
      ['not a number', ['0']],
    ] as const
  ).forEach(([description, inputs]) => {
    it(`should read no executed functions when an index is ${description}`, () => {
      const writer = new MutantInputsWriter();
      writer.write([add]);
      expect(
        readMutantInputs({ inputs: writer.table() })(
          inputs as unknown as number[],
        ),
      ).undefined;
    });
  });

  it('should read no executed functions when only some indices are readable', () => {
    const writer = new MutantInputsWriter();
    writer.write([add]);
    expect(readMutantInputs({ inputs: writer.table() })([0, 5])).undefined;
  });

  it('should read no executed functions when the entries are not a list', () => {
    expect(
      readMutantInputs({
        inputs: {
          format: MUTANT_INPUTS_FORMAT,
          entries: { 0: JSON.stringify(['src/add.js', 'function add#0', 'h']) },
        } as unknown as schema.InputTable,
      })([0]),
    ).undefined;
  });

  it('should read no executed functions when the inputs are not a list', () => {
    const writer = new MutantInputsWriter();
    writer.write([add]);
    expect(
      readMutantInputs({ inputs: writer.table() })(0 as unknown as number[]),
    ).undefined;
  });

  [
    '{',
    'null',
    '["src/add.js", "function add#0"]',
    '["src/add.js", "function add#0", "hash-add", "extra"]',
    '["src/add.js", "", 1]',
  ].forEach((entry) => {
    it(`should read no executed functions for an entry it can't read: ${entry}`, () => {
      expect(
        readMutantInputs({
          inputs: { format: MUTANT_INPUTS_FORMAT, entries: [entry] },
        })([0]),
      ).undefined;
    });
  });
});
