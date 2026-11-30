import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import express from 'express';
import { classifyDocumentExpiry } from '../data/seed.js';
import { parseTripEndTranscript } from '../parser/tripReportParser.js';
import { createApiRouter } from '../routes/api.js';
import { parseDriverAssistantRules } from '../services/driverAssistant.js';
import {
  answerDocumentVoiceQuery,
  buildDailyBriefing,
  formatWhatsAppShareText,
} from '../services/operationsEngine.js';
import { FleetStore } from '../store/fleetStore.js';

async function startOpsTestApp() {
  const store = new FleetStore({ startLoop: false });
  const app = express();
  app.use(express.json());
  app.use('/api', createApiRouter(store));

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const address = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${address.port}/api`;
  return { store, server, baseUrl };
}

test('Trip-end parser extracts EN/HI/KN counts, fuel, odometer, and flags low confidence', async () => {
  const en = await parseTripEndTranscript({
    transcript: 'Trip complete, 2 bags damaged, 1 short, 85 litres fuel, odometer 42500, delayed 20 minutes',
    language: 'en',
    tripId: 'trip-1',
    truckId: 'trk-1',
    truckNumber: 'KA01AB1234',
    driverId: 'drv-1',
    driverName: 'Ramesh Kumar',
    routeLabel: 'Bengaluru → Tumakuru',
    cargo: 'Cement Bags',
  });
  assert.equal(en.report.damaged_items.count, 2);
  assert.equal(en.report.shortage.count, 1);
  assert.equal(en.report.fuel_litres, 85);
  assert.equal(en.report.odometer_km, 42500);
  assert.equal(en.report.delay_minutes, 20);
  assert.equal(en.report.needs_clarification, false);

  const hi = await parseTripEndTranscript({
    transcript: 'ट्रिप पूरी हो गई, दो बोरी खराब, पचासी लीटर डीजल',
    language: 'hi',
    tripId: 'trip-2',
    truckId: 'trk-2',
    truckNumber: 'KA02CD5678',
    driverId: 'drv-2',
    driverName: 'Suresh Gowda',
    routeLabel: 'Bengaluru → Mysuru',
    cargo: 'Agri Produce',
  });
  assert.equal(hi.report.damaged_items.count, 2);
  assert.equal(hi.report.fuel_litres, 85);

  const kn = await parseTripEndTranscript({
    transcript: 'ಟ್ರಿಪ್ ಮುಗಿದಿದೆ, ಎರಡು ಚೀಲ ಹಾಳಾಗಿದೆ, 90 ಲೀಟರ್ ಡೀಸೆಲ್',
    language: 'kn',
    tripId: 'trip-3',
    truckId: 'trk-3',
    truckNumber: 'KA03EF9012',
    driverId: 'drv-3',
    driverName: 'Mahesh Naik',
    routeLabel: 'Bengaluru → Hosur',
    cargo: 'Auto Parts',
  });
  assert.equal(kn.report.damaged_items.count, 2);
  assert.equal(kn.report.fuel_litres, 90);

  const lowConf = await parseTripEndTranscript({
    transcript: 'done ok',
    language: 'en',
    tripId: 'trip-4',
    truckId: 'trk-4',
    truckNumber: 'KA04GH3456',
    driverId: null,
    driverName: 'Driver',
    routeLabel: 'Corridor',
    cargo: 'Freight',
  });
  assert.ok(lowConf.report.confidence < 0.7);
  assert.equal(lowConf.report.needs_clarification, true);
  assert.ok(lowConf.report.clarifying_question);
});

test('Daily briefing computes real store counts and stays honest when 0 incidents exist', () => {
  const store = new FleetStore({ startLoop: false });
  const briefing = buildDailyBriefing({
    incidents: [],
    tripLogs: [],
    trucks: store.getTrucks(),
    documents: store.getDocuments(),
    metrics: store.getMetrics(),
    language: 'en',
  });
  assert.equal(briefing.incidentsYesterdayTotal, 0);
  assert.match(briefing.summaryText, /0 incidents/i);

  const hiEmpty = buildDailyBriefing({
    incidents: [],
    tripLogs: [],
    trucks: store.getTrucks(),
    documents: store.getDocuments(),
    metrics: store.getMetrics(),
    language: 'hi',
  });
  assert.equal(hiEmpty.incidentsYesterdayTotal, 0);
  assert.match(hiEmpty.summaryText, /सुप्रभात/);
});

test('WhatsApp share formatter uses bold/status formatting and strictly scrubs third-party phone numbers', () => {
  const store = new FleetStore({ startLoop: false });
  const inc = store.createIncident({
    truckId: 'trk-1',
    driverName: 'Ramesh Kumar',
    language: 'en',
    transcript: 'Breakdown near Tumakuru call 9876543210 or +91 80 4120 9900',
    location: 'Tumakuru NH48',
    issue_type: 'breakdown',
    urgency: 'high',
    summary_english: 'Engine belt issue near Tumakuru. Driver number +91 98450 11223.',
    needs_human: false,
    confidence: 0.92,
  });

  const shared = formatWhatsAppShareText({
    req: { kind: 'incident', incidentId: inc.id },
    incident: inc,
  });

  assert.match(shared.formattedText, /\*FleetSaathi Incident #\d+\*/);
  assert.match(shared.formattedText, /\[phone omitted\]/);
  assert.equal(
    /(\+?\d[\d\s-]{8,}\d)/.test(shared.formattedText),
    false,
    `Phone number leaked into WhatsApp share output: ${shared.formattedText}`
  );
});

test('Document expiry classifier and EN/HI/KN voice answers work accurately', () => {
  const now = Date.UTC(2026, 5, 1, 12, 0, 0);
  assert.equal(classifyDocumentExpiry('2026-05-20', now).status, 'expired');
  assert.equal(classifyDocumentExpiry('2026-06-15', now).status, 'expiring_soon');
  assert.equal(classifyDocumentExpiry('2026-09-15', now).status, 'valid');

  const store = new FleetStore({ startLoop: false });
  const docs = store.getDocuments();
  const en = answerDocumentVoiceQuery({
    query: 'Which documents are expiring?',
    language: 'en',
    documents: docs,
  });
  assert.ok(en.matchedDocs.length > 0);
  assert.match(en.replyText, /expired|expiring/i);

  const hi = answerDocumentVoiceQuery({
    query: 'क्या मेरा परमिट वैध है?',
    language: 'hi',
    documents: docs,
    driverId: 'drv-1',
    truckId: 'trk-1',
  });
  assert.ok(hi.replyText.length > 10);

  const kn = answerDocumentVoiceQuery({
    query: 'ನನ್ನ ಪರ್ಮಿಟ್ ಮಾನ್ಯವಾಗಿದೆಯೇ?',
    language: 'kn',
    documents: docs,
    driverId: 'drv-1',
    truckId: 'trk-1',
  });
  assert.ok(kn.replyText.length > 10);
});

test('End-to-end API tests: Trip report confirm, SOS RBAC, /api/sync idempotency, Customer Delay Draft, Scorecard privacy', async () => {
  const { store, server, baseUrl } = await startOpsTestApp();

  try {
    const drvRes = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Ramesh Kumar',
        role: 'driver',
        languages: ['hi', 'en'],
        authProvider: 'guest',
      }),
    });
    const driverToken = (await drvRes.json()).token as string;

    const mgrRes = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Anitha Rao',
        role: 'fleet_manager',
        languages: ['en', 'hi'],
        authProvider: 'guest',
      }),
    });
    const mgrToken = (await mgrRes.json()).token as string;

    // 1. Trip report preview (confirm: false) does not save; confirm: true marks truck idle
    const beforeCount = store.getTripLogs().length;
    const prevRes = await fetch(`${baseUrl}/trips/trip-trk-1/report`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${driverToken}`,
      },
      body: JSON.stringify({
        truckId: 'trk-1',
        driverId: 'drv-1',
        transcript: 'Trip complete, 2 bags damaged, 75 litres diesel',
        language: 'en',
        confirm: false,
      }),
    });
    assert.equal(prevRes.status, 200);
    assert.equal((await prevRes.json()).saved, false);
    assert.equal(store.getTripLogs().length, beforeCount);

    const saveRes = await fetch(`${baseUrl}/trips/trip-trk-1/report`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${driverToken}`,
      },
      body: JSON.stringify({
        truckId: 'trk-1',
        driverId: 'drv-1',
        transcript: 'Trip complete, 2 bags damaged, 75 litres diesel',
        language: 'en',
        confirm: true,
        clientMutationId: 'mut-trip-1',
      }),
    });
    assert.equal(saveRes.status, 201);
    assert.equal(store.getTruckById('trk-1')?.status, 'idle');
    assert.equal(
      store.getDrivers().find((d) => d.id === 'drv-1')?.status,
      'available'
    );

    // 2. Spoken SOS parsing + SOS RBAC
    assert.equal(parseDriverAssistantRules('bachao', false).intent, 'sos_trigger');

    const mgrSosAttempt = await fetch(`${baseUrl}/sos`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${mgrToken}`,
      },
      body: JSON.stringify({ language: 'en' }),
    });
    assert.equal(mgrSosAttempt.status, 403);

    const sosCreate = await fetch(`${baseUrl}/sos`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${driverToken}`,
      },
      body: JSON.stringify({
        truckId: 'trk-2',
        driverId: 'drv-2',
        language: 'en',
        lat: 13.33,
        lng: 77.11,
        clientMutationId: 'mut-sos-1',
      }),
    });
    assert.equal(sosCreate.status, 201);
    const sosJson = await sosCreate.json();
    assert.equal(sosJson.incident.issue_type, 'sos');
    assert.equal(sosJson.incident.needs_human, true);

    const drvAckAttempt = await fetch(
      `${baseUrl}/sos/${sosJson.incident.id}/acknowledge`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${driverToken}` },
      }
    );
    assert.equal(drvAckAttempt.status, 403);

    const mgrAck = await fetch(
      `${baseUrl}/sos/${sosJson.incident.id}/acknowledge`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${mgrToken}` },
      }
    );
    assert.equal(mgrAck.status, 200);
    assert.ok(
      store.getAudit().some((a) => a.action === 'SOS_ACKNOWLEDGED')
    );

    // 3. Offline /api/sync idempotency
    const syncPayload = {
      items: [
        {
          clientMutationId: 'mut-sync-trip-99',
          kind: 'trip_report',
          createdAt: new Date().toISOString(),
          payload: {
            truckId: 'trk-3',
            driverId: 'drv-3',
            transcript: 'Trip complete, 60 litres fuel',
            language: 'en',
            confirm: true,
          },
        },
      ],
    };
    const sync1 = await fetch(`${baseUrl}/sync`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${driverToken}`,
      },
      body: JSON.stringify(syncPayload),
    });
    assert.equal(sync1.status, 200);
    const sync1Json = await sync1.json();
    assert.equal(sync1Json.results[0].status, 'synced');

    const sync2 = await fetch(`${baseUrl}/sync`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${driverToken}`,
      },
      body: JSON.stringify(syncPayload),
    });
    assert.equal(sync2.status, 200);
    const sync2Json = await sync2.json();
    assert.equal(sync2Json.results[0].status, 'duplicate');

    // 4. Customer delay notice draft logs CUSTOMER_DELAY_DRAFT_CREATED
    const draftRes = await fetch(`${baseUrl}/drafts/customer`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${mgrToken}`,
      },
      body: JSON.stringify({
        truckId: 'trk-1',
        language: 'kn',
      }),
    });
    assert.equal(draftRes.status, 201);
    const draftJson = await draftRes.json();
    assert.equal(draftJson.draft.status, 'draft_ready');
    assert.ok(
      store.getAudit().some((a) => a.action === 'CUSTOMER_DELAY_DRAFT_CREATED')
    );

    // 5. Scorecard RBAC (403 for drivers; non-punitive insights without rank/overallScore for managers)
    const drvScore = await fetch(`${baseUrl}/scorecard`, {
      headers: { Authorization: `Bearer ${driverToken}` },
    });
    assert.equal(drvScore.status, 403);

    const mgrScore = await fetch(`${baseUrl}/scorecard`, {
      headers: { Authorization: `Bearer ${mgrToken}` },
    });
    assert.equal(mgrScore.status, 200);
    const scoreJson = await mgrScore.json();
    assert.ok(Array.isArray(scoreJson.insights) && scoreJson.insights.length > 0);
    const first = scoreJson.insights[0] as Record<string, unknown>;
    assert.equal('rank' in first, false);
    assert.equal('overallScore' in first, false);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
