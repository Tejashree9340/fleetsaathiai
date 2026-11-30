import { CityNode, CorridorEdge, GeoPoint, RouteGraph } from '../../shared/types.js';

export const MAP_VIEWBOX = { width: 1000, height: 640 };

// Bounding box for South India corridor fallback SVG projection
const BOUNDS = {
  minLat: 10.6,
  maxLat: 17.9,
  minLng: 75.8,
  maxLng: 81.1,
};

export function projectLatLngToSvg(lat: number, lng: number): { x: number; y: number } {
  const padX = 110;
  const padY = 48;
  const usableW = MAP_VIEWBOX.width - padX * 2;
  const usableH = MAP_VIEWBOX.height - padY * 2;
  const nx = (lng - BOUNDS.minLng) / (BOUNDS.maxLng - BOUNDS.minLng);
  const ny = (BOUNDS.maxLat - lat) / (BOUNDS.maxLat - BOUNDS.minLat);
  return {
    x: Math.round((padX + nx * usableW) * 10) / 10,
    y: Math.round((padY + ny * usableH) * 10) / 10,
  };
}

function makeCity(
  id: string,
  name: string,
  state: string,
  lat: number,
  lng: number,
  highways: string[],
  isHub = false
): CityNode {
  const { x, y } = projectLatLngToSvg(lat, lng);
  return { id, name, state, lat, lng, x, y, isHub, highways };
}

export const CITIES: CityNode[] = [
  makeCity('BLR', 'Bengaluru', 'Karnataka', 12.9716, 77.5946, ['NH44', 'NH48', 'NH275'], true),
  makeCity('TMK', 'Tumakuru', 'Karnataka', 13.3379, 77.1173, ['NH48', 'NH73']),
  makeCity('MYS', 'Mysuru', 'Karnataka', 12.2958, 76.6394, ['NH275', 'NH766']),
  makeCity('HSR', 'Hosur', 'Tamil Nadu', 12.7409, 77.8253, ['NH44', 'NH48']),
  makeCity('SLM', 'Salem', 'Tamil Nadu', 11.6643, 78.146, ['NH44', 'NH544']),
  makeCity('CBE', 'Coimbatore', 'Tamil Nadu', 11.0168, 76.9558, ['NH544', 'NH948']),
  makeCity('CHN', 'Chennai', 'Tamil Nadu', 13.0827, 80.2707, ['NH48', 'NH16'], true),
  makeCity('HYD', 'Hyderabad', 'Telangana', 17.385, 78.4866, ['NH44', 'NH65'], true),
];

function makeCorridor(
  id: string,
  from: string,
  to: string,
  highway: string,
  distanceKm: number,
  waypoints: [number, number][]
): CorridorEdge {
  const points: [number, number][] = waypoints.map(([lat, lng]) => {
    const p = projectLatLngToSvg(lat, lng);
    return [p.x, p.y];
  });
  return { id, from, to, highway, distanceKm, waypoints, points };
}

// Hand-defined highway waypoint paths along NH44, NH48, NH275, NH544, NH948
export const CORRIDORS: CorridorEdge[] = [
  makeCorridor('BLR-HYD', 'BLR', 'HYD', 'NH44', 575, [
    [12.9716, 77.5946], // Bengaluru
    [13.4316, 77.7285], // Chikkaballapur
    [14.6819, 77.6006], // Anantapur
    [15.8281, 78.0373], // Kurnool
    [16.7488, 77.9855], // Jadcherla
    [17.385, 78.4866], // Hyderabad
  ]),
  makeCorridor('BLR-TMK', 'BLR', 'TMK', 'NH48', 72, [
    [12.9716, 77.5946], // Bengaluru
    [13.0998, 77.3941], // Nelamangala
    [13.2172, 77.2665], // Dobbaspet
    [13.3379, 77.1173], // Tumakuru
  ]),
  makeCorridor('TMK-HYD', 'TMK', 'HYD', 'NH44 / NH150', 540, [
    [13.3379, 77.1173], // Tumakuru
    [13.7198, 76.9001], // Sira
    [14.2251, 76.398], // Chitradurga
    [15.1394, 76.9214], // Ballari
    [16.2076, 77.3463], // Raichur
    [17.385, 78.4866], // Hyderabad
  ]),
  makeCorridor('BLR-MYS', 'BLR', 'MYS', 'NH275', 145, [
    [12.9716, 77.5946], // Bengaluru
    [12.715, 77.2814], // Ramanagara
    [12.5218, 76.8951], // Mandya
    [12.2958, 76.6394], // Mysuru
  ]),
  makeCorridor('BLR-HSR', 'BLR', 'HSR', 'NH44', 42, [
    [12.9716, 77.5946], // Bengaluru
    [12.8452, 77.6602], // Electronic City
    [12.7409, 77.8253], // Hosur
  ]),
  makeCorridor('HSR-CHN', 'HSR', 'CHN', 'NH48', 310, [
    [12.7409, 77.8253], // Hosur
    [12.5186, 78.2137], // Krishnagiri
    [12.9165, 79.1325], // Vellore
    [12.9349, 79.333], // Ranipet
    [12.966, 79.946], // Sriperumbudur
    [13.0827, 80.2707], // Chennai
  ]),
  makeCorridor('BLR-CHN', 'BLR', 'CHN', 'NH48 / NH75', 346, [
    [12.9716, 77.5946], // Bengaluru
    [13.0797, 77.7981], // Hoskote
    [13.1362, 78.1291], // Kolar
    [13.2105, 79.1003], // Chittoor
    [12.9349, 79.333], // Ranipet
    [13.0827, 80.2707], // Chennai
  ]),
  makeCorridor('HSR-SLM', 'HSR', 'SLM', 'NH44', 162, [
    [12.7409, 77.8253], // Hosur
    [12.5186, 78.2137], // Krishnagiri
    [12.1211, 78.1582], // Dharmapuri
    [11.6643, 78.146], // Salem
  ]),
  makeCorridor('SLM-CBE', 'SLM', 'CBE', 'NH544', 165, [
    [11.6643, 78.146], // Salem
    [11.341, 77.7172], // Erode
    [11.1085, 77.3411], // Tiruppur
    [11.0168, 76.9558], // Coimbatore
  ]),
  makeCorridor('MYS-CBE', 'MYS', 'CBE', 'NH948', 205, [
    [12.2958, 76.6394], // Mysuru
    [11.9261, 76.9437], // Chamarajanagar
    [11.5034, 77.2444], // Sathyamangalam
    [11.0168, 76.9558], // Coimbatore
  ]),
];

export const ROUTE_GRAPH: RouteGraph = {
  viewBox: MAP_VIEWBOX,
  cities: CITIES,
  corridors: CORRIDORS,
};

export function getCityByNameOrId(query: string): CityNode | undefined {
  const q = query.trim().toLowerCase();
  return CITIES.find(
    (c) => c.id.toLowerCase() === q || c.name.toLowerCase() === q
  );
}

export function getCorridorById(id: string): CorridorEdge | undefined {
  return CORRIDORS.find((c) => c.id === id);
}

export function interpolateCorridor(
  corridorId: string,
  rawProgress: number,
  direction: 1 | -1 = 1
): { lat: number; lng: number; x: number; y: number; headingDeg: number } {
  const corridor = getCorridorById(corridorId) ?? CORRIDORS[0];
  const pts = corridor.waypoints;
  const clamped = Math.max(0, Math.min(1, rawProgress));

  const segLengths: number[] = [];
  let totalLen = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const dLat = pts[i + 1][0] - pts[i][0];
    const dLng = pts[i + 1][1] - pts[i][1];
    const len = Math.hypot(dLat, dLng);
    segLengths.push(len);
    totalLen += len;
  }

  if (totalLen === 0) {
    const p = projectLatLngToSvg(pts[0][0], pts[0][1]);
    return { lat: pts[0][0], lng: pts[0][1], x: p.x, y: p.y, headingDeg: 0 };
  }

  let targetDist = clamped * totalLen;
  for (let i = 0; i < segLengths.length; i++) {
    const segLen = segLengths[i];
    if (targetDist <= segLen || i === segLengths.length - 1) {
      const t = segLen > 0 ? Math.min(1, Math.max(0, targetDist / segLen)) : 0;
      const p1 = pts[i];
      const p2 = pts[i + 1];
      const lat = p1[0] + (p2[0] - p1[0]) * t;
      const lng = p1[1] + (p2[1] - p1[1]) * t;
      const dLat = (p2[0] - p1[0]) * direction;
      const dLng = (p2[1] - p1[1]) * direction;
      // Compass bearing clockwise from North (0 = North, 90 = East)
      const rad = Math.atan2(dLng * Math.cos((lat * Math.PI) / 180), dLat);
      const headingDeg = ((rad * 180) / Math.PI + 360) % 360;
      const svg = projectLatLngToSvg(lat, lng);
      return {
        lat: Math.round(lat * 10000) / 10000,
        lng: Math.round(lng * 10000) / 10000,
        x: svg.x,
        y: svg.y,
        headingDeg: Math.round(headingDeg * 10) / 10,
      };
    }
    targetDist -= segLen;
  }

  const p = projectLatLngToSvg(pts[0][0], pts[0][1]);
  return { lat: pts[0][0], lng: pts[0][1], x: p.x, y: p.y, headingDeg: 0 };
}

function makeGeoLocation(lat: number, lng: number, city: string): GeoPoint & { city: string } {
  const svg = projectLatLngToSvg(lat, lng);
  return { lat, lng, x: svg.x, y: svg.y, city };
}

const LOCATION_ALIASES: Array<{
  keywords: string[];
  coords: GeoPoint & { city: string };
}> = [
  {
    keywords: [
      'tumakuru', 'tumkur', 'तुमकुर', 'ತುಮಕೂರು', 'தும்கூர்', 'తుమకూరు',
      'nelamangala', 'नेलमंगला', 'ನೆಲಮಂಗಲ',
    ],
    coords: makeGeoLocation(13.2172, 77.2665, 'Tumakuru (NH48)'),
  },
  {
    keywords: [
      'hosur', 'होसूर', 'ಹೊಸೂರು', 'ஓசூர்', 'హోసూరు',
      'krishnagiri', 'कृष्णागिरी', 'electronic city',
    ],
    coords: makeGeoLocation(12.7409, 77.8253, 'Hosur (NH44)'),
  },
  {
    keywords: [
      'mysuru', 'mysore', 'मैसूर', 'ಮೈಸೂರು', 'மைசூர்', 'మైసూరు',
      'mandya', 'ramanagara',
    ],
    coords: makeGeoLocation(12.405, 76.78, 'Mysuru (NH275)'),
  },
  {
    keywords: [
      'chennai', 'चेन्नई', 'ಚೆನ್ನೈ', 'சென்னை', 'చెన్నై',
      'vellore', 'वेल्लोर', 'வேலூர்', 'వెల్లూరు', 'ranipet', 'sriperumbudur',
    ],
    coords: makeGeoLocation(12.9349, 79.333, 'Chennai Corridor (NH48)'),
  },
  {
    keywords: [
      'hyderabad', 'हैदराबाद', 'ಹೈದರಾಬಾದ್', 'ஹைதராபாத்', 'హైదరాబాద్',
      'kurnool', 'కర్నూలు', 'anantapur', 'అనంతపురం', 'devanahalli',
    ],
    coords: makeGeoLocation(15.8281, 78.0373, 'Hyderabad Corridor (NH44)'),
  },
  {
    keywords: ['salem', 'सेलम', 'ಸೇಲಂ', 'சேலம்', 'సేలం', 'dharmapuri'],
    coords: makeGeoLocation(11.6643, 78.146, 'Salem (NH44)'),
  },
  {
    keywords: [
      'coimbatore', 'कोयंबटूर', 'ಕೊಯಮತ್ತೂರು', 'கோயம்புத்தூர்', 'కోయంబత్తూరు',
      'erode', 'tiruppur',
    ],
    coords: makeGeoLocation(11.0168, 76.9558, 'Coimbatore (NH544)'),
  },
  {
    keywords: [
      'bengaluru', 'bangalore', 'बेंगलुरु', 'ಬೆಂಗಳೂರು', 'பெங்களூரு', 'బెంగళూరు',
      'peenya', 'bommasandra', 'yeshwanthpur',
    ],
    coords: makeGeoLocation(12.9716, 77.5946, 'Bengaluru Hub'),
  },
  {
    keywords: ['nh48', 'nh-48', 'nh 48'],
    coords: makeGeoLocation(13.15, 77.33, 'NH48 Corridor'),
  },
  {
    keywords: ['nh44', 'nh-44', 'nh 44'],
    coords: makeGeoLocation(12.8452, 77.6602, 'NH44 Corridor'),
  },
  {
    keywords: ['nh275', 'nh-275', 'nh 275'],
    coords: makeGeoLocation(12.6, 77.1, 'NH275 Corridor'),
  },
];

export function resolveLocationOnMap(
  text: string
): GeoPoint & { city: string } {
  const lower = text.toLowerCase();
  for (const entry of LOCATION_ALIASES) {
    if (entry.keywords.some((kw) => lower.includes(kw))) {
      return entry.coords;
    }
  }
  return makeGeoLocation(12.9716, 77.5946, 'Bengaluru Hub (Unconfirmed)');
}

export function mapDistanceKm(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
): number {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  const km = 2 * R * Math.asin(Math.sqrt(h));
  return Math.max(4, Math.round(km));
}
