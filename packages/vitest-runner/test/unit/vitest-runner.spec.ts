import path from 'path';

import sinon from 'sinon';
import { expect } from 'chai';
import fs from 'fs';
import {
  assertions,
  factory,
  testInjector,
} from '@stryker-mutator/test-helpers';
import {
  CompleteDryRunResult,
  DryRunStatus,
  MutantRunStatus,
  TestRunnerCapabilities,
} from '@stryker-mutator/api/test-runner';
import { RunnerTestCase, Vitest } from 'vitest/node';

import { VitestTestRunner } from '../../src/vitest-test-runner.js';
import { VitestRunnerOptionsWithStrykerOptions } from '../../src/vitest-runner-options-with-stryker-options.js';
import { vitestWrapper } from '../../src/vitest-wrapper.js';
import {
  createSuite,
  createVitestFile,
  createVitestMock,
  createVitestRunnerOptions,
  createVitestTest,
} from '../util/factories.js';
import {
  RecordExecutedFunctionsConfig,
  VITEST_ERROR_CODES,
} from '../../src/vitest-helpers.js';

describe(VitestTestRunner.name, () => {
  let sut: VitestTestRunner;
  let createVitestStub: sinon.SinonStubbedMember<
    typeof vitestWrapper.createVitest
  >;
  let options: VitestRunnerOptionsWithStrykerOptions;
  let vitestStub: sinon.SinonStubbedInstance<Vitest>;

  beforeEach(() => {
    sut = testInjector.injector
      .provideValue('globalNamespace', '__stryker2__' as const)
      .injectClass(VitestTestRunner);
    createVitestStub = sinon.stub(vitestWrapper, 'createVitest');
    options = testInjector.options as VitestRunnerOptionsWithStrykerOptions;
    options.vitest = createVitestRunnerOptions();
    vitestStub = createVitestMock();
    createVitestStub.resolves(vitestStub);
    sinon.stub(fs.promises, 'copyFile').resolves();
    sinon.stub(fs.promises, 'rm').resolves();
  });

  it('should not have reload capabilities', () => {
    // The files under test are cached between runs
    const expectedCapabilities: TestRunnerCapabilities = {
      reloadEnvironment: true,
    };
    expect(sut.capabilities()).deep.eq(expectedCapabilities);
  });

  describe(VitestTestRunner.prototype.dispose.name, () => {
    it('should not throw when not initialized', async () => {
      await expect(sut.dispose()).not.rejected;
    });
  });

  describe(VitestTestRunner.prototype.init.name, () => {
    const assertCommonVitestOptions = () => {
      sinon.assert.calledOnce(createVitestStub);
      expect(createVitestStub.firstCall.args[0]).to.equal('test');
      const vitestOptions = createVitestStub.firstCall.args[1];
      expect(vitestOptions).deep.include({
        config: undefined,
        coverage: { enabled: false },
        includeTaskLocation: true,
        maxConcurrency: 1,
        watch: false,
        dir: undefined,
        bail: 1,
      });
      expect(vitestOptions.onConsoleLog).to.be.a('function');
      return vitestOptions;
    };

    it('should initialize the vitest environment for vitest <1.0.0', async () => {
      sinon.replace(vitestWrapper, 'version', '0.9.0');
      await sut.init();
      const vitestOptions = assertCommonVitestOptions();
      expect(vitestOptions).deep.include({
        threads: true,
        maxThreads: 1,
        minThreads: 1,
      });
    });

    it('should initialize the vitest environment for vitest >=1.0.0 <4.1.0', async () => {
      sinon.replace(vitestWrapper, 'version', '2.0.0');
      await sut.init();
      const vitestOptions = assertCommonVitestOptions();
      expect(vitestOptions).deep.include({
        pool: 'threads',
        poolOptions: {
          threads: {
            maxThreads: 1,
            minThreads: 1,
          },
        },
      });
    });

    it('should initialize the vitest environment for vitest >=4.1.0', async () => {
      sinon.replace(vitestWrapper, 'version', '4.1.0');
      await sut.init();
      const vitestOptions = assertCommonVitestOptions();
      expect(vitestOptions).deep.include({
        pool: 'threads',
        maxWorkers: 1,
      });
    });

    const vitestVersions = [
      {
        version: '4.0.0',
        separator: ' ',
      },
      {
        version: '4.1.12',
        separator: ' ',
      },
      {
        version: '4.1.12-beta',
        separator: ' ',
      },
      {
        version: '5.0.0',
        separator: ' > ',
      },
      {
        version: '5.0.1',
        separator: ' > ',
      },
      {
        version: '5.0.0-prerelease',
        separator: ' > ',
      },
    ];

    vitestVersions.forEach(({ version, separator }) => {
      it(`should provide the \`${separator}\` test name separator for vitest ${version}`, async () => {
        sinon.replace(vitestWrapper, 'version', version);

        await sut.init();

        sinon.assert.calledWithExactly(
          vitestStub.provide as sinon.SinonStub,
          'testNameSeparator',
          separator,
        );
      });
    });

    vitestVersions.forEach(({ version, separator }) => {
      it(`should report test ids using the \`${separator}\` separator for vitest ${version}`, async () => {
        // Arrange
        sinon.replace(vitestWrapper, 'version', version);

        const suite = createSuite({ name: 'suite' });
        const test = createVitestTest({
          name: 'test1',
          suite,
          result: { state: 'pass', duration: 1 },
        });

        suite.tasks = [test];

        const file = createVitestFile({
          filepath: 'file.spec.js',
          tasks: [suite],
        });

        vitestStub.state.getFiles = () => [file];
        await sut.init();

        // Act
        const actual = await sut.dryRun(
          factory.dryRunOptions({ files: ['file.js'] }),
        );

        // Assert
        expect(actual).deep.include({
          status: DryRunStatus.Complete,
        });

        expect(
          (actual as CompleteDryRunResult).tests.map(({ id }) => id),
        ).deep.equal([`file.spec.js#suite${separator}test1`]);
      });
    });

    it('should initialize the vitest environment for a prerelease version beyond 4.1.0', async () => {
      sinon.replace(vitestWrapper, 'version', '5.0.0-beta.1');
      await sut.init();
      const vitestOptions = assertCommonVitestOptions();
      expect(vitestOptions).deep.include({
        pool: 'threads',
        maxWorkers: 1,
      });
    });

    it('should set the NODE_ENV environment variable', async () => {
      delete process.env.NODE_ENV;

      await sut.init();

      expect(process.env.NODE_ENV).to.equal('test');
    });
    it('should set the VITEST environment variable', async () => {
      delete process.env.VITEST;

      await sut.init();

      expect(process.env.VITEST).to.equal('1');
    });
  });

  describe(VitestTestRunner.prototype.mutantRun.name, () => {
    beforeEach(async () => {
      await sut.init();
    });

    it('should return survived when no tests fail', async () => {
      const result = await sut.mutantRun(factory.mutantRunOptions());
      expect(result.status).to.equal(MutantRunStatus.Survived);
    });

    it('should provide the active mutant to vitest context', async () => {
      const options = factory.mutantRunOptions({
        activeMutant: factory.mutant({ id: '42' }),
      });
      await sut.mutantRun(options);
      sinon.assert.calledWith(
        vitestStub.provide as sinon.SinonStub,
        'activeMutant',
        '42',
      );
      sinon.assert.calledWith(
        vitestStub.provide as sinon.SinonStub,
        'mode',
        'mutant',
      );
    });
  });

  describe('executed functions', () => {
    let projectConfig: RecordExecutedFunctionsConfig;
    let project: { serializedConfig: RecordExecutedFunctionsConfig };

    beforeEach(() => {
      const config = {
        experimental: { recordExecutedFunctions: true },
        setupFiles: [],
        browser: {},
      };
      projectConfig = config;
      project = {
        get serializedConfig() {
          return { experimental: { ...config.experimental } };
        },
      };
      vitestStub.projects = [
        Object.assign(project, { config }),
      ] as unknown as Vitest['projects'];
    });

    function arrangeTestCase(
      executedFunctions: { file: string; declaration: string; hash: string }[],
      testModule: Record<string, unknown> = {},
      testResult: RunnerTestCase['result'] = {
        state: 'pass',
      },
      fileMeta: Record<string, unknown> = {},
    ) {
      const test = createVitestTest({ result: testResult });
      const file = createVitestFile({ tasks: [test], meta: fileMeta });
      sinon.stub(vitestStub.state, 'getFiles').returns([file]);
      vitestStub.state.getReportedEntity = sinon.stub().callsFake((task) =>
        task === file
          ? { type: 'module', project, ...testModule }
          : {
              type: 'test',
              project,
              executedFunctions: () => executedFunctions,
            },
      );
    }

    it('should report the executed functions of each test in the dry run', async () => {
      await sut.init();
      arrangeTestCase([
        {
          file: '/sandbox/src/add.js',
          declaration: 'function add#0',
          hash: 'abc',
        },
      ]);

      const result = await sut.dryRun(factory.dryRunOptions());

      assertions.expectCompleted(result);
      expect(result.tests[0].executedFunctions).deep.eq({
        functions: [
          {
            fileName: path.resolve('/sandbox/src/add.js'),
            declaration: 'function add#0',
            hash: 'abc',
          },
        ],
        complete: true,
      });
    });

    it('should leave the instrumentation helpers out of the executed functions', async () => {
      await sut.init();
      arrangeTestCase([
        {
          file: 'src/add.js',
          declaration: 'function stryCov_9fa48#0',
          hash: 'a',
        },
        {
          file: 'src/add.js',
          declaration: 'function stryMutAct_9fa48#0 > function isActive#0',
          hash: 'b',
        },
        {
          file: 'src/add.js',
          declaration: 'function stryNS_9fa48#0',
          hash: 'c',
        },
        { file: 'src/add.js', declaration: 'function add#0', hash: 'd' },
      ]);

      const result = await sut.dryRun(factory.dryRunOptions());

      assertions.expectCompleted(result);
      expect(
        result.tests[0].executedFunctions?.functions.map(
          ({ declaration }) => declaration,
        ),
      ).deep.eq(['function add#0']);
    });

    it('should not report executed functions when the vitest config does not record them', async () => {
      delete projectConfig.experimental!.recordExecutedFunctions;
      await sut.init();
      arrangeTestCase([]);

      const result = await sut.dryRun(factory.dryRunOptions());

      assertions.expectCompleted(result);
      expect(result.tests[0].executedFunctions).undefined;
      expect(result.declaredFunctions).undefined;
      expect(projectConfig.experimental!.recordExecutedFunctions).undefined;
    });

    it('should not report executed functions when vitest does not record them for the project', async () => {
      Object.defineProperty(project, 'serializedConfig', {
        value: { experimental: { recordExecutedFunctions: false } },
      });
      await sut.init();
      arrangeTestCase([]);

      const result = await sut.dryRun(factory.dryRunOptions());

      assertions.expectCompleted(result);
      expect(result.tests[0].executedFunctions).undefined;
    });

    it('should report the declared functions of the test modules in the dry run', async () => {
      await sut.init();
      arrangeTestCase([], {
        declaredFunctions: () => [
          { file: 'src/add.js', declaration: 'function add#0', hash: 'a' },
          { file: 'src/add.js', declaration: 'function sub#0', hash: 'b' },
          {
            file: 'src/add.js',
            declaration: 'function stryNS_9fa48#0',
            hash: 'c',
          },
        ],
      });

      const result = await sut.dryRun(factory.dryRunOptions());

      assertions.expectCompleted(result);
      expect(result.declaredFunctions).deep.eq([
        {
          fileName: path.resolve('src/add.js'),
          declaration: 'function add#0',
          hash: 'a',
        },
        {
          fileName: path.resolve('src/add.js'),
          declaration: 'function sub#0',
          hash: 'b',
        },
      ]);
    });

    it('should report the executed functions of the test modules in a mutant run', async () => {
      await sut.init();
      arrangeTestCase([], {
        executedFunctions: () => [
          { file: 'src/add.js', declaration: 'function add#0', hash: 'a' },
          {
            file: 'src/add.js',
            declaration: 'function stryCov_9fa48#0',
            hash: 'b',
          },
        ],
      });

      const result = await sut.mutantRun(factory.mutantRunOptions());

      assertions.expectSurvived(result);
      expect(result.executedFunctions).deep.eq({
        functions: [
          {
            fileName: path.resolve('src/add.js'),
            declaration: 'function add#0',
            hash: 'a',
          },
        ],
        complete: true,
      });
    });

    it('should report the executed functions of a mutant run that killed the mutant', async () => {
      await sut.init();
      arrangeTestCase(
        [],
        {
          executedFunctions: () => [
            { file: 'src/add.js', declaration: '', hash: 'a' },
          ],
        },
        { state: 'fail', errors: [{ message: 'expected' }] },
      );

      const result = await sut.mutantRun(factory.mutantRunOptions());

      assertions.expectKilled(result);
      expect(result.executedFunctions?.functions).lengthOf(1);
    });

    it('should not report the executed functions of a mutant run when a test module has none', async () => {
      await sut.init();
      arrangeTestCase([]);

      const result = await sut.mutantRun(factory.mutantRunOptions());

      assertions.expectSurvived(result);
      expect(result.executedFunctions).undefined;
    });

    function arrangeTestModules(...testModules: Record<string, unknown>[]) {
      const files = testModules.map(() =>
        createVitestFile({ tasks: [createVitestTest()] }),
      );
      sinon.stub(vitestStub.state, 'getFiles').returns(files);
      vitestStub.state.getReportedEntity = sinon.stub().callsFake((task) => {
        const index = files.indexOf(task as (typeof files)[number]);
        return index === -1
          ? { type: 'test', project }
          : { type: 'module', project, ...testModules[index] };
      });
    }

    const add = {
      file: 'src/add.js',
      declaration: 'function add#0',
      hash: 'a',
    };

    it('should not report the executed functions of a mutant run when one of the test modules has none', async () => {
      await sut.init();
      arrangeTestModules({ executedFunctions: () => [add] }, {});

      const result = await sut.mutantRun(factory.mutantRunOptions());

      assertions.expectSurvived(result);
      expect(result.executedFunctions).undefined;
    });

    it('should not report the executed functions of a mutant run when a test module recorded none', async () => {
      await sut.init();
      arrangeTestModules(
        { executedFunctions: () => [add] },
        { executedFunctions: () => [] },
      );

      const result = await sut.mutantRun(factory.mutantRunOptions());

      assertions.expectSurvived(result);
      expect(result.executedFunctions).undefined;
    });

    it('should not report declared functions when no test module recorded any', async () => {
      await sut.init();
      arrangeTestModules({ declaredFunctions: () => [] });

      const result = await sut.dryRun(factory.dryRunOptions());

      assertions.expectCompleted(result);
      expect(result.declaredFunctions).undefined;
    });

    it('should not report the executed functions of a mutant run when a test module is of a project that does not record them', async () => {
      await sut.init();
      arrangeTestModules(
        { executedFunctions: () => [add] },
        { executedFunctions: () => [add], project: {} },
      );

      const result = await sut.mutantRun(factory.mutantRunOptions());

      assertions.expectSurvived(result);
      expect(result.executedFunctions).undefined;
    });

    it('should report a function that many test modules executed once', async () => {
      await sut.init();
      arrangeTestModules(
        { executedFunctions: () => [add] },
        { executedFunctions: () => [add] },
      );

      const result = await sut.mutantRun(factory.mutantRunOptions());

      assertions.expectSurvived(result);
      expect(result.executedFunctions?.functions).lengthOf(1);
    });

    it('should not report the executed functions of a mutant run that timed out', async () => {
      await sut.init();
      arrangeTestCase(
        [],
        { executedFunctions: () => [] },
        { state: 'pass' },
        { hitCount: 10 },
      );

      const result = await sut.mutantRun(
        factory.mutantRunOptions({ hitLimit: 5 }),
      );

      assertions.expectTimeout(result);
      expect(result).not.property('executedFunctions');
    });

    it('should leave out the functions of its own setup file, which is named after the worker', async () => {
      await sut.init();
      const setupFile = path.resolve('stryker-setup-0.js');
      arrangeTestCase(
        [
          { file: setupFile, declaration: '', hash: 'a' },
          { file: 'src/add.js', declaration: '', hash: 'b' },
        ],
        {
          executedFunctions: () => [
            { file: setupFile, declaration: '', hash: 'a' },
          ],
          declaredFunctions: () => [
            { file: setupFile, declaration: '', hash: 'a' },
          ],
        },
      );

      const dryRunResult = await sut.dryRun(factory.dryRunOptions());
      const mutantRunResult = await sut.mutantRun(factory.mutantRunOptions());

      assertions.expectCompleted(dryRunResult);
      expect(
        dryRunResult.tests[0].executedFunctions?.functions.map(
          ({ fileName }) => fileName,
        ),
      ).deep.eq([path.resolve('src/add.js')]);
      expect(dryRunResult.declaredFunctions).deep.eq([]);
      assertions.expectSurvived(mutantRunResult);
      expect(mutantRunResult.executedFunctions?.functions).deep.eq([]);
    });

    it('should resolve the file names of executed functions', async () => {
      await sut.init();
      arrangeTestCase([
        { file: 'src/add.js', declaration: 'function add#0', hash: 'abc' },
      ]);

      const result = await sut.dryRun(factory.dryRunOptions());

      assertions.expectCompleted(result);
      expect(result.tests[0].executedFunctions?.functions[0].fileName).eq(
        path.resolve('src/add.js'),
      );
    });

    it('should not report executed functions when this vitest version does not report them', async () => {
      await sut.init();
      arrangeTestCase([]);
      vitestStub.state.getReportedEntity = sinon
        .stub()
        .returns({ type: 'test', project });

      const result = await sut.dryRun(factory.dryRunOptions());

      assertions.expectCompleted(result);
      expect(result.tests[0].executedFunctions).undefined;
      expect(result.declaredFunctions).undefined;
    });
  });

  describe('test collection failures', () => {
    beforeEach(async () => {
      await sut.init();
    });

    it('should report a failed file even when it collected no tests and other files passed', async () => {
      sinon.stub(vitestStub.state, 'getFiles').returns([
        createVitestFile({
          filepath: 'broken.spec.ts',
          result: {
            state: 'fail',
            errors: [{ message: 'Cannot initialize module' }],
          },
        }),
        createVitestFile({
          filepath: 'passing.spec.ts',
          result: { state: 'pass' },
          tasks: [createVitestTest({ result: { state: 'pass' } })],
        }),
      ]);

      const result = await sut.dryRun(factory.dryRunOptions());

      assertions.expectErrored(result);
      expect(result.errorMessage).contains('broken.spec.ts');
      expect(result.errorMessage).contains('Cannot initialize module');
    });

    it('should not report a mutant as survived when a file failed to collect tests', async () => {
      sinon.stub(vitestStub.state, 'getFiles').returns([
        createVitestFile({
          result: { state: 'fail', errors: [{ message: 'Collection failed' }] },
        }),
      ]);

      const result = await sut.mutantRun(factory.mutantRunOptions());

      assertions.expectErrored(result);
      expect(result.errorMessage).contains('Collection failed');
    });

    it('should include errors from all failed files and unhandled errors', async () => {
      sinon.stub(vitestStub.state, 'getFiles').returns([
        createVitestFile({
          filepath: 'first.spec.ts',
          result: {
            state: 'fail',
            errors: [
              { message: 'First collection error' },
              { message: 'Second collection error' },
            ],
          },
        }),
        createVitestFile({
          filepath: 'second.spec.ts',
          result: {
            state: 'fail',
            errors: [{ message: 'Another collection error' }],
          },
        }),
      ]);
      vitestStub.state.errorsSet.add(new Error('Unhandled error'));

      const result = await sut.dryRun(factory.dryRunOptions());

      assertions.expectErrored(result);
      for (const message of [
        'first.spec.ts',
        'second.spec.ts',
        'First collection error',
        'Second collection error',
        'Another collection error',
        'Unhandled error',
      ]) {
        expect(result.errorMessage).contains(message);
      }
    });

    it('should report a failed file even when no error details are available', async () => {
      sinon.stub(vitestStub.state, 'getFiles').returns([
        createVitestFile({
          filepath: 'broken.spec.ts',
          result: { state: 'fail' },
        }),
      ]);

      const result = await sut.dryRun(factory.dryRunOptions());

      assertions.expectErrored(result);
      expect(result.errorMessage).contains('broken.spec.ts');
      expect(result.errorMessage).contains(
        'StrykerJS: Test file execution failed',
      );
    });

    for (const state of [undefined, 'skip', 'pass'] as const) {
      it(`should not treat an empty file with state ${state} as a collection failure`, async () => {
        sinon
          .stub(vitestStub.state, 'getFiles')
          .returns([
            createVitestFile({ result: state ? { state } : undefined }),
          ]);

        const result = await sut.mutantRun(factory.mutantRunOptions());

        assertions.expectSurvived(result);
        expect(result.nrOfTests).eq(0);
      });
    }

    it('should preserve a killed result when an individual test failed', async () => {
      sinon.stub(vitestStub.state, 'getFiles').returns([
        createVitestFile({
          result: { state: 'fail', errors: [{ message: 'Collection failed' }] },
        }),
        createVitestFile({
          result: { state: 'fail' },
          tasks: [
            createVitestTest({
              result: {
                state: 'fail',
                errors: [{ message: 'Assertion failed' }],
              },
            }),
          ],
        }),
      ]);
      vitestStub.state.errorsSet.add(new Error('Unhandled error'));

      const result = await sut.mutantRun(factory.mutantRunOptions());

      assertions.expectKilled(result);
      expect(result.failureMessage).eq('Assertion failed');
      expect(result.nrOfTests).eq(1);
    });
  });

  describe(VitestTestRunner.prototype.dryRun.name, () => {
    beforeEach(async () => {
      await sut.init();
    });

    it('should set related to the mutated files', async () => {
      // Arrange
      vitestStub.config.related = undefined;

      // Act
      await sut.dryRun(
        factory.dryRunOptions({ files: ['src/file.js', 'src/file2.js'] }),
      );

      // Assert
      expect(vitestStub.config.related).deep.equal([
        'src/file.js',
        'src/file2.js',
      ]);
    });

    it('should normalize file paths of related files', async () => {
      // Arrange
      vitestStub.config.related = undefined;

      // Act
      await sut.dryRun(
        factory.dryRunOptions({ files: ['src\\file.js', 'src\\file2.js'] }),
      );

      // Assert
      expect(vitestStub.config.related).deep.equal([
        'src/file.js',
        'src/file2.js',
      ]);
    });

    it('should disable related when `vitest.related` is false', async () => {
      // Arrange
      options.vitest.related = false;
      vitestStub.config.related = ['some', 'file'];

      // Act
      await sut.dryRun(
        factory.dryRunOptions({ files: ['src/file.js', 'src/file2.js'] }),
      );

      // Assert
      expect(vitestStub.config.related).undefined;
    });

    it('should log a warning when `related` is enabled and no files could be found', async () => {
      // Arrange
      const actualError = new Error() as Error & { code: string };
      actualError.code = VITEST_ERROR_CODES.FILES_NOT_FOUND;
      vitestStub.start.rejects(actualError);

      // Act
      await sut.dryRun(factory.dryRunOptions({ files: ['file.js'] }));

      // Assert
      sinon.assert.calledWith(
        testInjector.logger.warn,
        'Vitest failed to find test files related to mutated files. Either disable `vitest.related` or import your source files directly from your test files. See https://stryker-mutator.io/docs/stryker-js/troubleshooting/#vitest-failed-to-find-test-files-related-to-mutated-files',
      );
    });

    it('should not log a warning when `related` is disabled and no files could be found', async () => {
      // Arrange
      const actualError = new Error() as Error & { code: string };
      actualError.code = VITEST_ERROR_CODES.FILES_NOT_FOUND;
      vitestStub.start.rejects(actualError);
      options.vitest.related = false;

      // Act
      await sut.dryRun(factory.dryRunOptions({ files: ['file.js'] }));

      // Assert
      sinon.assert.notCalled(testInjector.logger.warn);
    });
  });
});
