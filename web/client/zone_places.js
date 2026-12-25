// zone_places.js: ROUGHLY WHERE A SCREEN IS, FROM ITS OWN CLOCK. A device knows its time zone, and a zone is named for a city, so
// that city stands in for the place until somebody says a better one. Nothing is asked of anybody and nothing is sent.
//
// How far out it can be: a zone is wide, so sunset can be up to an hour off at its edges, and the stars that much further round.
// That is near enough to look up by. A Weather panel's place, or a typed one, is used first (modules/night_sky.js).
//
// Positions are the cities' own, to a tenth of a degree.
const P = {
  'America/New_York': [40.7, -74], 'America/Detroit': [42.3, -83], 'America/Toronto': [43.7, -79.4], 'America/Halifax': [44.6, -63.6], 'America/St_Johns': [47.6, -52.7],
  'America/Chicago': [41.9, -87.6], 'America/Winnipeg': [49.9, -97.1], 'America/Mexico_City': [19.4, -99.1], 'America/Denver': [39.7, -105], 'America/Edmonton': [53.5, -113.5],
  'America/Phoenix': [33.4, -112.1], 'America/Los_Angeles': [34.1, -118.2], 'America/Vancouver': [49.3, -123.1], 'America/Anchorage': [61.2, -149.9], 'Pacific/Honolulu': [21.3, -157.9],
  'America/Puerto_Rico': [18.5, -66.1], 'America/Havana': [23.1, -82.4], 'America/Jamaica': [18, -76.8], 'America/Bogota': [4.7, -74.1], 'America/Lima': [-12, -77], 'America/Caracas': [10.5, -66.9],
  'America/Santiago': [-33.4, -70.7], 'America/Sao_Paulo': [-23.6, -46.6], 'America/Argentina/Buenos_Aires': [-34.6, -58.4],
  'Atlantic/Reykjavik': [64.1, -21.9], 'Europe/London': [51.5, -0.1], 'Europe/Dublin': [53.3, -6.3], 'Europe/Lisbon': [38.7, -9.1], 'Europe/Madrid': [40.4, -3.7], 'Europe/Paris': [48.9, 2.4],
  'Europe/Brussels': [50.9, 4.4], 'Europe/Amsterdam': [52.4, 4.9], 'Europe/Berlin': [52.5, 13.4], 'Europe/Zurich': [47.4, 8.5], 'Europe/Rome': [41.9, 12.5], 'Europe/Vienna': [48.2, 16.4],
  'Europe/Prague': [50.1, 14.4], 'Europe/Copenhagen': [55.7, 12.6], 'Europe/Oslo': [59.9, 10.8], 'Europe/Stockholm': [59.3, 18.1], 'Europe/Helsinki': [60.2, 24.9], 'Europe/Warsaw': [52.2, 21],
  'Europe/Budapest': [47.5, 19], 'Europe/Bucharest': [44.4, 26.1], 'Europe/Athens': [38, 23.7], 'Europe/Kyiv': [50.5, 30.5], 'Europe/Kiev': [50.5, 30.5], 'Europe/Istanbul': [41, 29], 'Europe/Moscow': [55.8, 37.6],
  'Africa/Casablanca': [33.6, -7.6], 'Africa/Lagos': [6.5, 3.4], 'Africa/Cairo': [30, 31.2], 'Africa/Nairobi': [-1.3, 36.8], 'Africa/Johannesburg': [-26.2, 28],
  'Asia/Jerusalem': [31.8, 35.2], 'Asia/Beirut': [33.9, 35.5], 'Asia/Riyadh': [24.7, 46.7], 'Asia/Dubai': [25.2, 55.3], 'Asia/Tehran': [35.7, 51.4], 'Asia/Karachi': [24.9, 67],
  'Asia/Kolkata': [22.6, 88.4], 'Asia/Calcutta': [22.6, 88.4], 'Asia/Dhaka': [23.8, 90.4], 'Asia/Bangkok': [13.8, 100.5], 'Asia/Ho_Chi_Minh': [10.8, 106.7], 'Asia/Jakarta': [-6.2, 106.8],
  'Asia/Singapore': [1.4, 103.8], 'Asia/Manila': [14.6, 121], 'Asia/Hong_Kong': [22.3, 114.2], 'Asia/Shanghai': [31.2, 121.5], 'Asia/Taipei': [25, 121.6], 'Asia/Seoul': [37.6, 127], 'Asia/Tokyo': [35.7, 139.7],
  'Australia/Perth': [-32, 115.9], 'Australia/Adelaide': [-34.9, 138.6], 'Australia/Darwin': [-12.5, 130.8], 'Australia/Brisbane': [-27.5, 153], 'Australia/Sydney': [-33.9, 151.2],
  'Australia/Melbourne': [-37.8, 145], 'Australia/Hobart': [-42.9, 147.3], 'Pacific/Auckland': [-36.8, 174.8], 'Pacific/Fiji': [-18.1, 178.4],
};
export const ZONE_PLACES = Object.freeze(P);

/** { lat, lon, name } for a time zone: its city, or from the clock's offset alone when the zone is not one we know. PURE. */
export function placeOfZone(zone, offsetMin = 0) {
  if (Object.prototype.hasOwnProperty.call(P, zone)) return { lat: P[zone][0], lon: P[zone][1], name: zone.split('/').pop().replace(/_/g, ' ') };
  // An hour of clock is 15 degrees round the world. 40 north is a guess at where most readers of an English page are.
  return { lat: 40, lon: Math.max(-180, Math.min(180, -offsetMin / 4)), name: '' };
}

/** Roughly where this device is, from its time zone. */
export function placeOfDevice(date = new Date()) {
  let zone = '';
  try { zone = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { zone = ''; }
  return placeOfZone(zone, date.getTimezoneOffset());
}
