import { NearbyPlace, PlaceCategory } from '../../shared/types.js';
import { CORRIDORS } from './corridors.js';

interface CorridorSeedBlueprint {
  corridorId: string;
  highway: string;
  anchorLabel: string;
  fuelNames: string[];
  hotelNames: string[];
  hospitalNames: string[];
  parkingNames: string[];
}

const CORRIDOR_BLUEPRINTS: CorridorSeedBlueprint[] = [
  {
    corridorId: 'BLR-TMK',
    highway: 'NH48',
    anchorLabel: 'Bengaluru–Tumakuru NH48',
    fuelNames: [
      'IOCL Peenya Highway Bunk',
      'HPCL Nelamangala Diesel Point',
      'BPCL Dobbaspet Fleet Station',
      'Shell Truck Fuel Hub Nelamangala',
      'IOCL Kyathsandra Service Station',
      'Nayara Energy Tumakuru Bypass',
      'HPCL Kora Truck Plaza',
      'BPCL Peenya 2nd Stage Pump',
      'IOCL Sira Gate Fuel Depot',
    ],
    hotelNames: [
      'Kamat Upachar Dobbaspet',
      'Highway Taj Dhaba Nelamangala',
      'Sri Lakshmi Narsimha Highway Hotel',
      'Nandi Grand Pure Veg NH48',
      'Tumakuru Truckers Canteen',
      'Pavitra Idli & Meals Stop',
      'Ananda Bhavan NH48 Plaza',
    ],
    hospitalNames: [
      'Siddhartha Medical College Hospital',
      'Nelamangala Govt General Hospital',
      'Sapthagiri Super Speciality Peenya',
      'Tumakuru District Highway Trauma Care',
      'Vijaya Trauma & Ortho Clinic',
      'Sri Devi Emergency Care NH48',
    ],
    parkingNames: [
      'Nelamangala Truck Bay & Rest Stop',
      'Dobbaspet HGV Lay-by Parking',
      'Tumakuru Transport Nagar Yard',
    ],
  },
  {
    corridorId: 'BLR-MYS',
    highway: 'NH275',
    anchorLabel: 'Bengaluru–Mysuru NH275',
    fuelNames: [
      'IOCL Kengeri Express Bunk',
      'BPCL Bidadi Industrial Pump',
      'HPCL Ramanagara Highway Fuel',
      'Shell Channapatna Service Plaza',
      'IOCL Maddur Bypass Fuel Point',
      'Nayara Energy Mandya Fleet Pump',
      'HPCL Srirangapatna Diesel Hub',
      'BPCL Columbia Ring Road Mysuru',
      'IOCL Mysuru Transport Bunk',
    ],
    hotelNames: [
      'Kamat Lokaruchi Ramanagara',
      'Maddur Tiffanys Highway Stop',
      'Adigas Express Channapatna',
      'Mandya Highway Family Dhaba',
      'Vaishali Highway Inn Srirangapatna',
      'Mysuru Ring Road Bhojanalaya',
      'Bidadi Thatte Idli Plaza',
    ],
    hospitalNames: [
      'Rajarajeshwari Medical Hospital Kengeri',
      'Ramanagara District Trauma Center',
      'MIMS Mandya Institute of Medical Sciences',
      'Columbia Asia / Manipal Hospital Mysuru',
      'Apollo BGS Emergency Mysuru',
      'Channapatna Taluk Highway Clinic',
    ],
    parkingNames: [
      'Bidadi Freight Lay-by',
      'Mandya Highway Truck Rest Area',
    ],
  },
  {
    corridorId: 'BLR-HSR',
    highway: 'NH44',
    anchorLabel: 'Bengaluru–Hosur NH44',
    fuelNames: [
      'IOCL Silk Board Fleet Station',
      'HPCL Bommanahalli Highway Bunk',
      'BPCL Electronic City Phase 2 Pump',
      'Shell Attibele Border Fuel Plaza',
      'IOCL Hosur SIPCOT Diesel Point',
      'Nayara Energy Chandapura Pump',
      'HPCL Attibele Toll Fuel Hub',
      'BPCL Jigani Link Road Station',
      'IOCL Bommasandra Heavy Fleet Bunk',
    ],
    hotelNames: [
      'A2B Adyar Ananda Bhavan Attibele',
      'Hosur Highway Grand Dhaba',
      'Sri Krishna Bhavan Bommasandra',
      'Vasantha Bhavan Electronic City',
      'Punjabi Highway Tadka Chandapura',
      'SIPCOT Drivers Mess & Tea Stop',
      'Attibele Border 24h Canteen',
    ],
    hospitalNames: [
      'Narayana Health City Bommasandra',
      'Sparsh Hospital Hosur Road',
      'Kauvery Hospital Electronic City',
      'Gunam Super Speciality Hospital Hosur',
      'St. Peters Emergency Care Hosur',
      'Apollo Clinic Electronic City',
    ],
    parkingNames: [
      'Attibele Border HGV Parking Zone',
      'Bommasandra Logistics Rest Bay',
    ],
  },
  {
    corridorId: 'HSR-SLM',
    highway: 'NH44',
    anchorLabel: 'Hosur–Salem NH44',
    fuelNames: [
      'IOCL Krishnagiri Express Pump',
      'HPCL Shoolagiri Fleet Fuel Hub',
      'BPCL Thoppur Ghat Diesel Station',
      'Shell Dharmapuri Highway Plaza',
      'Nayara Energy Karimangalam Bunk',
      'IOCL Omalur Bypass Fleet Pump',
      'HPCL Salem Junction Diesel Point',
      'BPCL Kaveripattinam Truck Station',
      'IOCL Bargur Highway Fuel Stop',
    ],
    hotelNames: [
      'A2B Shoolagiri Highway Food Court',
      'Hotel Saravana Bhavan Krishnagiri',
      'Thoppur Highway Drivers Dhaba',
      'Dharmapuri Annapoorna Meals',
      'Omalur Grand Highway Inn',
      'Sri Murugan Pure Veg NH44',
      'Krishnagiri Toll Tea & Tiffin',
    ],
    hospitalNames: [
      'Govt Medical College Hospital Krishnagiri',
      'Dharmapuri District Trauma Center',
      'Manipal Hospital Salem',
      'Kauvery Hospital Salem',
      'Shanmuga Emergency & Ortho NH44',
      'St. Joseph Highway Clinic Shoolagiri',
    ],
    parkingNames: [
      'Krishnagiri Freight Plaza HGV Bay',
      'Omalur Truck Terminal Parking',
    ],
  },
  {
    corridorId: 'HSR-CHN',
    highway: 'NH48',
    anchorLabel: 'Hosur–Chennai NH48',
    fuelNames: [
      'IOCL Krishnagiri East Bunk',
      'HPCL Ambur Leather Hub Pump',
      'BPCL Vellore Bypass Diesel Hub',
      'Shell Ranipet Highway Plaza',
      'Nayara Energy Walajapet Fuel',
      'IOCL Kanchipuram Fleet Station',
      'HPCL Sriperumbudur Logistics Bunk',
      'BPCL Poonamallee Trunk Fuel',
      'IOCL Pallikonda Toll Station',
    ],
    hotelNames: [
      'Darling Highway Inn Vellore',
      'Ambur Star Highway Briyani & Meals',
      'A2B Sriperumbudur Expressway',
      'Hotel Aryaas Ranipet NH48',
      'Kanchipuram Silk City Dhaba',
      'Poonamallee Fleet Drivers Mess',
      'Vellore Toll 24h Canteen',
    ],
    hospitalNames: [
      'CMC Christian Medical College Vellore',
      'Naruvi Super Speciality Vellore',
      'Saveetha Medical Hospital Sriperumbudur',
      'Ranipet Scudder Memorial Hospital',
      'Kanchipuram Govt Trauma Care',
      'Ambur Emergency Highway Clinic',
    ],
    parkingNames: [
      'Sriperumbudur Industrial HGV Yard',
      'Ranipet Corridor Truck Parking',
    ],
  },
  {
    corridorId: 'BLR-CHN',
    highway: 'NH48 / NH75',
    anchorLabel: 'Bengaluru–Chennai NH75/NH48',
    fuelNames: [
      'IOCL Hoskote Industrial Bunk',
      'HPCL Kolar Highway Diesel Hub',
      'BPCL Mulbagal Express Station',
      'Shell Palamaner Fleet Fuel',
      'Nayara Energy Chittoor Bypass',
      'IOCL Ranipet Junction Pump',
      'HPCL Kanchipuram Highway Station',
      'BPCL Sriperumbudur Truck Bunk',
      'IOCL Maduravoyal Chennai Gate',
    ],
    hotelNames: [
      'Woodys Highway Stop Kolar',
      'Mulbagal Dosa & Highway Inn',
      'Chittoor Grand Family Dhaba',
      'Palamaner Ghats Tea & Meals',
      'Hoskote Fleet Plaza Kitchen',
      'A2B Arcot Bypass Stop',
      'Vellore Gate 24h Highway Canteen',
    ],
    hospitalNames: [
      'MVJ Medical College Hospital Hoskote',
      'RL Jalappa Hospital Kolar',
      'Chittoor Govt District Hospital',
      'CMC Ranipet Campus Trauma Unit',
      'Apollo Speciality Sriperumbudur',
      'Mulbagal Highway Emergency Clinic',
    ],
    parkingNames: [
      'Hoskote Freight Corridor Yard',
      'Chittoor Bypass HGV Parking',
    ],
  },
  {
    corridorId: 'BLR-HYD',
    highway: 'NH44',
    anchorLabel: 'Bengaluru–Hyderabad NH44',
    fuelNames: [
      'IOCL Devanahalli Airport Corridor Bunk',
      'HPCL Chikkaballapur Diesel Hub',
      'BPCL Bagepalli Border Station',
      'Shell Anantapur Expressway Pump',
      'Nayara Energy Gooty Fleet Bunk',
      'IOCL Kurnool Bypass Heavy Fuel',
      'HPCL Jadcherla Logistics Hub',
      'BPCL Shamshabad Freight Pump',
      'IOCL Penukonda Kia Corridor Bunk',
    ],
    hotelNames: [
      'Nandi Upachar Devanahalli',
      'Chikkaballapur Highway Plaza',
      'Blue Moon Highway Dhaba Anantapur',
      'Kurnool Royal Fleet Restaurant',
      'Jadcherla Express Truckers Dhaba',
      'Highway Bawarchi Shamshabad',
      'Bagepalli Toll 24h Tea & Tiffin',
    ],
    hospitalNames: [
      'Akash Medical Hospital Devanahalli',
      'RDT Hospital Bathalapalli Anantapur',
      'Kurnool Govt General Trauma Hospital',
      'KIMS Saveera Hospital Anantapur',
      'SVS Medical Hospital Jadcherla',
      'Apollo DRDO Shamshabad Corridor',
    ],
    parkingNames: [
      'Devanahalli Logistics Rest Bay',
      'Kurnool NH44 HGV Lay-by',
      'Shamshabad Outer Ring Truck Yard',
    ],
  },
  {
    corridorId: 'TMK-HYD',
    highway: 'NH44 / NH150',
    anchorLabel: 'Tumakuru–Hyderabad NH150/NH44',
    fuelNames: [
      'IOCL Sira Highway Fuel Point',
      'HPCL Hiriyur Express Diesel',
      'BPCL Chitradurga Bypass Bunk',
      'Nayara Energy Challakere Fleet',
      'IOCL Ballari Mining Corridor Pump',
      'HPCL Raichur Highway Diesel Hub',
      'BPCL Mahbubnagar Fleet Bunk',
      'Shell Jadcherla South Junction',
      'IOCL Shadnagar Expressway Station',
    ],
    hotelNames: [
      'Sira Grand Highway Dhaba',
      'Chitradurga Fort Highway Inn',
      'Ballari Royal Truckers Canteen',
      'Raichur Krishna River Dhaba',
      'Mahbubnagar Express Food Plaza',
      'Shadnagar 24h Highway Kitchen',
      'Hiriyur Pure Veg Highway Stop',
    ],
    hospitalNames: [
      'Sira Taluk Emergency Hospital',
      'Basaveshwara Medical Hospital Chitradurga',
      'VIMS Medical College Ballari',
      'RIMS Teaching Hospital Raichur',
      'SVS Emergency Hospital Mahbubnagar',
      'Shadnagar Highway Trauma Clinic',
    ],
    parkingNames: [
      'Chitradurga Freight Parking Yard',
      'Shadnagar HGV Logistics Stop',
    ],
  },
  {
    corridorId: 'SLM-CBE',
    highway: 'NH544',
    anchorLabel: 'Salem–Coimbatore NH544',
    fuelNames: [
      'IOCL Sankagiri Truck Corridor Bunk',
      'HPCL Bhavani Expressway Diesel',
      'BPCL Perundurai SIPCOT Pump',
      'Shell Avinashi Highway Fuel Hub',
      'Nayara Energy Chengapalli Bunk',
      'IOCL Neelambur Bypass Station',
      'HPCL Erode Ring Road Fleet Pump',
      'BPCL Tiruppur Logistics Bunk',
      'IOCL Salem Steel Corridor Pump',
    ],
    hotelNames: [
      'A2B Sankagiri NH544 Plaza',
      'Erode Ambur Highway Briyani',
      'Perundurai Annapoorna Meals',
      'Avinashi Sri Anandhaas Express',
      'Neelambur Drivers Grand Dhaba',
      'Chengapalli 24h Highway Tiffin',
      'Bhavani River View Rest Inn',
    ],
    hospitalNames: [
      'KMCH Kovai Medical Center Coimbatore',
      'IRT Perundurai Medical College',
      'Lotus Eye & Trauma Hospital Erode',
      'Revathi Medical Center Tiruppur',
      'PSG Hospitals Peelamedu Coimbatore',
      'Sankagiri Highway Emergency Care',
    ],
    parkingNames: [
      'Sankagiri Truck Terminal Parking',
      'Perundurai SIPCOT HGV Bay',
    ],
  },
  {
    corridorId: 'MYS-CBE',
    highway: 'NH948',
    anchorLabel: 'Mysuru–Coimbatore NH948',
    fuelNames: [
      'IOCL Nanjangud Industrial Bunk',
      'HPCL Chamarajanagar Fleet Fuel',
      'BPCL Kollegal Highway Diesel',
      'Nayara Energy Bannari Ghat Pump',
      'IOCL Sathyamangalam Express Bunk',
      'HPCL Annur Corridor Fuel Stop',
      'BPCL Saravanampatti Coimbatore',
      'Shell Mettupalayam Road Bunk',
      'IOCL Gundlupet Border Fuel',
    ],
    hotelNames: [
      'Nanjangud Sri Guru Highway Inn',
      'Chamarajanagar Spice Kitchen',
      'Bannari Amman Ghat Tea & Meals',
      'Sathyamangalam Drivers Dhaba',
      'Annur Annapoorna Highway Stop',
      'Coimbatore North Express Canteen',
      'Kollegal Pure Veg Meals Stop',
    ],
    hospitalNames: [
      'JSS Hospital Nanjangud Corridor',
      'Chamarajanagar Institute of Medical Sciences',
      'Sathyamangalam Govt Trauma Unit',
      'Ganga Hospital Mettupalayam Rd Coimbatore',
      'KG Hospital Coimbatore',
      'Annur Highway Emergency Clinic',
    ],
    parkingNames: [
      'Nanjangud Industrial Truck Bay',
      'Sathyamangalam Ghat Rest Parking',
    ],
  },
];

function interpolatePoint(
  waypoints: [number, number][],
  t: number
): { lat: number; lng: number } {
  if (waypoints.length === 0) return { lat: 12.9716, lng: 77.5946 };
  if (waypoints.length === 1) return { lat: waypoints[0][0], lng: waypoints[0][1] };
  const clamped = Math.max(0, Math.min(1, t));
  const scaled = clamped * (waypoints.length - 1);
  const idx = Math.min(waypoints.length - 2, Math.floor(scaled));
  const frac = scaled - idx;
  const [lat1, lng1] = waypoints[idx];
  const [lat2, lng2] = waypoints[idx + 1];
  return {
    lat: Math.round((lat1 + (lat2 - lat1) * frac) * 100000) / 100000,
    lng: Math.round((lng1 + (lng2 - lng1) * frac) * 100000) / 100000,
  };
}

function buildSeededCorridorPlaces(): NearbyPlace[] {
  const out: NearbyPlace[] = [];
  let phoneSeq = 1001;

  for (const bp of CORRIDOR_BLUEPRINTS) {
    const corridor = CORRIDORS.find((c) => c.id === bp.corridorId);
    if (!corridor) continue;

    const addGroup = (
      names: string[],
      category: PlaceCategory,
      latJitter: number,
      lngJitter: number
    ) => {
      names.forEach((name, idx) => {
        const t = (idx + 0.5) / names.length;
        const base = interpolatePoint(corridor.waypoints, t);
        // Deterministic slight lateral offset off highway centerline (~300m–900m)
        const sign = idx % 2 === 0 ? 1 : -1;
        const lat = Math.round((base.lat + sign * latJitter * ((idx % 3) + 1)) * 100000) / 100000;
        const lng = Math.round((base.lng - sign * lngJitter * ((idx % 2) + 1)) * 100000) / 100000;
        const hasPhone = category === 'hospital' || idx % 2 === 0;
        phoneSeq += 17;
        const phone = hasPhone
          ? `+91 80 ${String(4100 + (phoneSeq % 890))} ${String(1000 + (phoneSeq % 8999))}`
          : undefined;

        out.push({
          id: `seed-${bp.corridorId.toLowerCase()}-${category}-${idx + 1}`,
          name,
          category,
          lat,
          lng,
          distanceKm: 0,
          corridorId: bp.corridorId,
          highway: bp.highway,
          address: `${bp.anchorLabel} (${bp.highway})`,
          phone,
          openNow: category === 'fuel' || category === 'hospital' ? true : idx % 4 !== 3,
          openingHoursText:
            category === 'fuel' || category === 'hospital'
              ? 'Open 24/7'
              : idx % 4 !== 3
                ? '06:00–23:30'
                : 'Closed overnight',
        });
      });
    };

    addGroup(bp.fuelNames, 'fuel', 0.004, 0.004);
    addGroup(bp.hotelNames, 'hotel', 0.005, 0.003);
    addGroup(bp.hospitalNames, 'hospital', 0.006, 0.005);
    addGroup(bp.parkingNames, 'parking', 0.004, 0.006);
  }

  return out;
}

export const OFFLINE_CORRIDOR_PLACES: NearbyPlace[] = buildSeededCorridorPlaces();
