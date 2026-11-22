'use strict';
/**
 * PROOF of the hard subsystem: N different shortlisted students fire a booking
 * request at the SAME interview slot at the same instant. Exactly one must get
 * 201 Created; every other request must get 409 Conflict.
 *
 * Uses only the public HTTP API (real logins, real JWTs), so it exercises the
 * full stack: rate limiter, auth, RBAC, validation, transaction, error handler.
 *
 *   npm run demo:concurrency                 (defaults below)
 *   API_URL=https://your-api.onrender.com/api/v1 CONCURRENCY=50 npm run demo:concurrency
 *
 * Steps:
 *   1. log in as the demo recruiter and publish a fresh slot on the demo job
 *   2. log in CONCURRENCY shortlisted students (student1..studentN), cancelling
 *      any booking they hold for the demo job so every one of them is eligible
 *   3. release all booking requests together with Promise.all
 *   4. tally status codes and verify the invariant
 *
 * Note: step 2 performs N logins; set AUTH_RATE_LIMIT_MAX on the API above N.
 */
const fs = require('fs');
const path = require('path');

const API = process.env.API_URL || `http://localhost:${process.env.PORT || 4000}/api/v1`;
const N = Number(process.env.CONCURRENCY || 50);
const PASSWORD = process.env.SEED_PASSWORD || 'Password@123';
const RECRUITER = process.env.DEMO_RECRUITER || 'recruiter@acme.com';
const DEMO_TITLE = 'Concurrency Demo - SDE Intern';

async function call(method, url, { token, body } = {}) {
  const res = await fetch(API + url, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}

async function login(email) {
  const r = await call('POST', '/auth/login', { body: { email, password: PASSWORD } });
  if (r.status !== 200) throw new Error(`Login failed for ${email}: ${r.status} ${JSON.stringify(r.body)}`);
  return r.body.accessToken;
}

(async () => {
  const lines = [];
  const log = (s = '') => {
    console.log(s);
    lines.push(s);
  };

  // 1. recruiter publishes a fresh slot
  const rToken = await login(RECRUITER);
  const jobs = await call('GET', `/jobs?q=${encodeURIComponent('Concurrency Demo')}&limit=5`, { token: rToken });
  const job = jobs.body.data.find((j) => j.title === DEMO_TITLE);
  if (!job) throw new Error('Demo job not found - run npm run db:reset first');
  const start = new Date(Date.now() + 2 * 24 * 3600 * 1000 + Math.floor(Math.random() * 1e7));
  const slotRes = await call('POST', `/jobs/${job.id}/slots`, {
    token: rToken,
    body: { startTime: start.toISOString(), endTime: new Date(start.getTime() + 30 * 60000).toISOString(), mode: 'ONLINE', location: 'https://meet.example.com/demo' },
  });
  if (slotRes.status !== 201) throw new Error(`Could not create slot: ${JSON.stringify(slotRes.body)}`);
  const slotId = slotRes.body.id;

  // 2. log in N students and make sure none already holds a booking for this job
  const tokens = [];
  for (let i = 1; i <= N; i++) {
    const token = await login(`student${i}@campus.edu`);
    const mine = await call('GET', '/bookings/me', { token });
    for (const b of mine.body.data.filter((x) => x.application.jobId === job.id)) {
      await call('DELETE', `/bookings/${b.id}`, { token });
    }
    tokens.push(token);
  }

  log(`Concurrent booking test - ${new Date().toISOString()}`);
  log(`API: ${API}`);
  log(`Job #${job.id} "${job.title}", fresh slot #${slotId} at ${start.toISOString()}`);
  log(`Firing ${N} simultaneous POST /slots/${slotId}/booking requests from ${N} different shortlisted students...\n`);

  // 3. fire them all at once, in a shuffled order so no student is always first on the wire
  const contenders = tokens.map((token, i) => ({ token, student: `student${i + 1}` }));
  for (let i = contenders.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [contenders[i], contenders[j]] = [contenders[j], contenders[i]];
  }
  const t0 = performance.now();
  const results = await Promise.all(
    contenders.map(({ token, student }) =>
      call('POST', `/slots/${slotId}/booking`, { token }).then((r) => ({ student, ...r, ms: performance.now() - t0 }))
    )
  );
  const elapsed = performance.now() - t0;

  // 4. tally
  const byStatus = {};
  const byCode = {};
  for (const r of results) {
    byStatus[r.status] = (byStatus[r.status] || 0) + 1;
    const code = r.status === 201 ? 'BOOKED' : r.body?.error?.code;
    byCode[code] = (byCode[code] || 0) + 1;
  }
  const winner = results.find((r) => r.status === 201);
  log('Status code   Count');
  for (const [k, v] of Object.entries(byStatus).sort()) log(`  ${k}         ${String(v).padStart(3)}`);
  log('\nBy outcome code:');
  for (const [k, v] of Object.entries(byCode)) log(`  ${k.padEnd(14)} ${v}`);
  log(`\nWinner: ${winner ? `${winner.student} (booking #${winner.body.id})` : 'none'}`);
  log(`Sample 409 body: ${JSON.stringify(results.find((r) => r.status === 409)?.body)}`);
  log(`All ${N} requests completed in ${elapsed.toFixed(0)} ms`);

  const ok = byStatus[201] === 1 && byStatus[409] === N - 1;
  log(`\nRESULT: ${ok ? 'PASS' : 'FAIL'} - expected exactly 1 x 201 and ${N - 1} x 409`);

  const file = path.join(__dirname, '..', '..', 'docs', 'concurrency-output.txt');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, lines.join('\n') + '\n');
  console.log(`\nWritten to ${path.relative(process.cwd(), file)}`);
  process.exit(ok ? 0 : 1);
})().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
