import path from 'path';

import { expect } from 'chai';
import { factory } from '@stryker-mutator/test-helpers';

import { MutantInputs } from '../../../src/mutants/index.js';

describe(MutantInputs.name, () => {
  const guard = {
    fileName: path.resolve('src/guard.js'),
    declaration: 'function guard#0',
    hash: 'hash-1',
  };

  it('should be recording when the dry run declared functions', () => {
    expect(
      MutantInputs.from(factory.completeDryRunResult({ declaredFunctions: [] }))
        .hasDeclaredFunctions,
    ).true;
    expect(
      MutantInputs.from(factory.completeDryRunResult()).hasDeclaredFunctions,
    ).false;
  });

  it('should find unchanged functions', () => {
    const sut = new MutantInputs([
      guard,
      { ...guard, declaration: 'function other#0' },
    ]);
    expect(sut.unchanged([guard])).true;
  });

  it('should find a function with another hash changed', () => {
    const sut = new MutantInputs([{ ...guard, hash: 'hash-2' }]);
    expect(sut.unchanged([guard])).false;
  });

  it('should find a function of a file that the dry run did not load changed', () => {
    const sut = new MutantInputs([guard]);
    expect(
      sut.unchanged([
        guard,
        { ...guard, fileName: path.resolve('src/only-mutant.js') },
      ]),
    ).false;
  });

  it('should accept any hash that a module evaluated more than once had', () => {
    const sut = new MutantInputs([guard, { ...guard, hash: 'hash-2' }]);
    expect(sut.unchanged([guard])).true;
    expect(sut.unchanged([{ ...guard, hash: 'hash-2' }])).true;
  });

  it('should keep the executed functions of a mutant', () => {
    const sut = new MutantInputs(undefined);
    sut.set('1', [guard]);
    expect(sut.get('1')).deep.eq([guard]);
    expect(sut.get('2')).undefined;
  });
});
