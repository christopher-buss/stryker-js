import { promises as fsPromises } from 'fs';

import { Stryker } from '@stryker-mutator/core';
import { expect } from 'chai';
import { PlanKind } from '@stryker-mutator/api/core';

import { MutationRunPlanReporter } from './mutation-run-plan-reporter.js';

const incrementalFile = new URL(
  '../reports/stryker-incremental.json',
  import.meta.url,
);
const helpersFile = new URL('../test/helpers.js', import.meta.url);
const guardFile = new URL('../lib/guard.js', import.meta.url);

describe('incremental with executed functions', () => {
  /**
   * @type {import('@stryker-mutator/api/core').PartialStrykerOptions}
   */
  const strykerOptions = {
    testRunner: 'vitest',
    incremental: true,
    concurrency: 1,
    coverageAnalysis: 'perTest',
    mutate: ['src/math.js'],
    plugins: [
      import.meta.resolve('@stryker-mutator/vitest-runner'),
      './verify/mutation-run-plan-reporter.js',
    ],
    reporters: ['mutation-run-plan'],
  };

  beforeEach(async () => {
    await fsPromises.rm(incrementalFile, { force: true });
    await changeHelpers('original');
    await new Stryker(strykerOptions).runMutationTest();
  });

  afterEach(async () => {
    await changeHelpers('original');
  });

  it('should retest the mutants covered by a test when a helper it executed changed', async () => {
    await changeHelpers('used-changed');

    await new Stryker(strykerOptions).runMutationTest();

    expect(countReusedMutants()).eq(0);
    expect(statusByMutator()).deep.eq({
      ArithmeticOperator: 'Survived',
      BlockStatement: 'Killed',
    });
  });

  it('should reuse the mutant results when a function that no test executed changed', async () => {
    await changeHelpers('unused-changed');

    await new Stryker(strykerOptions).runMutationTest();

    expect(countReusedMutants()).eq(
      MutationRunPlanReporter.instance.event.mutantPlans.length,
    );
    expect(statusByMutator()).deep.eq({
      ArithmeticOperator: 'Killed',
      BlockStatement: 'Killed',
    });
  });

  describe('with a function that only a mutant executes', () => {
    /**
     * @type {import('@stryker-mutator/api/core').PartialStrykerOptions}
     */
    const options = { ...strykerOptions, mutate: ['src/half.js'] };

    afterEach(async () => {
      await changeGuard('throwing');
    });

    it('should retest the mutant when that function stops throwing', async () => {
      await fsPromises.rm(incrementalFile, { force: true });
      await changeGuard('throwing');
      await new Stryker(options).runMutationTest();
      expect(alwaysNegativeMutant().status).eq('Killed');

      await changeGuard('returning');
      await new Stryker(options).runMutationTest();

      expect(alwaysNegativeMutant().status).eq('Survived');
    });

    it('should retest the mutant when that function starts throwing', async () => {
      await fsPromises.rm(incrementalFile, { force: true });
      await changeGuard('returning');
      await new Stryker(options).runMutationTest();
      expect(alwaysNegativeMutant().status).eq('Survived');

      await changeGuard('throwing');
      await new Stryker(options).runMutationTest();

      expect(alwaysNegativeMutant().status).eq('Killed');
    });

    it('should reuse the mutant result when that function did not change', async () => {
      await fsPromises.rm(incrementalFile, { force: true });
      await new Stryker(options).runMutationTest();

      await new Stryker(options).runMutationTest();

      expect(countReusedMutants()).eq(
        MutationRunPlanReporter.instance.event.mutantPlans.length,
      );
      expect(alwaysNegativeMutant().status).eq('Killed');
    });

    function alwaysNegativeMutant() {
      return MutationRunPlanReporter.instance.report.files[
        'src/half.js'
      ].mutants.find(
        ({ mutatorName, replacement }) =>
          mutatorName === 'ConditionalExpression' && replacement === 'true',
      );
    }

    /**
     * @param {'throwing' | 'returning'} blueprint
     */
    async function changeGuard(blueprint) {
      await fsPromises.copyFile(
        new URL(`../lib/guard.js.${blueprint}`, import.meta.url),
        guardFile,
      );
    }
  });

  function countReusedMutants() {
    return MutationRunPlanReporter.instance.event.mutantPlans.filter(
      ({ plan }) => plan === PlanKind.EarlyResult,
    ).length;
  }

  function statusByMutator() {
    return Object.fromEntries(
      Object.values(MutationRunPlanReporter.instance.report.files)
        .flatMap(({ mutants }) => mutants)
        .map(({ mutatorName, status }) => [mutatorName, status]),
    );
  }

  /**
   * @param {'original' | 'used-changed' | 'unused-changed'} blueprint
   */
  async function changeHelpers(blueprint) {
    await fsPromises.copyFile(
      new URL(`../test/helpers.js.${blueprint}`, import.meta.url),
      helpersFile,
    );
  }
});
