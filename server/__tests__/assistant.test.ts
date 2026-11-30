import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import express from 'express';
import { createSeedDrivers } from '../data/seed.js';
import { createApiRouter } from '../routes/api.js';
import { parseSaathiIntentRules } from '../services/saathiAssistant.js';
import { FleetStore } from '../store/fleetStore.js';

async function startTestApp(options?: {
  confirmationTtlMs?: number;
  undoTtlMs?: number;
  now?: () => number;
}) {
  const store = new FleetStore({ startLoop: false });
  const app = express();
  app.use(express.json());
  app.use('/api', createApiRouter(store, options));

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const address = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${address.port}/api`;
  return { store, server, baseUrl };
}

test('Keyless Saathi rule parser recognizes English, Hindi, and Kannada intents', () => {
  const drivers = createSeedDrivers();

  assert.equal(
    parseSaathiIntentRules('Show all delayed trucks', drivers, false).intent,
    'filter_trucks'
  );
  assert.equal(
    parseSaathiIntentRules('सभी देरी वाले ट्रक दिखाओ', drivers, false).statusFilter,
    'delayed'
  );
  assert.equal(
    parseSaathiIntentRules('Where is truck KA01AB1234?', drivers, false).truckNumber,
    'KA01AB1234'
  );
  assert.equal(
    parseSaathiIntentRules('What happened today?', drivers, false).intent,
    'summarize_today'
  );
  assert.equal(
    parseSaathiIntentRules('Open incident 3', drivers, false).incidentRef,
    3
  );
  assert.equal(
    parseSaathiIntentRules('Who is available near Tumakuru?', drivers, false).cityName,
    'Tumakuru'
  );
  assert.equal(
    parseSaathiIntentRules('Zoom to Chennai', drivers, false).cityName,
    'Chennai'
  );
  assert.equal(
    parseSaathiIntentRules('Fit all trucks', drivers, false).intent,
    'fit_all'
  );
  assert.equal(
    parseSaathiIntentRules('How much time did we save today?', drivers, false).intent,
    'time_saved_metrics'
  );

  const approve = parseSaathiIntentRules(
    'Approve Ramesh as replacement for incident 3',
    drivers,
    false
  );
  assert.equal(approve.intent, 'approve_replacement');
  assert.equal(approve.incidentRef, 3);
  assert.ok(approve.driverQuery?.toLowerCase().includes('ramesh'));

  assert.equal(
    parseSaathiIntentRules('घटना 3 के लिए रमेश को अप्रूव करो', drivers, false).intent,
    'approve_replacement'
  );
  assert.equal(
    parseSaathiIntentRules(
      'Send a delay update to the customer for truck KA01AB1234',
      drivers,
      false
    ).intent,
    'draft_customer_delay'
  );
  assert.equal(
    parseSaathiIntentRules('Order a pizza for me', drivers, false).intent,
    'unknown'
  );
});

test('Saathi confirmation safety flow: RBAC, 10s expiry, confirm execution, 30s undo, ambiguity, and accident refusal', async () => {
  let fakeClock = 1_700_000_000_000;
  const { store, server, baseUrl } = await startTestApp({
    confirmationTtlMs: 10_000,
    undoTtlMs: 30_000,
    now: () => fakeClock,
  });

  try {
    // 1. Verify health exposes googleSignInConfigured cleanly with zero env vars
    const healthRes = await fetch(`${baseUrl}/health`);
    assert.equal(healthRes.status, 200);
    const healthJson = await healthRes.json();
    assert.equal(healthJson.status, 'ok');
    assert.equal(typeof healthJson.googleSignInConfigured, 'boolean');

    // 2. Authenticate driver & fleet manager guests
    const driverLogin = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Driver Raju',
        role: 'driver',
        languages: ['hi'],
        authProvider: 'guest',
      }),
    });
    const { token: driverToken } = await driverLogin.json();

    const managerLogin = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Anitha Rao',
        role: 'fleet_manager',
        companyName: 'Cauvery Logistics',
        languages: ['en', 'hi'],
        authProvider: 'guest',
      }),
    });
    const { token: managerToken, user: managerUser } = await managerLogin.json();
    assert.equal(managerUser.authProvider, 'guest');

    // 3. Driver is blocked from Saathi Manager Voice Assistant (403)
    const driverAssistantRes = await fetch(`${baseUrl}/assistant/command`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${driverToken}`,
      },
      body: JSON.stringify({ transcript: 'Show delayed trucks', language: 'en' }),
    });
    assert.equal(driverAssistantRes.status, 403);

    // 4. Write command returns confirmation preview and does NOT mutate Incident #3
    const beforeInc3 = store.getIncidentByNumberOrId(3)!;
    assert.equal(beforeInc3.status, 'replacement_pending');

    const proposeRes = await fetch(`${baseUrl}/assistant/command`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${managerToken}`,
      },
      body: JSON.stringify({
        transcript: 'Approve Ramesh as replacement for incident 3',
        language: 'en',
      }),
    });
    assert.equal(proposeRes.status, 200);
    const proposeJson = await proposeRes.json();
    assert.equal(proposeJson.requires_confirmation, true);
    assert.equal(proposeJson.executed, false);
    assert.ok(proposeJson.confirmation_token);
    assert.ok(proposeJson.action_preview);
    assert.equal(store.getIncidentByNumberOrId(3)!.status, 'replacement_pending');

    // 5. Expiry guard: advance clock past 10s -> "Confirm" aborts safely
    fakeClock += 11_000;
    const expiredRes = await fetch(`${baseUrl}/assistant/command`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${managerToken}`,
      },
      body: JSON.stringify({
        transcript: 'Confirm',
        language: 'en',
        confirmationToken: proposeJson.confirmation_token,
      }),
    });
    const expiredJson = await expiredRes.json();
    assert.equal(expiredJson.expired, true);
    assert.equal(expiredJson.executed, false);
    assert.equal(store.getIncidentByNumberOrId(3)!.status, 'replacement_pending');

    // 6. Re-issue & confirm within 10s -> mutates Incident #3 and returns 30s undo_token
    const propose2Res = await fetch(`${baseUrl}/assistant/command`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${managerToken}`,
      },
      body: JSON.stringify({
        transcript: 'Approve Ramesh as replacement for incident 3',
        language: 'en',
      }),
    });
    const propose2Json = await propose2Res.json();
    fakeClock += 2_000;

    const confirmRes = await fetch(`${baseUrl}/assistant/command`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${managerToken}`,
      },
      body: JSON.stringify({
        transcript: 'Confirm',
        language: 'en',
        confirmationToken: propose2Json.confirmation_token,
      }),
    });
    const confirmJson = await confirmRes.json();
    assert.equal(confirmJson.executed, true);
    assert.ok(confirmJson.undo_token);
    assert.equal(store.getIncidentByNumberOrId(3)!.status, 'outreach_in_progress');
    assert.equal(store.getIncidentByNumberOrId(3)!.outreachCandidateId, 'drv-1');
    assert.equal(confirmJson.params.driverName, 'Ramesh Kumar');

    // 7. Undo within 30s reverts Incident #3 back to replacement_pending
    fakeClock += 5_000;
    const undoRes = await fetch(`${baseUrl}/assistant/undo`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${managerToken}`,
      },
      body: JSON.stringify({ undoToken: confirmJson.undo_token, language: 'en' }),
    });
    const undoJson = await undoRes.json();
    assert.equal(undoJson.executed, true);
    assert.equal(store.getIncidentByNumberOrId(3)!.status, 'replacement_pending');

    // 8. Ambiguity check: add a second Ramesh -> Saathi asks clarifying question & does nothing
    store.addDriver({
      id: 'drv-99',
      name: 'Ramesh Nair',
      phone: '+91 98450 99999',
      languages: ['en', 'ml'],
      status: 'available',
      hoursDrivenToday: 1.5,
      homeCity: 'Tumakuru',
      location: { city: 'Tumakuru', lat: 13.34, lng: 77.12, x: 345, y: 258 },
      truckId: null,
    });

    const ambigRes = await fetch(`${baseUrl}/assistant/command`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${managerToken}`,
      },
      body: JSON.stringify({
        transcript: 'Approve Ramesh as replacement for incident 3',
        language: 'en',
      }),
    });
    const ambigJson = await ambigRes.json();
    assert.equal(ambigJson.clarification_needed, true);
    assert.equal(ambigJson.requires_confirmation, false);
    assert.equal(store.getIncidentByNumberOrId(3)!.status, 'replacement_pending');

    // 9. Accident / Critical safety refusal: never auto-handled via voice
    const accInc = store.createIncident({
      truckId: 'trk-2',
      truckNumber: 'TN24JK5582',
      driverId: 'drv-2',
      driverName: 'Suresh',
      language: 'en',
      transcript: 'Accident near Hosur',
      location: 'Hosur (NH44)',
      locationCoords: { lat: 12.74, lng: 77.82, x: 404, y: 392 },
      issue_type: 'accident',
      urgency: 'critical',
      summary_english: 'Major highway accident near Hosur',
      needs_human: true,
      confidence: 0.95,
    });
    const accNum = accInc.incidentNumber!;

    const refuseRes = await fetch(`${baseUrl}/assistant/command`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${managerToken}`,
      },
      body: JSON.stringify({
        transcript: `Approve Imran for incident ${accNum}`,
        language: 'en',
      }),
    });
    const refuseJson = await refuseRes.json();
    assert.equal(refuseJson.intent, 'refuse_safety');
    assert.equal(refuseJson.requires_confirmation, false);

    // 10. Customer delay draft creates a review draft only (never auto-sent)
    const draftAsk = await fetch(`${baseUrl}/assistant/command`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${managerToken}`,
      },
      body: JSON.stringify({
        transcript: 'Send a delay update to the customer for truck KA01AB1234',
        language: 'en',
      }),
    });
    const draftAskJson = await draftAsk.json();
    assert.equal(draftAskJson.requires_confirmation, true);

    const draftConfirm = await fetch(`${baseUrl}/assistant/confirm`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${managerToken}`,
      },
      body: JSON.stringify({
        token: draftAskJson.confirmation_token,
        language: 'en',
      }),
    });
    const draftConfirmJson = await draftConfirm.json();
    assert.equal(draftConfirmJson.executed, true);
    assert.ok(draftConfirmJson.customer_draft);
    assert.equal(draftConfirmJson.customer_draft.status, 'draft_ready');

    // 11. Audit trail records voice commands with source === 'voice' & transcript
    const auditRes = await fetch(`${baseUrl}/audit`, {
      headers: { Authorization: `Bearer ${managerToken}` },
    });
    const { audit } = await auditRes.json();
    const voiceEntries = audit.filter((e: { source?: string }) => e.source === 'voice');
    assert.ok(voiceEntries.length >= 4);
    assert.ok(voiceEntries.some((e: { transcript?: string }) => e.transcript));
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
