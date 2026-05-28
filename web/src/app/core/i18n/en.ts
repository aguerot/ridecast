import { I18nStrings } from './i18n.types';

export const EN: I18nStrings = {
  appTitle: 'RideCast',
  appSubtitle: 'Motorcycle weather planner',

  labelGpxFile: 'GPX file',
  labelStartDatetime: 'Departure',
  labelTimezone: 'Timezone',
  labelSpeed: 'Avg speed (km/h)',
  labelSamplingDistance: 'Weather checkpoints spacing',
  placeholderGpxFile: 'Drop your GPX here or click to browse',
  buttonRun: 'Compute forecast',
  buttonCancel: 'Cancel',
  buttonRetryFailed: 'Retry failed',

  errorGpxRequired: 'Please select a GPX file.',
  errorGpxInvalidType: 'File must have a .gpx extension.',
  errorGpxTooLarge: 'File must be smaller than 15 MB.',
  errorGpxTooFewPoints: 'GPX file must contain at least 2 valid track points.',
  errorGpxMalformed: 'GPX file is malformed or contains invalid coordinates.',
  errorStartRequired: 'Please choose a departure date and time.',

  statusIdle: 'Ready',
  statusProcessing: 'Computing…',
  statusDone: 'Done',
  statusError: 'Error',

  mapLoading: 'Loading map…',

  colKm: 'KM',
  colAlt: 'Alt (m)',
  colEta: 'ETA',
  colTemp: 'Temp',
  colRain: 'Rain (mm)',
  colWind: 'Wind (km/h)',
  colScore: 'Score',
  colStatus: 'Status',
  globalScore: 'Global score',
  decision: 'Decision',
  decisionGo: 'GO ✅',
  decisionBorderline: 'BORDERLINE ⚠️',
  decisionNoGo: 'NO GO ❌',
  checkpointUnavailable: 'Data unavailable',
  failedCheckpointsWarning: (count) => `${count} checkpoint(s) could not be fetched.`,
  progress: (done, total) => `${done} / ${total} checkpoints`,

  detailTitle: 'Checkpoint details',
  detailDistance: 'Distance',
  detailEta: 'ETA',
  detailTemp: 'Temperature',
  detailRain: 'Precipitation',
  detailWind: 'Wind',
  detailScore: 'Score',
  detailQuality: 'Data quality',

  analyticsTitle: 'Anonymous telemetry',
  analyticsMessage: 'Help improve RideCast by sharing anonymous usage data (no location, no GPX). You can withdraw consent at any time.',
  analyticsAccept: 'Accept',
  analyticsDecline: 'Decline',

  langToggle: 'FR',
};
