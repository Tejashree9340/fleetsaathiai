import {
  Driver,
  Incident,
  Language,
  ReplacementCandidate,
} from '../../shared/types.js';
import { mapDistanceKm } from '../data/corridors.js';

const LANG_DISPLAY: Record<Language, string> = {
  hi: 'Hindi',
  kn: 'Kannada',
  en: 'English',
  ta: 'Tamil',
  te: 'Telugu',
  mr: 'Marathi',
  ml: 'Malayalam',
  bn: 'Bengali',
  gu: 'Gujarati',
  pa: 'Punjabi',
};

export function rankReplacementDrivers(
  incident: Incident,
  drivers: Driver[]
): ReplacementCandidate[] {
  const rejected = new Set(incident.rejectedDriverIds ?? []);

  const eligible = drivers.filter(
    (d) =>
      d.id !== incident.driverId &&
      !rejected.has(d.id) &&
      (d.status === 'available' || d.status === 'off_duty')
  );

  const scored = eligible.map((driver) => {
    const distanceKm = mapDistanceKm(driver.location, incident.locationCoords);
    const languageMatch = driver.languages.includes(incident.language);

    let score = 0;

    if (driver.status === 'available') {
      score += 40;
    } else if (driver.status === 'off_duty') {
      score += 10;
    }

    const hoursScore =
      driver.hoursDrivenToday >= 8.5
        ? -10
        : Math.max(0, Math.round((9 - driver.hoursDrivenToday) * 3));
    score += hoursScore;

    const distScore = Math.max(0, Math.round(25 - distanceKm / 18));
    score += distScore;

    if (languageMatch) {
      score += 15;
    }

    const langs = driver.languages.map((l) => LANG_DISPLAY[l]).join(' & ');
    const availabilityLabel =
      driver.status === 'available' ? 'Ready now' : 'Off-duty standby';
    const reason = `${distanceKm} km away (${driver.location.city}) · ${driver.hoursDrivenToday}h driven today · Speaks ${langs} · ${availabilityLabel}`;

    return {
      driver,
      score,
      distanceKm,
      languageMatch,
      reason,
    };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, 3);
}
