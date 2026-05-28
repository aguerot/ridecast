export interface I18nStrings {
  // App
  appTitle: string;
  appSubtitle: string;

  // Planner form
  labelGpxFile: string;
  labelStartDatetime: string;
  labelTimezone: string;
  labelSpeed: string;
  labelSamplingDistance: string;
  placeholderGpxFile: string;
  buttonRun: string;
  buttonCancel: string;
  buttonRetryFailed: string;

  // Validation
  errorGpxRequired: string;
  errorGpxInvalidType: string;
  errorGpxTooLarge: string;
  errorGpxTooFewPoints: string;
  errorGpxMalformed: string;
  errorStartRequired: string;

  // Status
  statusIdle: string;
  statusProcessing: string;
  statusDone: string;
  statusError: string;

  // Map
  mapLoading: string;

  // Results
  colKm: string;
  colAlt: string;
  colEta: string;
  colTemp: string;
  colRain: string;
  colWind: string;
  colScore: string;
  colStatus: string;
  globalScore: string;
  decision: string;
  decisionGo: string;
  decisionBorderline: string;
  decisionNoGo: string;
  checkpointUnavailable: string;
  failedCheckpointsWarning: (count: number) => string;
  progress: (done: number, total: number) => string;

  // Checkpoint detail
  detailTitle: string;
  detailDistance: string;
  detailEta: string;
  detailTemp: string;
  detailRain: string;
  detailWind: string;
  detailScore: string;
  detailQuality: string;

  // Privacy
  analyticsTitle: string;
  analyticsMessage: string;
  analyticsAccept: string;
  analyticsDecline: string;

  // Language toggle
  langToggle: string;
}
