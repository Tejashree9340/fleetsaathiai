import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import express from 'express';
import { createSeedDrivers, createSeedTrucks } from '../data/seed.js';
import { parseWithRules } from '../parser/voiceParser.js';
import { createApiRouter } from '../routes/api.js';
import { rankReplacementDrivers } from '../services/replacementRanker.js';
import { FleetStore } from '../store/fleetStore.js';

test('Parser extracts Hindi breakdown, truck number, and Tumakuru location', () => {
  const trucks = createSeedTrucks();
  const drivers = createSeedDrivers();

  const res = parseWithRules({
    transcript:
      'मेरी गाड़ी KA01AB1234 तुमकुर के पास NH48 पर खराब हो गई है, इंजन बंद है।',
    language: 'hi',
    trucks,
    drivers,
  });

  assert.equal(res.truck?.number, 'KA01AB1234');
  assert.equal(res.issue_type, 'breakdown');
  assert.equal(res.urgency, 'high');
  assert.equal(res.needs_human, false);
  assert.ok(res.confidence >= 0.7);
  assert.ok(res.location.toLowerCase().includes('tumakuru'));
  assert.ok(res.readback_text.includes('KA01AB1234'));
});

test('Parser enforces safety escalation on Kannada accident report', () => {
  const trucks = createSeedTrucks();
  const drivers = createSeedDrivers();

  const res = parseWithRules({
    transcript: 'ಹೊಸೂರು NH44 ಹತ್ತಿರ TN24JK5582 ಟ್ರಕ್ ಅಪಘಾತವಾಗಿದೆ.',
    language: 'kn',
    trucks,
    drivers,
  });

  assert.equal(res.truck?.number, 'TN24JK5582');
  assert.equal(res.issue_type, 'accident');
  assert.equal(res.urgency, 'critical');
  assert.equal(res.needs_human, true);
});

test('Parser enforces needs_human when confidence is below 0.7', () => {
  const trucks = createSeedTrucks();
  const drivers = createSeedDrivers();

  const res = parseWithRules({
    transcript: 'hello problem',
    language: 'en',
    trucks,
    drivers,
  });

  assert.ok(res.confidence < 0.7);
  assert.equal(res.needs_human, true);
});

test('Parser extracts Tamil breakdown and Telugu delay with safety checks', () => {
  const trucks = createSeedTrucks();
  const drivers = createSeedDrivers();

  const taRes = parseWithRules({
    transcript: 'என் லாரி KA01AB1234 தும்கூர் அருகே பஞ்சர் ஆகி நின்றுவிட்டது.',
    language: 'ta',
    trucks,
    drivers,
  });
  assert.equal(taRes.issue_type, 'breakdown');
  assert.equal(taRes.readback_language, 'ta');
  assert.ok(taRes.readback_text.includes('KA01AB1234'));

  const teRes = parseWithRules({
    transcript: 'హైదరాబాద్ NH44 టోల్ దగ్గర ట్రాఫిక్ జామ్ వల్ల ఆలస్యం అవుతోంది.',
    language: 'te',
    trucks,
    drivers,
  });
  assert.equal(teRes.issue_type, 'delay');
  assert.equal(teRes.readback_language, 'te');
});

test('Replacement ranker prioritizes available nearby language-matching rested drivers', () => {
  const drivers = createSeedDrivers();
  const store = new FleetStore({ startLoop: false });

  const inc = store.createIncident({
    truckId: 'trk-1',
    truckNumber: 'KA01AB1234',
    driverId: 'drv-1',
    driverName: 'Ramesh Kumar',
    language: 'hi',
    transcript: 'KA01AB1234 Tumakuru NH48 breakdown',
    location: 'Tumakuru (NH48)',
    locationCoords: { lat: 13.3379, lng: 77.1173, x: 345, y: 258 },
    issue_type: 'breakdown',
    urgency: 'high',
    summary_english: 'KA01AB1234 breakdown near Tumakuru',
    needs_human: false,
    confidence: 0.9,
  });

  const ranked = rankReplacementDrivers(inc, drivers);
  assert.equal(ranked.length, 3);
  // Imran Khan is available right in Tumakuru, 2h driven, speaks hi & kn -> should rank #1
  assert.equal(ranked[0].driver.id, 'drv-5');
  assert.equal(ranked[0].languageMatch, true);
  assert.ok(ranked[0].score >= ranked[1].score);
});

test('End-to-end happy path with RBAC & Voice AI Agents', async () => {
  const store = new FleetStore({ startLoop: false });
  const app = express();
  app.use(express.json());
  app.use('/api', createApiRouter(store));

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}/api`;

  try {
    // 0. Unauthenticated request blocked
    const unauthRes = await fetch(`${baseUrl}/voice/parse`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ transcript: 'hello', language: 'en' }),
    });
    assert.equal(unauthRes.status, 401);

    // Log in as Driver
    const drvLoginRes = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Ramesh Kumar',
        role: 'driver',
        languages: ['hi', 'en'],
      }),
    });
    assert.equal(drvLoginRes.status, 200);
    const { token: driverToken } = await drvLoginRes.json();
    assert.ok(driverToken);

    // Log in as Fleet Manager
    const mgrLoginRes = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Anitha Rao',
        role: 'fleet_manager',
        companyName: 'Deccan Freight Corp',
        truckCount: '21-50',
        languages: ['en', 'kn'],
      }),
    });
    assert.equal(mgrLoginRes.status, 200);
    const { token: managerToken } = await mgrLoginRes.json();
    assert.ok(managerToken);

    // RBAC: Fleet manager CANNOT access driver voice parsing or incident logging
    const mgrTryParse = await fetch(`${baseUrl}/voice/parse`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${managerToken}`,
      },
      body: JSON.stringify({
        transcript: 'Truck KA01AB1234 broke down near Tumakuru on NH48',
        language: 'en',
      }),
    });
    assert.equal(mgrTryParse.status, 403);

    // RBAC: Driver CANNOT access audit trail or CSV export
    const drvTryAudit = await fetch(`${baseUrl}/audit`, {
      headers: { Authorization: `Bearer ${driverToken}` },
    });
    assert.equal(drvTryAudit.status, 403);

    const drvTryCsv = await fetch(`${baseUrl}/records.csv`, {
      headers: { Authorization: `Bearer ${driverToken}` },
    });
    assert.equal(drvTryCsv.status, 403);

    // 1. Driver parses voice transcript
    const parseRes = await fetch(`${baseUrl}/voice/parse`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${driverToken}`,
      },
      body: JSON.stringify({
        transcript: 'Truck KA01AB1234 broke down near Tumakuru on NH48',
        language: 'en',
      }),
    });
    assert.equal(parseRes.status, 200);
    const parsed = await parseRes.json();
    assert.equal(parsed.issue_type, 'breakdown');

    // 2. Driver creates incident after confirmation
    const createRes = await fetch(`${baseUrl}/incidents`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${driverToken}`,
      },
      body: JSON.stringify({
        truckId: parsed.truck.id,
        truckNumber: parsed.truck.number,
        driverId: parsed.driver.id,
        driverName: parsed.driver.name,
        language: 'en',
        transcript: 'Truck KA01AB1234 broke down near Tumakuru on NH48',
        location: parsed.location,
        locationCoords: parsed.locationCoords,
        issue_type: parsed.issue_type,
        urgency: parsed.urgency,
        summary_english: parsed.summary_english,
        needs_human: parsed.needs_human,
        confidence: parsed.confidence,
      }),
    });
    assert.equal(createRes.status, 201);
    const { incident } = await createRes.json();
    assert.equal(incident.status, 'replacement_pending');

    // 3. Driver Voice AI Agent answers trip ETA query
    const drvAgentRes = await fetch(`${baseUrl}/agent/command`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${driverToken}`,
      },
      body: JSON.stringify({
        command: 'What is my trip ETA and cargo?',
        language: 'en',
      }),
    });
    assert.equal(drvAgentRes.status, 200);
    const drvAgentData = await drvAgentRes.json();
    assert.ok(drvAgentData.reply_text.includes('KA01AB1234'));

    // 4. Manager gets ranked replacement candidates (Driver forbidden)
    const drvTryRep = await fetch(`${baseUrl}/incidents/${incident.id}/replacements`, {
      headers: { Authorization: `Bearer ${driverToken}` },
    });
    assert.equal(drvTryRep.status, 403);

    const repRes = await fetch(`${baseUrl}/incidents/${incident.id}/replacements`, {
      headers: { Authorization: `Bearer ${managerToken}` },
    });
    assert.equal(repRes.status, 200);
    const { candidates } = await repRes.json();
    assert.equal(candidates.length, 3);

    // 5. Manager Voice AI Agent filters map & approves top replacement
    const mgrAgentFilter = await fetch(`${baseUrl}/agent/command`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${managerToken}`,
      },
      body: JSON.stringify({
        command: 'Show breakdown trucks on the map',
        language: 'en',
      }),
    });
    assert.equal(mgrAgentFilter.status, 200);
    const filterData = await mgrAgentFilter.json();
    assert.equal(filterData.action.type, 'filter_map');
    assert.equal(filterData.action.payload.status, 'breakdown');

    const mgrAgentApprove = await fetch(`${baseUrl}/agent/command`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${managerToken}`,
      },
      body: JSON.stringify({
        command: 'Approve the top replacement driver',
        language: 'en',
      }),
    });
    assert.equal(mgrAgentApprove.status, 200);
    const approveData = await mgrAgentApprove.json();
    assert.equal(approveData.action.type, 'approve_top_replacement');

    // 6. Verify audit log & CSV export with manager token
    const auditRes = await fetch(`${baseUrl}/audit`, {
      headers: { Authorization: `Bearer ${managerToken}` },
    });
    assert.equal(auditRes.status, 200);
    const { audit } = await auditRes.json();
    assert.ok(audit.some((a: { action: string }) => a.action === 'REPLACEMENT_APPROVED_OUTREACH_STARTED'));
    assert.ok(audit.some((a: { action: string }) => a.action === 'AUTH_LOGIN'));
    assert.ok(audit.some((a: { action: string }) => a.action === 'VOICE_AGENT_COMMAND'));

    const csvRes = await fetch(`${baseUrl}/records.csv`, {
      headers: { Authorization: `Bearer ${managerToken}` },
    });
    assert.equal(csvRes.status, 200);
    const csvText = await csvRes.text();
    assert.ok(csvText.includes('KA01AB1234'));
  } finally {
    store.stopSimulation();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
