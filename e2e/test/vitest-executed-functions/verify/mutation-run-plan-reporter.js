import { PluginKind, declareClassPlugin } from '@stryker-mutator/api/plugin';

export class MutationRunPlanReporter {
  /**
   * @type {import('@stryker-mutator/api/report').MutationTestingPlanReadyEvent}
   */
  event;
  /**
   * @type {import('@stryker-mutator/api/core').schema.MutationTestResult}
   */
  report;
  /**
   * @type { MutationRunPlanReporter }
   */
  static instance;

  constructor() {
    MutationRunPlanReporter.instance = this;
  }

  /**
   * @param {import('@stryker-mutator/api/report').MutationTestingPlanReadyEvent} event
   * @returns {void}
   */
  onMutationTestingPlanReady(event) {
    this.event = event;
  }

  /**
   * @param {import('@stryker-mutator/api/core').schema.MutationTestResult} report
   * @returns {void}
   */
  onMutationTestReportReady(report) {
    this.report = report;
  }
}

export const strykerPlugins = [
  declareClassPlugin(
    PluginKind.Reporter,
    'mutation-run-plan',
    MutationRunPlanReporter,
  ),
];
