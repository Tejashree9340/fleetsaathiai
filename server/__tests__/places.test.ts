import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import express from 'express';
import { CORRIDORS } from '../data/corridors.js';
import { OFFLINE_CORRIDOR_PLACES } from '../data/corridorPlaces.js';
import { createApiRouter } from '../routes/api.js';
import { parseDriverAssistantRules } from '../services/driverAssistant.js';
import { PlacesService } from '../services/placesService.js';
import { FleetStore } from '../store/fleetStore.js';

async function startPlacesTestApp(placesService: PlacesService) {
  const store = new FleetStore({ startLoop: false });
  const app = express();
  app.use(express.json());
  app.use('/api', createApiRouter(store, { placesService }));

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const address = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${address.port}/api`;
  return { store, server, baseUrl };
}

test('Offline corridor sample dataset meets minimum stop counts per corridor', () => {
  for (const corridor of CORRIDORS) {
    const items = OFFLINE_CORRIDOR_PLACES.filter((p) => p.corridorId === corridor.id);
    const fuels = items.filter((p) => p.category === 'fuel');
    const hotels = items.filter((p) => p.category === 'hotel');
    const hospitals = items.filter((p) => p.category === 'hospital');

    assert.ok(
      fuels.length >= 8,
      `${corridor.id} should have >=8 petrol bunks (got ${fuels.length})`
    );
    assert.ok(
      hotels.length >= 6,
      `${corridor.id} should have >=6 hotels/dhabas (got ${hotels.length})`
    );
    assert.ok(
      hospitals.length >= 5,
      `${corridor.id} should have >=5 hospitals (got ${hospitals.length})`
    );
  }
});

test('PlacesService parses Overpass, sorts by distance, caches rounded coords for 10m, and falls back silently on timeout', async () => {
  let fakeNow = 1_700_000_000_000;
  let fetchCalls = 0;

  const mockOverpassPayload = {
    elements: [
      {
        type: 'node',
        id: 101,
        lat: 13.36,
        lon: 77.14,
        tags: {
          name: 'Far Highway Hospital',
          amenity: 'hospital',
          phone: '+91 816 2201111',
          opening_hours: '24/7',
        },
      },
      {
        type: 'node',
        id: 102,
        lat: 13.341,
        lon: 77.12,
        tags: {
          name: 'Near IndianOil Pump',
          amenity: 'fuel',
          opening_hours: '24/7',
        },
      },
      {
        type: 'way',
        id: 201,
        center: { lat: 13.348, lon: 77.125 },
        tags: {
          name: 'Sri Ganesh Highway Dhaba',
          amenity: 'restaurant',
          opening_hours: '06:00-23:30',
        },
      },
    ],
  };

  const placesService = new PlacesService({
    now: () => fakeNow,
    cacheTtlMs: 10 * 60_000,
    timeoutMs: 6000,
    fetchFn: async () => {
      fetchCalls += 1;
      return new Response(JSON.stringify(mockOverpassPayload), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    },
  });

  const { server, baseUrl } = await startPlacesTestApp(placesService);
  try {
    // 1. First request hits mocked Overpass and sorts ascending by distance
    const res1 = await fetch(
      `${baseUrl}/places?lat=13.3379&lng=77.1173&radius=5&types=fuel,hotel,hospital`
    );
    assert.equal(res1.status, 200);
    const json1 = await res1.json();
    assert.equal(json1.source, 'overpass');
    assert.equal(json1.cached, false);
    assert.equal(json1.attribution, 'Map data (c) OpenStreetMap contributors');
    assert.equal(json1.places.length, 3);
    assert.equal(json1.places[0].name, 'Near IndianOil Pump');
    assert.ok(json1.places[0].distanceKm <= json1.places[1].distanceKm);
    assert.ok(json1.places[1].distanceKm <= json1.places[2].distanceKm);
    assert.equal(fetchCalls, 1);

    // 2. Nearby coords rounding to the same 2 decimals hit cache without calling Overpass
    const res2 = await fetch(
      `${baseUrl}/places?lat=13.3411&lng=77.1199&radius=5&types=hospital,fuel,hotel`
    );
    assert.equal(res2.status, 200);
    const json2 = await res2.json();
    assert.equal(json2.cached, true);
    assert.equal(fetchCalls, 1);

    // 3. Advance clock past 10m TTL and simulate Overpass timeout/abort -> silent offline fallback
    fakeNow += 11 * 60_000;
    const timeoutService = new PlacesService({
      now: () => fakeNow,
      timeoutMs: 30,
      fetchFn: async (_url, init) => {
        return await new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('Aborted', 'AbortError'));
          });
        });
      },
    });
    const fb = await timeoutService.getNearbyPlaces({
      lat: 13.3379,
      lng: 77.1173,
      radiusKm: 5,
      types: ['fuel', 'hotel', 'hospital'],
    });
    assert.equal(fb.source, 'offline_sample');
    assert.ok(fb.places.length > 0);
    assert.ok(fb.places[0].distanceKm <= fb.places[1].distanceKm);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('Driver Map voice assistant parses multilingual intents, requires hospital confirmation, and respects RBAC', async () => {
  assert.equal(
    parseDriverAssistantRules('paas ka petrol pump kahan hai', false).intent,
    'nearest_fuel'
  );
  assert.equal(
    parseDriverAssistantRules('ಹತ್ತಿರದ ಪೆಟ್ರೋಲ್ ಬಂಕ್ ಎಲ್ಲಿದೆ', false).intent,
    'nearest_fuel'
  );
  assert.equal(
    parseDriverAssistantRules('Nearest hospital', false).intent,
    'nearest_hospital'
  );
  assert.equal(
    parseDriverAssistantRules('Nearest hotel or dhaba', false).intent,
    'nearest_hotel'
  );
  assert.equal(
    parseDriverAssistantRules('Where is my pickup?', false).intent,
    'locate_pickup'
  );
  assert.equal(
    parseDriverAssistantRules('How far is the drop?', false).intent,
    'drop_distance'
  );
  assert.equal(
    parseDriverAssistantRules('Yes', true).intent,
    'confirm_hospital_alert'
  );

  const placesService = new PlacesService({
    fetchFn: async () => {
      throw new Error('offline');
    },
  });
  const { store, server, baseUrl } = await startPlacesTestApp(placesService);

  try {
    const driverLogin = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Ramesh Kumar',
        role: 'driver',
        languages: ['hi', 'en'],
        authProvider: 'guest',
      }),
    });
    const driverToken = (await driverLogin.json()).token as string;

    const mgrLogin = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Anitha Rao',
        role: 'fleet_manager',
        languages: ['en'],
        authProvider: 'guest',
      }),
    });
    const mgrToken = (await mgrLogin.json()).token as string;

    // Manager is blocked from driver-assistant endpoint
    const blockedRes = await fetch(`${baseUrl}/driver-assistant/command`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${mgrToken}`,
      },
      body: JSON.stringify({
        transcript: 'Nearest hospital',
        language: 'en',
        lat: 13.0998,
        lng: 77.3941,
      }),
    });
    assert.equal(blockedRes.status, 403);

    // Driver queries nearest hospital -> receives nearest phone + manager confirmation prompt
    const hospRes = await fetch(`${baseUrl}/driver-assistant/command`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${driverToken}`,
      },
      body: JSON.stringify({
        transcript: 'Nearest hospital',
        language: 'en',
        lat: 13.0998,
        lng: 77.3941,
        truckNumber: 'KA01AB1234',
      }),
    });
    assert.equal(hospRes.status, 200);
    const hospJson = await hospRes.json();
    assert.equal(hospJson.intent, 'nearest_hospital');
    assert.equal(hospJson.requires_manager_alert_confirmation, true);
    assert.ok(hospJson.place);
    assert.ok(hospJson.pending_alert_payload);

    // Driver publishes selected hospital highlight -> stored & audited
    const hlRes = await fetch(`${baseUrl}/driver-map/highlight`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${driverToken}`,
      },
      body: JSON.stringify({
        truckId: 'trk-1',
        truckNumber: 'KA01AB1234',
        driverName: 'Ramesh Kumar',
        reason: 'hospital',
        driverLat: 13.0998,
        driverLng: 77.3941,
        place: hospJson.place,
      }),
    });
    assert.equal(hlRes.status, 201);
    assert.equal(store.getDriverPlaceHighlights().length, 1);
    assert.ok(
      store.getAudit().some((a) => a.action === 'DRIVER_HOSPITAL_SELECTED')
    );
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
