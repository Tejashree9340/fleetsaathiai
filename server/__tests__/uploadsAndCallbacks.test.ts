import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import test from 'node:test';
import express from 'express';
import { createApiRouter } from '../routes/api.js';
import {
  createPlaceholderPdfBuffer,
  createPlaceholderPngBuffer,
  detectFileSignature,
  resolveSafeUploadPath,
  stripExifFromImage,
} from '../services/fileSecurity.js';
import { FleetStore } from '../store/fleetStore.js';

async function startUploadTestApp() {
  const store = new FleetStore({ startLoop: false });
  const app = express();
  app.use(express.json({ limit: '12mb' }));
  app.use('/api', createApiRouter(store));

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const address = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${address.port}/api`;
  return { store, server, baseUrl };
}

function buildMinimalJpegWithExif(): Buffer {
  // Minimal valid JPEG SOI + APP1 ("Exif\0\0...") + SOS + EOI
  const exifPayload = Buffer.from('Exif\0\0MM\0*\0\0\0\x08FakeGPSLat12.97', 'ascii');
  const app1Len = Buffer.alloc(2);
  app1Len.writeUInt16BE(exifPayload.length + 2, 0);
  const app1 = Buffer.concat([Buffer.from([0xff, 0xe1]), app1Len, exifPayload]);

  const dqt = Buffer.from([0xff, 0xdb, 0x00, 0x04, 0x00, 0x01]);
  const sos = Buffer.from([0xff, 0xda, 0x00, 0x04, 0x01, 0x00, 0xff, 0xd9]);
  return Buffer.concat([Buffer.from([0xff, 0xd8]), app1, dqt, sos]);
}

function buildPngWithExifChunk(): Buffer {
  const basePng = createPlaceholderPngBuffer([245, 158, 11]);
  // Insert an eXIf chunk right before IEND (last 12 bytes)
  const iendStart = basePng.length - 12;
  const exifData = Buffer.from('MM\0*\0\0\0\x08GPS', 'ascii');
  const len = Buffer.alloc(4);
  len.writeUInt32BE(exifData.length, 0);
  const type = Buffer.from('eXIf', 'ascii');
  const crc = Buffer.alloc(4);
  const chunk = Buffer.concat([len, type, exifData, crc]);
  return Buffer.concat([basePng.subarray(0, iendStart), chunk, basePng.subarray(iendStart)]);
}

test('File security validates magic bytes and strips JPEG APP1 and PNG eXIf chunks', () => {
  const fakeImg = Buffer.from('<html><script>alert(1)</script></html>', 'utf-8');
  assert.equal(detectFileSignature(fakeImg), null);

  const jpegWithExif = buildMinimalJpegWithExif();
  assert.equal(detectFileSignature(jpegWithExif), 'image/jpeg');
  const jpegClean = stripExifFromImage(jpegWithExif, 'image/jpeg');
  assert.equal(jpegClean.stripped, true);
  assert.equal(jpegClean.cleanBuffer.includes(Buffer.from([0xff, 0xe1])), false);
  assert.equal(jpegClean.cleanBuffer.includes(Buffer.from('FakeGPS')), false);

  const pngWithExif = buildPngWithExifChunk();
  assert.equal(detectFileSignature(pngWithExif), 'image/png');
  const pngClean = stripExifFromImage(pngWithExif, 'image/png');
  assert.equal(pngClean.stripped, true);
  assert.equal(pngClean.cleanBuffer.includes(Buffer.from('eXIf')), false);
});

test('Document uploads enforce magic-byte/size checks, RBAC isolation, verification, and Delete My Files cleanup', async () => {
  const { store, server, baseUrl } = await startUploadTestApp();
  const createdKeysToClean: string[] = [];

  try {
    // Log in two distinct drivers and one manager
    const d1Res = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Ramesh Kumar',
        role: 'driver',
        languages: ['hi', 'en'],
        authProvider: 'guest',
      }),
    });
    const driver1Token = (await d1Res.json()).token as string;

    const d2Res = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Suresh Gowda',
        role: 'driver',
        languages: ['kn', 'en'],
        authProvider: 'guest',
      }),
    });
    const driver2Token = (await d2Res.json()).token as string;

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

    // 1. Reject spoofed .jpg whose contents are plain HTML
    const spoofForm = new FormData();
    spoofForm.append('docType', 'driving_licence');
    spoofForm.append('expiryDate', '2027-08-15');
    spoofForm.append('language', 'hi');
    spoofForm.append(
      'file',
      new Blob(['<html>bad file</html>'], { type: 'image/jpeg' }),
      'fake.jpg'
    );
    const spoofRes = await fetch(`${baseUrl}/documents/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${driver1Token}` },
      body: spoofForm,
    });
    assert.equal(spoofRes.status, 400);
    const spoofJson = await spoofRes.json();
    assert.equal(spoofJson.error.code, 'INVALID_FILE_TYPE');

    // 2. Reject image > 3 MB
    const bigImg = Buffer.concat([
      Buffer.from([0xff, 0xd8, 0xff, 0xdb]),
      Buffer.alloc(3 * 1024 * 1024 + 512, 0x11),
    ]);
    const bigForm = new FormData();
    bigForm.append('docType', 'rc');
    bigForm.append('expiryDate', '2027-08-15');
    bigForm.append('file', new Blob([new Uint8Array(bigImg)], { type: 'image/jpeg' }), 'huge.jpg');
    const bigRes = await fetch(`${baseUrl}/documents/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${driver1Token}` },
      body: bigForm,
    });
    assert.equal(bigRes.status, 400);
    assert.equal((await bigRes.json()).error.code, 'IMAGE_TOO_LARGE');

    // 3. Valid JPEG upload strips EXIF on disk
    const jpegWithExif = buildMinimalJpegWithExif();
    const validForm = new FormData();
    validForm.append('docType', 'driving_licence');
    validForm.append('expiryDate', '2027-10-01');
    validForm.append('docNumber', 'KA-01-TEST-DL');
    validForm.append('file', new Blob([new Uint8Array(jpegWithExif)], { type: 'image/jpeg' }), 'dl.jpg');
    const upRes = await fetch(`${baseUrl}/documents/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${driver1Token}` },
      body: validForm,
    });
    assert.equal(upRes.status, 201);
    const upJson = await upRes.json();
    assert.equal(upJson.exifStripped, true);
    const docId = upJson.document.id as string;
    const key = store.getDocumentStorageKey(docId);
    assert.ok(key);
    createdKeysToClean.push(key);

    // Saved disk bytes must not contain EXIF GPS marker
    const savedBytes = fs.readFileSync(resolveSafeUploadPath(key));
    assert.equal(savedBytes.includes(Buffer.from('FakeGPS')), false);

    // 4. Role & owner isolation: Driver 2 gets 403 on Driver 1's file; Manager gets 200
    const d2FileAttempt = await fetch(`${baseUrl}/documents/${docId}/file`, {
      headers: { Authorization: `Bearer ${driver2Token}` },
    });
    assert.equal(d2FileAttempt.status, 403);

    const d1FileGet = await fetch(`${baseUrl}/documents/${docId}/file`, {
      headers: { Authorization: `Bearer ${driver1Token}` },
    });
    assert.equal(d1FileGet.status, 200);

    const mgrFileGet = await fetch(`${baseUrl}/documents/${docId}/file`, {
      headers: { Authorization: `Bearer ${mgrToken}` },
    });
    assert.equal(mgrFileGet.status, 200);

    // 5. Manager verifies doc & notifies Driver 1
    const drvReviewAttempt = await fetch(`${baseUrl}/documents/${docId}/review`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${driver1Token}`,
      },
      body: JSON.stringify({ decision: 'verified' }),
    });
    assert.equal(drvReviewAttempt.status, 403);

    const mgrVerify = await fetch(`${baseUrl}/documents/${docId}/review`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${mgrToken}`,
      },
      body: JSON.stringify({ decision: 'verified' }),
    });
    assert.equal(mgrVerify.status, 200);
    assert.equal((await mgrVerify.json()).document.verificationStatus, 'verified');

    const notifRes = await fetch(`${baseUrl}/notifications`, {
      headers: { Authorization: `Bearer ${driver1Token}` },
    });
    const notifJson = await notifRes.json();
    assert.ok(
      notifJson.notifications.some(
        (n: { kind: string; documentId?: string }) =>
          n.kind === 'document_verified' && n.documentId === docId
      )
    );

    // 6. Driver "Delete my files" deletes Driver 1's uploaded file from store & disk
    const delMyRes = await fetch(`${baseUrl}/documents/my-files`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${driver1Token}` },
    });
    assert.equal(delMyRes.status, 200);
    assert.ok((await delMyRes.json()).deletedCount >= 1);
    assert.equal(fs.existsSync(resolveSafeUploadPath(key)), false);
  } finally {
    for (const k of createdKeysToClean) {
      try {
        const p = resolveSafeUploadPath(k);
        if (fs.existsSync(p)) fs.unlinkSync(p);
      } catch {
        // ignore
      }
    }
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('Incident photo reporting enforces max 4 photos, preserves SOS/accident safety escalation, and supports callbacks + offline /api/sync', async () => {
  const { store, server, baseUrl } = await startUploadTestApp();
  const keysToClean: string[] = [];

  try {
    const d1Res = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Ramesh Kumar',
        role: 'driver',
        languages: ['hi', 'en'],
        authProvider: 'guest',
      }),
    });
    const driver1Token = (await d1Res.json()).token as string;

    const d2Res = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Suresh Gowda',
        role: 'driver',
        languages: ['kn', 'en'],
        authProvider: 'guest',
      }),
    });
    const driver2Token = (await d2Res.json()).token as string;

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

    // Create a critical SOS incident for Driver 1 (needs_human must remain true after photo upload)
    const sosRes = await fetch(`${baseUrl}/sos`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${driver1Token}`,
      },
      body: JSON.stringify({
        truckId: 'trk-1',
        driverId: 'drv-1',
        language: 'en',
        lat: 13.34,
        lng: 77.1,
      }),
    });
    assert.equal(sosRes.status, 201);
    const sosIncId = (await sosRes.json()).incident.id as string;

    // Attach 4 valid photos to SOS incident
    const pngBuf = createPlaceholderPngBuffer([220, 38, 38]);
    const photoForm = new FormData();
    photoForm.append('captions', JSON.stringify(['P1', 'P2', 'P3', 'P4']));
    for (let i = 0; i < 4; i++) {
      photoForm.append(
        'photos',
        new Blob([new Uint8Array(pngBuf)], { type: 'image/png' }),
        `p${i}.png`
      );
    }
    const attRes = await fetch(`${baseUrl}/incidents/${sosIncId}/attachments`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${driver1Token}` },
      body: photoForm,
    });
    assert.equal(attRes.status, 201);
    const attJson = await attRes.json();
    assert.equal(attJson.attachments.length, 4);
    assert.equal(attJson.incident.needs_human, true);
    assert.equal(attJson.incident.urgency, 'critical');

    for (const att of attJson.attachments as Array<{ id: string }>) {
      const k = store.getAttachmentStorageKey(att.id);
      if (k) keysToClean.push(k);
    }

    // 5th photo must be rejected with MAX_INCIDENT_PHOTOS
    const extraForm = new FormData();
    extraForm.append(
      'photos',
      new Blob([new Uint8Array(pngBuf)], { type: 'image/png' }),
      'p5.png'
    );
    const extraRes = await fetch(`${baseUrl}/incidents/${sosIncId}/attachments`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${driver1Token}` },
      body: extraForm,
    });
    assert.equal(extraRes.status, 400);
    assert.equal((await extraRes.json()).error.code, 'MAX_INCIDENT_PHOTOS');

    // Driver 2 cannot view Driver 1's incident photo attachment
    const firstAttId = attJson.attachments[0].id as string;
    const d2PhotoAttempt = await fetch(`${baseUrl}/attachments/${firstAttId}/file`, {
      headers: { Authorization: `Bearer ${driver2Token}` },
    });
    assert.equal(d2PhotoAttempt.status, 403);

    // Manager requests more photos -> sets photoRequestedAt & notifies driver
    const reqPhotoRes = await fetch(
      `${baseUrl}/incidents/${sosIncId}/request-photos`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${mgrToken}`,
        },
        body: JSON.stringify({ note: 'Please send front bumper close-up.' }),
      }
    );
    assert.equal(reqPhotoRes.status, 200);
    assert.ok((await reqPhotoRes.json()).incident.photoRequestedAt);

    // Callback lifecycle: driver requests callback -> manager marks done -> audit logged
    const cbCreate = await fetch(`${baseUrl}/callbacks`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${driver1Token}`,
      },
      body: JSON.stringify({
        reason: 'Breakdown / Mechanical help',
        preferredTime: 'ASAP / Now',
        note: 'Belt tensioner loose',
        truckNumber: 'KA01AB1234',
        phone: '+91 98450 11223',
      }),
    });
    assert.equal(cbCreate.status, 201);
    const cbId = (await cbCreate.json()).callback.id as string;

    const cbDone = await fetch(`${baseUrl}/callbacks/${cbId}/done`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${mgrToken}` },
    });
    assert.equal(cbDone.status, 200);
    assert.equal((await cbDone.json()).callback.status, 'done');
    assert.ok(store.getAudit().some((a) => a.action === 'CALLBACK_DONE'));

    // Offline batch sync: chained incident + incident_photo + doc_upload + idempotency
    const pdfB64 = createPlaceholderPdfBuffer('Offline Permit Test').toString('base64');
    const pngB64 = createPlaceholderPngBuffer([15, 118, 110]).toString('base64');
    const offlineIncMutId = 'mut-off-inc-1';
    const syncPayload = {
      items: [
        {
          clientMutationId: offlineIncMutId,
          kind: 'incident',
          createdAt: new Date().toISOString(),
          payload: {
            truckId: 'trk-1',
            driverId: 'drv-1',
            driverName: 'Ramesh Kumar',
            language: 'en',
            transcript: 'Tyre puncture near Tumakuru',
            location: 'Tumakuru NH48',
            locationCoords: { lat: 13.34, lng: 77.11, x: 38, y: 52 },
            issue_type: 'breakdown',
            urgency: 'medium',
            summary_english: 'Tyre puncture near Tumakuru',
            needs_human: false,
            confidence: 0.91,
          },
        },
        {
          clientMutationId: 'mut-off-photo-1',
          kind: 'incident_photo',
          createdAt: new Date().toISOString(),
          payload: {
            incidentId: offlineIncMutId,
            photos: [
              {
                fileName: 'tyre.png',
                caption: 'Rear left tyre',
                dataBase64: pngB64,
                lat: 13.34,
                lng: 77.11,
              },
            ],
          },
        },
        {
          clientMutationId: 'mut-off-doc-1',
          kind: 'doc_upload',
          createdAt: new Date().toISOString(),
          payload: {
            docType: 'permit',
            expiryDate: '2027-12-01',
            docNumber: 'NP-OFFLINE-1',
            fileName: 'permit.pdf',
            dataBase64: pdfB64,
          },
        },
      ],
    };

    const sync1 = await fetch(`${baseUrl}/sync`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${driver1Token}`,
      },
      body: JSON.stringify(syncPayload),
    });
    assert.equal(sync1.status, 200);
    const sync1Json = await sync1.json();
    assert.deepEqual(
      sync1Json.results.map((r: { status: string }) => r.status),
      ['synced', 'synced', 'synced']
    );

    const sync2 = await fetch(`${baseUrl}/sync`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${driver1Token}`,
      },
      body: JSON.stringify(syncPayload),
    });
    assert.equal(sync2.status, 200);
    const sync2Json = await sync2.json();
    assert.deepEqual(
      sync2Json.results.map((r: { status: string }) => r.status),
      ['duplicate', 'duplicate', 'duplicate']
    );

    // Clean up synced files from disk
    for (const inc of store.getIncidents()) {
      for (const a of inc.attachments ?? []) {
        const k = store.getAttachmentStorageKey(a.id);
        if (k) keysToClean.push(k);
      }
    }
    for (const d of store.getDocuments()) {
      if (d.docNumber === 'NP-OFFLINE-1') {
        const k = store.getDocumentStorageKey(d.id);
        if (k) keysToClean.push(k);
      }
    }
  } finally {
    for (const k of keysToClean) {
      try {
        const p = resolveSafeUploadPath(k);
        if (fs.existsSync(p)) fs.unlinkSync(p);
      } catch {
        // ignore
      }
    }
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
