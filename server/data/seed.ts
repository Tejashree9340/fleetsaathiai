import {
  DocumentStatus,
  DocumentType,
  Driver,
  FleetDocument,
  Incident,
  Language,
  TripReport,
  Truck,
  TruckStatus,
} from '../../shared/types.js';
import {
  getCityByNameOrId,
  interpolateCorridor,
  projectLatLngToSvg,
} from './corridors.js';

export function createSeedDrivers(): Driver[] {
  const raw: Array<{
    id: string;
    name: string;
    phone: string;
    languages: Language[];
    status: Driver['status'];
    hoursDrivenToday: number;
    homeCity: string;
    city: string;
    truckId: string | null;
  }> = [
    { id: 'drv-1', name: 'Ramesh Kumar', phone: '+91 98450 11201', languages: ['hi', 'kn'], status: 'on_trip', hoursDrivenToday: 4.5, homeCity: 'Bengaluru', city: 'Tumakuru', truckId: 'trk-1' },
    { id: 'drv-2', name: 'Suresh Gowda', phone: '+91 98450 22302', languages: ['kn', 'hi', 'en'], status: 'available', hoursDrivenToday: 1.5, homeCity: 'Bengaluru', city: 'Bengaluru', truckId: null },
    { id: 'drv-3', name: 'Mahesh Reddy', phone: '+91 98450 33403', languages: ['te', 'hi', 'en'], status: 'on_trip', hoursDrivenToday: 5.2, homeCity: 'Hyderabad', city: 'Hyderabad', truckId: 'trk-2' },
    { id: 'drv-4', name: 'Venkatesh Nair', phone: '+91 98450 44504', languages: ['kn', 'ml', 'en'], status: 'on_trip', hoursDrivenToday: 3.8, homeCity: 'Mysuru', city: 'Mysuru', truckId: 'trk-3' },
    { id: 'drv-5', name: 'Imran Khan', phone: '+91 98450 55605', languages: ['hi', 'kn', 'ta'], status: 'available', hoursDrivenToday: 2.0, homeCity: 'Tumakuru', city: 'Tumakuru', truckId: null },
    { id: 'drv-6', name: 'Karthik Raj', phone: '+91 98450 66706', languages: ['ta', 'kn', 'en'], status: 'on_trip', hoursDrivenToday: 6.1, homeCity: 'Hosur', city: 'Hosur', truckId: 'trk-4' },
    { id: 'drv-7', name: 'Prakash Yadav', phone: '+91 98450 77807', languages: ['hi', 'te'], status: 'available', hoursDrivenToday: 3.2, homeCity: 'Hosur', city: 'Hosur', truckId: null },
    { id: 'drv-8', name: 'Anand Sharma', phone: '+91 98450 88908', languages: ['hi', 'en'], status: 'on_trip', hoursDrivenToday: 7.4, homeCity: 'Bengaluru', city: 'Chennai', truckId: 'trk-5' },
    { id: 'drv-9', name: 'Manjunath B', phone: '+91 98451 10209', languages: ['kn', 'hi'], status: 'available', hoursDrivenToday: 4.0, homeCity: 'Mysuru', city: 'Mysuru', truckId: null },
    { id: 'drv-10', name: 'Ravi Teja', phone: '+91 98451 20310', languages: ['te', 'hi', 'en'], status: 'on_trip', hoursDrivenToday: 5.0, homeCity: 'Hyderabad', city: 'Bengaluru', truckId: 'trk-6' },
    { id: 'drv-11', name: 'Santosh Naik', phone: '+91 98451 30411', languages: ['kn', 'hi', 'mr'], status: 'on_trip', hoursDrivenToday: 6.8, homeCity: 'Bengaluru', city: 'Salem', truckId: 'trk-7' },
    { id: 'drv-12', name: 'Deepak Verma', phone: '+91 98451 40512', languages: ['hi', 'en'], status: 'available', hoursDrivenToday: 2.5, homeCity: 'Bengaluru', city: 'Bengaluru', truckId: null },
    { id: 'drv-13', name: 'Harish Gowda', phone: '+91 98451 50613', languages: ['kn'], status: 'on_trip', hoursDrivenToday: 4.2, homeCity: 'Tumakuru', city: 'Bengaluru', truckId: 'trk-8' },
    { id: 'drv-14', name: 'Naveen Kumar', phone: '+91 98451 60714', languages: ['ta', 'kn', 'hi'], status: 'available', hoursDrivenToday: 1.0, homeCity: 'Salem', city: 'Salem', truckId: null },
    { id: 'drv-15', name: 'Rajesh Patil', phone: '+91 98451 70815', languages: ['mr', 'hi', 'kn'], status: 'off_duty', hoursDrivenToday: 9.2, homeCity: 'Bengaluru', city: 'Bengaluru', truckId: null },
    { id: 'drv-16', name: 'Balaji S', phone: '+91 98451 80916', languages: ['ta', 'kn', 'en'], status: 'on_trip', hoursDrivenToday: 3.5, homeCity: 'Coimbatore', city: 'Coimbatore', truckId: 'trk-9' },
  ];

  return raw.map((d) => {
    const cityNode = getCityByNameOrId(d.city);
    const lat = cityNode?.lat ?? 12.9716;
    const lng = cityNode?.lng ?? 77.5946;
    const svg = projectLatLngToSvg(lat, lng);
    return {
      id: d.id,
      name: d.name,
      phone: d.phone,
      languages: d.languages,
      status: d.status,
      hoursDrivenToday: d.hoursDrivenToday,
      homeCity: d.homeCity,
      location: {
        lat,
        lng,
        x: svg.x,
        y: svg.y,
        city: d.city,
      },
      truckId: d.truckId,
    };
  });
}

export function createSeedTrucks(): Truck[] {
  const nowIso = new Date().toISOString();

  const specs: Array<{
    id: string;
    number: string;
    type: string;
    capacityTons: number;
    status: TruckStatus;
    driverId: string | null;
    corridorId: string;
    origin: string;
    destination: string;
    cargo: string;
    etaMinutes: number;
    progress: number;
    direction: 1 | -1;
  }> = [
    { id: 'trk-1', number: 'KA01AB1234', type: '14T Container', capacityTons: 14, status: 'moving', driverId: 'drv-1', corridorId: 'BLR-TMK', origin: 'Bengaluru', destination: 'Tumakuru', cargo: 'Auto Components', etaMinutes: 48, progress: 0.62, direction: 1 },
    { id: 'trk-2', number: 'TS09LM7741', type: '20T Reefer', capacityTons: 20, status: 'moving', driverId: 'drv-3', corridorId: 'BLR-HYD', origin: 'Bengaluru', destination: 'Hyderabad', cargo: 'Pharma Cold-Chain', etaMinutes: 265, progress: 0.44, direction: 1 },
    { id: 'trk-3', number: 'KA09CD4821', type: '10T Eicher', capacityTons: 10, status: 'moving', driverId: 'drv-4', corridorId: 'BLR-MYS', origin: 'Bengaluru', destination: 'Mysuru', cargo: 'FMCG Retail', etaMinutes: 74, progress: 0.52, direction: 1 },
    { id: 'trk-4', number: 'TN24JK5582', type: '16T Open Body', capacityTons: 16, status: 'moving', driverId: 'drv-6', corridorId: 'HSR-SLM', origin: 'Hosur', destination: 'Salem', cargo: 'Steel Fasteners', etaMinutes: 95, progress: 0.35, direction: 1 },
    { id: 'trk-5', number: 'KA02EF9012', type: '18T Container', capacityTons: 18, status: 'delayed', driverId: 'drv-8', corridorId: 'HSR-CHN', origin: 'Hosur', destination: 'Chennai', cargo: 'EV Battery Packs', etaMinutes: 215, progress: 0.56, direction: 1 },
    { id: 'trk-6', number: 'KA04GH3310', type: '14T Closed', capacityTons: 14, status: 'moving', driverId: 'drv-10', corridorId: 'BLR-HYD', origin: 'Hyderabad', destination: 'Bengaluru', cargo: 'E-Commerce Parcels', etaMinutes: 190, progress: 0.72, direction: -1 },
    { id: 'trk-7', number: 'KA51MN2104', type: '12T Canter', capacityTons: 12, status: 'moving', driverId: 'drv-11', corridorId: 'BLR-HSR', origin: 'Bengaluru', destination: 'Hosur', cargo: 'Fresh Dairy', etaMinutes: 28, progress: 0.48, direction: 1 },
    { id: 'trk-8', number: 'KA01PQ6619', type: '16T Container', capacityTons: 16, status: 'moving', driverId: 'drv-13', corridorId: 'TMK-HYD', origin: 'Tumakuru', destination: 'Hyderabad', cargo: 'Solar Inverters', etaMinutes: 310, progress: 0.25, direction: 1 },
    { id: 'trk-9', number: 'TN37RS4410', type: '14T Closed', capacityTons: 14, status: 'moving', driverId: 'drv-16', corridorId: 'SLM-CBE', origin: 'Salem', destination: 'Coimbatore', cargo: 'Cotton Yarn', etaMinutes: 105, progress: 0.41, direction: 1 },
    { id: 'trk-10', number: 'KA05TU8823', type: '10T Tipper', capacityTons: 10, status: 'idle', driverId: null, corridorId: 'BLR-CHN', origin: 'Bengaluru', destination: 'Chennai', cargo: 'Awaiting Dispatch', etaMinutes: 0, progress: 0.04, direction: 1 },
    { id: 'trk-11', number: 'KA03VW1190', type: '18T Reefer', capacityTons: 18, status: 'moving', driverId: 'drv-1', corridorId: 'BLR-CHN', origin: 'Bengaluru', destination: 'Chennai', cargo: 'Fresh Produce', etaMinutes: 185, progress: 0.31, direction: 1 },
    { id: 'trk-12', number: 'KA53XY4502', type: '14T Container', capacityTons: 14, status: 'moving', driverId: 'drv-4', corridorId: 'MYS-CBE', origin: 'Mysuru', destination: 'Coimbatore', cargo: 'Roasted Coffee', etaMinutes: 132, progress: 0.37, direction: 1 },
    { id: 'trk-13', number: 'TN09ZA7731', type: '20T Trailer', capacityTons: 20, status: 'delayed', driverId: 'drv-6', corridorId: 'BLR-CHN', origin: 'Chennai', destination: 'Bengaluru', cargo: 'Port Machinery', etaMinutes: 245, progress: 0.68, direction: -1 },
    { id: 'trk-14', number: 'KA01BC3098', type: '12T Eicher', capacityTons: 12, status: 'moving', driverId: 'drv-10', corridorId: 'BLR-TMK', origin: 'Tumakuru', destination: 'Bengaluru', cargo: 'Precision Castings', etaMinutes: 35, progress: 0.41, direction: -1 },
    { id: 'trk-15', number: 'TS07DE6214', type: '16T Closed', capacityTons: 16, status: 'moving', driverId: 'drv-3', corridorId: 'TMK-HYD', origin: 'Hyderabad', destination: 'Tumakuru', cargo: 'Agri Seeds', etaMinutes: 280, progress: 0.61, direction: -1 },
    { id: 'trk-16', number: 'KA41FG9915', type: '10T Canter', capacityTons: 10, status: 'idle', driverId: null, corridorId: 'BLR-MYS', origin: 'Mysuru', destination: 'Bengaluru', cargo: 'Loading at Depot', etaMinutes: 0, progress: 0.92, direction: -1 },
    { id: 'trk-17', number: 'KA02HI2847', type: '14T Container', capacityTons: 14, status: 'moving', driverId: 'drv-11', corridorId: 'HSR-CHN', origin: 'Chennai', destination: 'Hosur', cargo: 'Electronics', etaMinutes: 170, progress: 0.24, direction: -1 },
    { id: 'trk-18', number: 'TN24KL5190', type: '16T Open Body', capacityTons: 16, status: 'moving', driverId: 'drv-16', corridorId: 'HSR-SLM', origin: 'Salem', destination: 'Hosur', cargo: 'Aluminium Sheets', etaMinutes: 82, progress: 0.78, direction: -1 },
    { id: 'trk-19', number: 'KA04MN8371', type: '18T Container', capacityTons: 18, status: 'moving', driverId: 'drv-8', corridorId: 'BLR-HYD', origin: 'Bengaluru', destination: 'Hyderabad', cargo: 'Consumer Goods', etaMinutes: 225, progress: 0.16, direction: 1 },
    { id: 'trk-20', number: 'KA09OP1462', type: '12T Closed', capacityTons: 12, status: 'moving', driverId: 'drv-13', corridorId: 'BLR-MYS', origin: 'Mysuru', destination: 'Bengaluru', cargo: 'Silk Textiles', etaMinutes: 64, progress: 0.22, direction: -1 },
    { id: 'trk-21', number: 'TN38QR6028', type: '14T Reefer', capacityTons: 14, status: 'moving', driverId: 'drv-16', corridorId: 'SLM-CBE', origin: 'Coimbatore', destination: 'Salem', cargo: 'Frozen Foods', etaMinutes: 76, progress: 0.68, direction: -1 },
    { id: 'trk-22', number: 'KA50ST3940', type: '16T Container', capacityTons: 16, status: 'idle', driverId: null, corridorId: 'BLR-HSR', origin: 'Hosur', destination: 'Bengaluru', cargo: 'Unloading Bay 3', etaMinutes: 0, progress: 0.88, direction: -1 },
    { id: 'trk-23', number: 'TS08UV7153', type: '20T Trailer', capacityTons: 20, status: 'moving', driverId: 'drv-3', corridorId: 'BLR-HYD', origin: 'Hyderabad', destination: 'Bengaluru', cargo: 'Steel Coils', etaMinutes: 140, progress: 0.84, direction: -1 },
    { id: 'trk-24', number: 'KA01WX9501', type: '14T Container', capacityTons: 14, status: 'moving', driverId: 'drv-1', corridorId: 'MYS-CBE', origin: 'Coimbatore', destination: 'Mysuru', cargo: 'Spares & Pumps', etaMinutes: 118, progress: 0.74, direction: -1 },
  ];

  return specs.map((s) => {
    const pos = interpolateCorridor(s.corridorId, s.progress, s.direction);
    return {
      id: s.id,
      number: s.number,
      type: s.type,
      capacityTons: s.capacityTons,
      status: s.status,
      driverId: s.driverId,
      trip: {
        id: `trip-${s.id}`,
        origin: s.origin,
        destination: s.destination,
        routeCorridorId: s.corridorId,
        cargo: s.cargo,
        etaMinutes: s.etaMinutes,
        progress: s.progress,
        direction: s.direction,
      },
      position: {
        lat: pos.lat,
        lng: pos.lng,
        x: pos.x,
        y: pos.y,
        headingDeg: pos.headingDeg,
        trail: [{ lat: pos.lat, lng: pos.lng, x: pos.x, y: pos.y }],
      },
      lastUpdated: nowIso,
    };
  });
}

function geoAt(lat: number, lng: number) {
  const svg = projectLatLngToSvg(lat, lng);
  return { lat, lng, x: svg.x, y: svg.y };
}

export function createSeedIncidents(): Incident[] {
  const now = Date.now();
  const minsAgo = (m: number) => new Date(now - m * 60_000).toISOString();

  return [
    {
      id: 'inc-seed-1',
      incidentNumber: 1,
      truckId: 'trk-5',
      truckNumber: 'KA02EF9012',
      driverId: 'drv-8',
      driverName: 'Anand Sharma',
      language: 'hi',
      transcript: 'Sir Vellore toll plaza par bahut bada jam laga hai, 45 minute se gaadi ruki hai.',
      location: 'Chennai Corridor (NH48)',
      locationCoords: geoAt(12.9165, 79.1325),
      issue_type: 'delay',
      urgency: 'medium',
      summary_english: 'KA02EF9012 carrying EV Battery Packs delayed at NH48 toll queue near Vellore.',
      needs_human: false,
      confidence: 0.91,
      status: 'open',
      createdAt: minsAgo(22),
      tripSummary: 'Hosur -> Chennai · EV Battery Packs',
      suggestedSteps: [
        'Notify Chennai receiving bay of +45m ETA shift',
        'Keep driver on NH48 unless jam exceeds 60m',
      ],
    },
    {
      id: 'inc-seed-2',
      incidentNumber: 2,
      truckId: 'trk-13',
      truckNumber: 'TN09ZA7731',
      driverId: 'drv-6',
      driverName: 'Karthik Raj',
      language: 'ta',
      transcript: 'ஸ்ரீபெரும்புதூர் அருகே கனமழை, NH48 சாலையில் போக்குவரத்து மெதுவாக உள்ளது.',
      location: 'Chennai Corridor (NH48)',
      locationCoords: geoAt(12.966, 79.946),
      issue_type: 'delay',
      urgency: 'medium',
      summary_english: 'TN09ZA7731 (Port Machinery) facing weather slowdown near Sriperumbudur.',
      needs_human: false,
      confidence: 0.89,
      status: 'open',
      createdAt: minsAgo(38),
      tripSummary: 'Chennai -> Bengaluru · Port Machinery',
      suggestedSteps: [
        'Log weather delay for consignee SLA record',
        'Monitor corridor speed on next 15m checkpoint',
      ],
    },
    {
      id: 'inc-seed-3',
      incidentNumber: 3,
      truckId: 'trk-2',
      truckNumber: 'TS09LM7741',
      driverId: 'drv-3',
      driverName: 'Mahesh Reddy',
      language: 'te',
      transcript: 'తుమకూరు హైవే దగ్గర డ్రైవర్ షిఫ్ట్ పూర్తయింది, ప్రత్యామ్నాయ డ్రైవర్ కావాలి.',
      location: 'Tumakuru (NH48)',
      locationCoords: geoAt(13.3379, 77.1173),
      issue_type: 'driver_unavailable',
      urgency: 'high',
      summary_english: 'TS09LM7741 (Pharma Cold-Chain) requires relief driver swap near Tumakuru NH48.',
      needs_human: false,
      confidence: 0.9,
      status: 'replacement_pending',
      createdAt: minsAgo(16),
      tripSummary: 'Bengaluru -> Hyderabad · Pharma Cold-Chain',
      suggestedSteps: [
        'Approve top ranked relief driver near Tumakuru',
        'Verify cold-chain reefer temperature at handoff',
      ],
    },
    {
      id: 'inc-seed-4',
      incidentNumber: 4,
      truckId: 'trk-1',
      truckNumber: 'KA01AB1234',
      driverId: 'drv-1',
      driverName: 'Ramesh Kumar',
      language: 'kn',
      transcript: 'ನೆಲಮಂಗಲ ಟೋಲ್ ಹತ್ತಿರ ಟೈರ್ ಪ್ರೆಶರ್ ಕಡಿಮೆ ಇತ್ತು, ಈಗ ಸರಿ ಮಾಡಿದ್ದೇನೆ.',
      location: 'Tumakuru (NH48)',
      locationCoords: geoAt(13.0998, 77.3941),
      issue_type: 'breakdown',
      urgency: 'medium',
      summary_english: 'KA01AB1234 reported low tyre pressure near Nelamangala; inflated and resumed.',
      needs_human: false,
      confidence: 0.86,
      status: 'resolved',
      createdAt: minsAgo(210),
      resolvedAt: minsAgo(192),
      tripSummary: 'Bengaluru -> Tumakuru · Auto Components',
      suggestedSteps: ['Schedule full tyre inspection on return to Bengaluru hub'],
    },
    {
      id: 'inc-seed-5',
      incidentNumber: 5,
      truckId: 'trk-7',
      truckNumber: 'KA51MN2104',
      driverId: 'drv-11',
      driverName: 'Santosh Naik',
      language: 'kn',
      transcript: 'ಬೊಮ್ಮಸಂದ್ರದಲ್ಲಿ 2 ಬಾಕ್ಸ್ ಕಾಣೆಯಾಗಿದೆ ಅಂತ ಲೋಡರ್ ಹೇಳಿದ್ರು, ಚೆಕ್ ಮಾಡಿ ಸಿಕ್ಕಿತು.',
      location: 'Bengaluru Hub',
      locationCoords: geoAt(12.9716, 77.5946),
      issue_type: 'missing_goods',
      urgency: 'high',
      summary_english: 'KA51MN2104 reported 2 crates misrouted at Bommasandra dock; located and loaded.',
      needs_human: false,
      confidence: 0.84,
      status: 'resolved',
      createdAt: minsAgo(310),
      resolvedAt: minsAgo(290),
      tripSummary: 'Bengaluru -> Hosur · Fresh Dairy',
      suggestedSteps: ['Verify dock tally sheet before departure'],
    },
    {
      id: 'inc-seed-6',
      incidentNumber: 6,
      truckId: 'trk-9',
      truckNumber: 'TN37RS4410',
      driverId: 'drv-16',
      driverName: 'Balaji S',
      language: 'en',
      transcript: 'Driver relief requested at Salem depot for TN37RS4410 after 8 hour shift.',
      location: 'Salem (NH44)',
      locationCoords: geoAt(11.6643, 78.146),
      issue_type: 'driver_unavailable',
      urgency: 'high',
      summary_english: 'Shift relief requested at Salem for TN37RS4410; replacement Naveen Kumar assigned.',
      needs_human: false,
      confidence: 0.92,
      status: 'resolved',
      assignedReplacementDriverId: 'drv-14',
      assignedReplacementDriverName: 'Naveen Kumar',
      createdAt: minsAgo(420),
      resolvedAt: minsAgo(402),
      tripSummary: 'Salem -> Coimbatore · Cotton Yarn',
      suggestedSteps: ['Relief completed at Salem staging bay'],
    },
    {
      id: 'inc-seed-7',
      incidentNumber: 7,
      truckId: 'trk-14',
      truckNumber: 'KA01BC3098',
      driverId: 'drv-10',
      driverName: 'Ravi Teja',
      language: 'hi',
      transcript: 'Tumakuru bypass par radiator garam ho raha tha, coolant bhar diya hai.',
      location: 'Tumakuru (NH48)',
      locationCoords: geoAt(13.3379, 77.1173),
      issue_type: 'breakdown',
      urgency: 'high',
      summary_english: 'KA01BC3098 had radiator overheating at Tumakuru bypass; coolant topped up.',
      needs_human: false,
      confidence: 0.87,
      status: 'resolved',
      createdAt: minsAgo(540),
      resolvedAt: minsAgo(518),
      tripSummary: 'Tumakuru -> Bengaluru · Precision Castings',
      suggestedSteps: ['Send truck for workshop hose pressure test'],
    },
    {
      id: 'inc-seed-8',
      incidentNumber: 8,
      truckId: 'trk-3',
      truckNumber: 'KA09CD4821',
      driverId: 'drv-4',
      driverName: 'Venkatesh Nair',
      language: 'kn',
      transcript: 'ಮಂಡ್ಯ ಹತ್ತಿರ ಹೆದ್ದಾರಿಯಲ್ಲಿ ಮಳೆ ಮತ್ತು ಟ್ರಾಫಿಕ್ ಇತ್ತು, 20 ನಿಮಿಷ ತಡವಾಗಿದೆ.',
      location: 'Mysuru (NH275)',
      locationCoords: geoAt(12.5218, 76.8951),
      issue_type: 'delay',
      urgency: 'low',
      summary_english: 'KA09CD4821 slowed 20 mins by rain near Mandya on NH275.',
      needs_human: false,
      confidence: 0.85,
      status: 'resolved',
      createdAt: minsAgo(680),
      resolvedAt: minsAgo(662),
      tripSummary: 'Bengaluru -> Mysuru · FMCG Retail',
      suggestedSteps: ['No action required; back on schedule'],
    },
  ];
}

export function classifyDocumentExpiry(
  expiryIso: string,
  nowMs = Date.now()
): { daysRemaining: number; status: DocumentStatus } {
  const diffDays = Math.ceil((new Date(expiryIso).getTime() - nowMs) / 86_400_000);
  if (diffDays < 0) return { daysRemaining: diffDays, status: 'expired' };
  if (diffDays <= 30) return { daysRemaining: diffDays, status: 'expiring_soon' };
  return { daysRemaining: diffDays, status: 'valid' };
}

export function createSeedDocuments(
  drivers: Driver[],
  trucks: Truck[],
  nowMs = Date.now()
): FleetDocument[] {
  const dayOffsetIso = (days: number) => {
    const d = new Date(nowMs + days * 86_400_000);
    return d.toISOString().slice(0, 10);
  };

  const docs: FleetDocument[] = [];
  const makeDoc = (params: {
    id: string;
    ownerType: 'driver' | 'truck';
    ownerId: string;
    ownerName: string;
    truckId?: string;
    truckNumber?: string;
    driverId?: string;
    driverName?: string;
    docType: DocumentType;
    docNumber: string;
    daysFromNow: number;
  }): FleetDocument => {
    const expiryDate = dayOffsetIso(params.daysFromNow);
    const { daysRemaining, status } = classifyDocumentExpiry(expiryDate, nowMs);
    return {
      id: params.id,
      ownerType: params.ownerType,
      ownerId: params.ownerId,
      ownerName: params.ownerName,
      truckId: params.truckId,
      truckNumber: params.truckNumber,
      driverId: params.driverId,
      driverName: params.driverName,
      docType: params.docType,
      docNumber: params.docNumber,
      expiryDate,
      daysRemaining,
      status,
    };
  };

  // Driver licences + assigned truck documents with realistic mix of valid, expiring_soon, expired
  const driverOffsets = [210, 18, 145, -5, 95, 27, 160, 11, 240, 82, 310, 19, 130, 64, -14, 175];
  drivers.forEach((drv, i) => {
    const truck = drv.truckId ? trucks.find((t) => t.id === drv.truckId) : undefined;
    docs.push(
      makeDoc({
        id: `doc-dl-${drv.id}`,
        ownerType: 'driver',
        ownerId: drv.id,
        ownerName: drv.name,
        driverId: drv.id,
        driverName: drv.name,
        truckId: truck?.id,
        truckNumber: truck?.number,
        docType: 'driving_licence',
        docNumber: `KA01-2019-00${120 + i}`,
        daysFromNow: driverOffsets[i % driverOffsets.length],
      })
    );
  });

  // Key truck documents for first 12 active trucks (RC, Insurance, Permit, Fitness, PUC)
  const truckDocProfiles: Array<{
    docType: DocumentType;
    prefix: string;
    offsets: number[];
  }> = [
    { docType: 'permit', prefix: 'NP-KA', offsets: [22, 140, 8, 280, -3, 190, 29, 85, 220, 16, 110, 340] },
    { docType: 'insurance', prefix: 'INS', offsets: [14, 95, 210, 25, 165, -9, 68, 140, 19, 250, 77, 188] },
    { docType: 'fitness_certificate', prefix: 'FC', offsets: [120, 21, 185, 62, 11, 240, 90, -2, 150, 48, 27, 195] },
    { docType: 'puc', prefix: 'PUC', offsets: [55, 12, 88, 15, 74, 41, -7, 92, 64, 24, 105, 83] },
    { docType: 'rc', prefix: 'RC', offsets: [620, 540, 480, 710, 390, 820, 430, 510, 660, 590, 445, 730] },
  ];

  trucks.slice(0, 12).forEach((trk, idx) => {
    const drv = trk.driverId ? drivers.find((d) => d.id === trk.driverId) : undefined;
    truckDocProfiles.forEach((profile) => {
      docs.push(
        makeDoc({
          id: `doc-${profile.docType}-${trk.id}`,
          ownerType: 'truck',
          ownerId: trk.id,
          ownerName: trk.number,
          truckId: trk.id,
          truckNumber: trk.number,
          driverId: drv?.id,
          driverName: drv?.name,
          docType: profile.docType,
          docNumber: `${profile.prefix}-${trk.number.slice(-4)}-${10 + idx}`,
          daysFromNow: profile.offsets[idx % profile.offsets.length],
        })
      );
    });
  });

  return docs;
}

export function createSeedTripLogs(
  trucks: Truck[],
  drivers: Driver[],
  nowMs = Date.now()
): TripReport[] {
  const hrsAgo = (h: number) => new Date(nowMs - h * 3_600_000).toISOString();
  const pick = (trkId: string) => {
    const t = trucks.find((x) => x.id === trkId) ?? trucks[0];
    const d = t.driverId ? drivers.find((x) => x.id === t.driverId) : drivers[0];
    return { t, d };
  };

  const a = pick('trk-1');
  const b = pick('trk-3');
  const c = pick('trk-4');
  const d = pick('trk-6');
  const e = pick('trk-7');
  const f = pick('trk-9');

  return [
    {
      id: 'triplog-seed-1',
      tripId: 'trip-prev-trk-1',
      truckId: a.t.id,
      truckNumber: a.t.number,
      driverId: a.d?.id ?? 'drv-1',
      driverName: a.d?.name ?? 'Ramesh Kumar',
      routeLabel: 'Bengaluru → Tumakuru',
      cargo: 'Auto Components',
      status: 'completed',
      damaged_items: { count: 0, note: 'None' },
      shortage: { count: 0, note: 'None' },
      fuel_litres: 68,
      odometer_km: 48210,
      delay_minutes: 0,
      notes: 'Clean unloading at Tumakuru industrial bay.',
      transcript: 'Trip complete, zero damage, 68 litres diesel filled.',
      language: 'en',
      confidence: 0.94,
      needs_clarification: false,
      readback_text: 'I understood: Trip complete, 0 items damaged, 68 litres fuel. Correct?',
      parser_source: 'rules',
      createdAt: hrsAgo(14),
    },
    {
      id: 'triplog-seed-2',
      tripId: 'trip-prev-trk-3',
      truckId: b.t.id,
      truckNumber: b.t.number,
      driverId: b.d?.id ?? 'drv-4',
      driverName: b.d?.name ?? 'Venkatesh Nair',
      routeLabel: 'Bengaluru → Mysuru',
      cargo: 'FMCG Retail',
      status: 'completed',
      damaged_items: { count: 2, note: '2 outer cartons dented in rain' },
      shortage: { count: 0, note: 'None' },
      fuel_litres: 54,
      odometer_km: 61940,
      delay_minutes: 20,
      notes: '20 mins slow traffic near Mandya.',
      transcript: 'ಮೈಸೂರು ಟ್ರಿಪ್ ಮುಗಿದಿದೆ, ಎರಡು ಬಾಕ್ಸ್ ಹಾನಿ ಆಗಿದೆ, 54 ಲೀಟರ್ ಡೀಸೆಲ್.',
      language: 'kn',
      confidence: 0.91,
      needs_clarification: false,
      readback_text: 'ನಾನು ಅರ್ಥಮಾಡಿಕೊಂಡಿದ್ದು: ಟ್ರಿಪ್ ಪೂರ್ಣಗೊಂಡಿದೆ, 2 ಬಾಕ್ಸ್ ಹಾನಿ, 54 ಲೀಟರ್ ಇಂಧನ. ಸರಿಯೇ?',
      parser_source: 'rules',
      createdAt: hrsAgo(18),
    },
    {
      id: 'triplog-seed-3',
      tripId: 'trip-prev-trk-4',
      truckId: c.t.id,
      truckNumber: c.t.number,
      driverId: c.d?.id ?? 'drv-6',
      driverName: c.d?.name ?? 'Karthik Raj',
      routeLabel: 'Hosur → Salem',
      cargo: 'Steel Fasteners',
      status: 'completed',
      damaged_items: { count: 0, note: 'None' },
      shortage: { count: 0, note: 'None' },
      fuel_litres: 72,
      odometer_km: 83420,
      delay_minutes: 0,
      notes: 'Arrived on time at Salem SIDCO yard.',
      transcript: 'Trip complete at Salem, 72 litres fuel, no shortage.',
      language: 'en',
      confidence: 0.95,
      needs_clarification: false,
      readback_text: 'I understood: Trip complete, 0 items damaged, 72 litres fuel. Correct?',
      parser_source: 'rules',
      createdAt: hrsAgo(22),
    },
    {
      id: 'triplog-seed-4',
      tripId: 'trip-prev-trk-6',
      truckId: d.t.id,
      truckNumber: d.t.number,
      driverId: d.d?.id ?? 'drv-10',
      driverName: d.d?.name ?? 'Ravi Teja',
      routeLabel: 'Hyderabad → Bengaluru',
      cargo: 'E-Commerce Parcels',
      status: 'completed',
      damaged_items: { count: 0, note: 'None' },
      shortage: { count: 1, note: '1 parcel short-landed at hub scan' },
      fuel_litres: 145,
      odometer_km: 109350,
      delay_minutes: 15,
      notes: 'POD signed by hub supervisor.',
      transcript: 'ट्रिप पूरी हुई, 145 लीटर डीजल, एक बॉक्स कम मिला।',
      language: 'hi',
      confidence: 0.9,
      needs_clarification: false,
      readback_text: 'मैंने समझा: ट्रिप पूरी हुई, 1 बॉक्स कम, 145 लीटर ईंधन। क्या यह सही है?',
      parser_source: 'rules',
      createdAt: hrsAgo(26),
    },
    {
      id: 'triplog-seed-5',
      tripId: 'trip-prev-trk-7',
      truckId: e.t.id,
      truckNumber: e.t.number,
      driverId: e.d?.id ?? 'drv-11',
      driverName: e.d?.name ?? 'Santosh Naik',
      routeLabel: 'Bengaluru → Hosur',
      cargo: 'Fresh Dairy',
      status: 'completed',
      damaged_items: { count: 0, note: 'None' },
      shortage: { count: 0, note: 'None' },
      fuel_litres: 32,
      odometer_km: 52180,
      delay_minutes: 0,
      notes: 'Chiller intact at 4C.',
      transcript: 'Trip complete Hosur dairy depot, 32 litres diesel.',
      language: 'en',
      confidence: 0.94,
      needs_clarification: false,
      readback_text: 'I understood: Trip complete, 0 items damaged, 32 litres fuel. Correct?',
      parser_source: 'rules',
      createdAt: hrsAgo(29),
    },
    {
      id: 'triplog-seed-6',
      tripId: 'trip-prev-trk-9',
      truckId: f.t.id,
      truckNumber: f.t.number,
      driverId: f.d?.id ?? 'drv-16',
      driverName: f.d?.name ?? 'Balaji S',
      routeLabel: 'Salem → Coimbatore',
      cargo: 'Cotton Yarn',
      status: 'completed',
      damaged_items: { count: 0, note: 'None' },
      shortage: { count: 0, note: 'None' },
      fuel_litres: 64,
      odometer_km: 74110,
      delay_minutes: 0,
      notes: 'Delivered to Tiruppur-Coimbatore mill.',
      transcript: 'Coimbatore trip complete, 64 litres fuel.',
      language: 'en',
      confidence: 0.93,
      needs_clarification: false,
      readback_text: 'I understood: Trip complete, 0 items damaged, 64 litres fuel. Correct?',
      parser_source: 'rules',
      createdAt: hrsAgo(33),
    },
  ];
}
