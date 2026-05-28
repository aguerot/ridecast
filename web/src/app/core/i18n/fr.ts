import { I18nStrings } from './i18n.types';

export const FR: I18nStrings = {
  appTitle: 'RideCast',
  appSubtitle: 'Planificateur météo moto',

  labelGpxFile: 'Fichier GPX',
  labelStartDatetime: 'Départ',
  labelTimezone: 'Fuseau horaire',
  labelSpeed: 'Vitesse moy. (km/h)',
  labelSamplingDistance: 'Espacement des points météo',
  placeholderGpxFile: 'Déposez votre GPX ici ou cliquez pour parcourir',
  buttonRun: 'Calculer la météo',
  buttonCancel: 'Annuler',
  buttonRetryFailed: 'Réessayer les échecs',

  errorGpxRequired: 'Veuillez sélectionner un fichier GPX.',
  errorGpxInvalidType: 'Le fichier doit avoir l\'extension .gpx.',
  errorGpxTooLarge: 'Le fichier doit faire moins de 15 Mo.',
  errorGpxTooFewPoints: 'Le fichier GPX doit contenir au moins 2 points de trace valides.',
  errorGpxMalformed: 'Le fichier GPX est malformé ou contient des coordonnées invalides.',
  errorStartRequired: 'Veuillez choisir une date et une heure de départ.',

  statusIdle: 'Prêt',
  statusProcessing: 'Calcul en cours…',
  statusDone: 'Terminé',
  statusError: 'Erreur',

  mapLoading: 'Chargement de la carte…',

  colKm: 'KM',
  colAlt: 'Alt. (m)',
  colEta: 'Heure',
  colTemp: 'Temp.',
  colRain: 'Pluie (mm)',
  colWind: 'Vent (km/h)',
  colScore: 'Score',
  colStatus: 'Statut',
  globalScore: 'Score global',
  decision: 'Décision',
  decisionGo: 'GO ✅',
  decisionBorderline: 'LIMITE ⚠️',
  decisionNoGo: 'NON ❌',
  checkpointUnavailable: 'Données indisponibles',
  failedCheckpointsWarning: (count) => `${count} point(s) n'ont pas pu être récupérés.`,
  progress: (done, total) => `${done} / ${total} points`,

  detailTitle: 'Détails du point',
  detailDistance: 'Distance',
  detailEta: 'Heure estimée',
  detailTemp: 'Température',
  detailRain: 'Précipitations',
  detailWind: 'Vent',
  detailScore: 'Score',
  detailQuality: 'Qualité des données',

  analyticsTitle: 'Télémétrie anonyme',
  analyticsMessage: 'Aidez à améliorer RideCast en partageant des données d\'usage anonymes (aucune localisation, aucun GPX). Vous pouvez retirer votre consentement à tout moment.',
  analyticsAccept: 'Accepter',
  analyticsDecline: 'Refuser',

  langToggle: 'EN',
};
