'use strict';
/**
 * Seed script. Produces enough data that indexing visibly matters:
 *   - roles, permissions, role_permissions (from src/config/rbac.js)
 *   - 1 TPO admin, 8 companies, 8 recruiters
 *   - SEED_STUDENTS students (default 20,000) across 8 branches and 4 batches
 *   - ~60 jobs in mixed states with branch eligibility
 *   - thousands of applications in every lifecycle state
 *   - a "Concurrency Demo" job with 60 SHORTLISTED applicants and open slots
 *
 * All seeded accounts share the password in SEED_PASSWORD (default Password@123).
 * One bcrypt hash is computed and reused for the bulk students, otherwise
 * hashing 20k passwords at 12 rounds would take ~1.5 hours.
 *
 * Usage: npm run db:reset   (drops & recreates schema, then seeds)
 */
const bcrypt = require('bcrypt');
const env = require('../src/config/env');
const { PERMISSIONS, ROLES } = require('../src/config/rbac');
const m = require('../src/models');
const { connectMongo, mongoose } = require('../src/db/mongo');
const AuditLog = require('../src/mongo/AuditLog');
const Notification = require('../src/mongo/Notification');

const STUDENTS = Number(process.env.SEED_STUDENTS || 20000);
const PASSWORD = process.env.SEED_PASSWORD || 'Password@123';
const BATCHES = [2025, 2026, 2027, 2028];
const DEMO_SHORTLISTED = 60;

// Deterministic PRNG so every seed produces the same data (reproducible EXPLAIN numbers).
let s = 42;
const rand = () => ((s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296);
const pick = (arr) => arr[Math.floor(rand() * arr.length)];
const FIRST = ['Aarav', 'Vivaan', 'Aditya', 'Ananya', 'Diya', 'Ishaan', 'Kavya', 'Rohan', 'Saanvi', 'Arjun', 'Meera', 'Kabir', 'Priya', 'Rahul', 'Sneha', 'Vikram', 'Neha', 'Aman', 'Pooja', 'Karan', 'Riya', 'Siddharth', 'Tanvi', 'Yash'];
const LAST = ['Sharma', 'Verma', 'Gupta', 'Kaushal', 'Singh', 'Patel', 'Reddy', 'Iyer', 'Nair', 'Mehta', 'Joshi', 'Kapoor', 'Malhotra', 'Bansal', 'Chopra', 'Das', 'Rao', 'Mishra'];

function cgpa() {
  // Roughly normal around 7.3, clamped to [5, 10]
  const v = 7.3 + (rand() + rand() + rand() - 1.5) * 1.6;
  return Math.min(10, Math.max(5, Math.round(v * 100) / 100));
}

async function inChunks(rows, size, fn) {
  for (let i = 0; i < rows.length; i += size) await fn(rows.slice(i, i + size));
}

async function main() {
  await m.sequelize.authenticate();
  const t0 = Date.now();
  console.log(`Seeding ${STUDENTS} students...`);

  /* ---- RBAC ---- */
  const perms = await m.Permission.bulkCreate(Object.entries(PERMISSIONS).map(([code, description]) => ({ code, description })), { returning: true });
  const permId = Object.fromEntries(perms.map((p) => [p.code, p.id]));
  const roles = {};
  for (const [name, def] of Object.entries(ROLES)) {
    roles[name] = await m.Role.create({ name, description: def.description });
    await m.RolePermission.bulkCreate(def.permissions.map((code) => ({ roleId: roles[name].id, permissionId: permId[code] })));
  }

  const fastHash = await bcrypt.hash(PASSWORD, env.bcryptRounds);

  /* ---- TPO ---- */
  await m.User.create({ email: 'tpo@campus.edu', fullName: 'Dr. Placement Officer', passwordHash: fastHash, roleId: roles.TPO_ADMIN.id });

  /* ---- companies & recruiters ---- */
  const companyDefs = [
    ['Acme Technologies', 'Software', 'https://acme.example.com'],
    ['Globex Corporation', 'Consulting', 'https://globex.example.com'],
    ['Initech Systems', 'Software', 'https://initech.example.com'],
    ['Umbrella Analytics', 'Data & AI', 'https://umbrella.example.com'],
    ['Stark Industries', 'Hardware', 'https://stark.example.com'],
    ['Wayne Fintech', 'Finance', 'https://wayne.example.com'],
    ['Hooli Cloud', 'Cloud', 'https://hooli.example.com'],
    ['Soylent Foods', 'FMCG', 'https://soylent.example.com'],
  ];
  const companies = await m.Company.bulkCreate(companyDefs.map(([name, industry, website]) => ({ name, industry, website })), { returning: true });
  const recruiterUsers = [];
  for (const c of companies) {
    const slug = c.name.split(' ')[0].toLowerCase();
    const u = await m.User.create({ email: `recruiter@${slug}.com`, fullName: `${c.name.split(' ')[0]} Recruiter`, passwordHash: fastHash, roleId: roles.RECRUITER.id });
    await m.Recruiter.create({ userId: u.id, companyId: c.id, designation: 'Talent Acquisition Lead' });
    recruiterUsers.push(u);
  }

  /* ---- students (bulk) ---- */
  const studentRows = [];
  const userRows = [];
  for (let i = 1; i <= STUDENTS; i++) {
    const fullName = `${pick(FIRST)} ${pick(LAST)}`;
    userRows.push({ email: `student${i}@campus.edu`, fullName, passwordHash: fastHash, roleId: roles.STUDENT.id });
  }
  const createdUsers = [];
  await inChunks(userRows, 2000, async (chunk) => {
    createdUsers.push(...(await m.User.bulkCreate(chunk, { returning: ['id'] })));
  });
  createdUsers.forEach((u, idx) => {
    const i = idx + 1;
    const demo = i <= DEMO_SHORTLISTED;
    studentRows.push({
      userId: u.id,
      rollNo: `R${String(i).padStart(6, '0')}`,
      branch: demo ? 'CSE' : pick(m.BRANCHES),
      batch: demo ? 2026 : pick(BATCHES),
      cgpa: demo ? 8.5 : cgpa(),
      backlogs: demo ? 0 : rand() < 0.75 ? 0 : Math.floor(rand() * 5) + 1,
      phone: `9${String(Math.floor(rand() * 1e9)).padStart(9, '0')}`,
    });
  });
  const students = [];
  await inChunks(studentRows, 2000, async (chunk) => {
    students.push(...(await m.Student.bulkCreate(chunk, { returning: true })));
  });
  console.log(`  ${students.length} students (${((Date.now() - t0) / 1000).toFixed(1)}s)`);

  /* ---- jobs ---- */
  const titles = ['Software Engineer', 'Data Analyst', 'Associate Consultant', 'Graduate Engineer Trainee', 'Backend Developer', 'Frontend Developer', 'ML Engineer', 'Business Analyst', 'Cloud Engineer', 'QA Engineer'];
  const now = Date.now();
  const day = 24 * 3600 * 1000;
  const jobs = [];
  for (let j = 0; j < 60; j++) {
    const company = companies[j % companies.length];
    const recruiter = recruiterUsers[j % companies.length];
    const status = j < 40 ? 'OPEN' : j < 48 ? 'CLOSED' : j < 56 ? 'PENDING_APPROVAL' : 'REJECTED';
    const job = await m.Job.create({
      companyId: company.id,
      createdById: recruiter.id,
      title: pick(titles),
      description: `Join ${company.name} as part of our campus hiring programme. You will work with experienced mentors on production systems.`,
      location: pick(['Bengaluru', 'Pune', 'Hyderabad', 'Gurugram', 'Remote', 'Chennai']),
      ctcLpa: Math.round((4 + rand() * 26) * 100) / 100,
      minCgpa: pick([6, 6.5, 7, 7.5, 8]),
      maxBacklogs: pick([0, 0, 1, 2]),
      batch: pick([2026, 2026, 2027]),
      deadline: new Date(now + (status === 'CLOSED' ? -5 : 10 + Math.floor(rand() * 30)) * day),
      status,
    });
    const branches = [...new Set([pick(m.BRANCHES), pick(m.BRANCHES), 'CSE', pick(m.BRANCHES)])];
    await m.JobBranch.bulkCreate(branches.map((branch) => ({ jobId: job.id, branch })));
    jobs.push({ job, branches });
  }

  /* ---- applications ---- */
  const statuses = ['APPLIED', 'APPLIED', 'APPLIED', 'SHORTLISTED', 'INTERVIEWED', 'OFFERED', 'REJECTED', 'REJECTED'];
  const appRows = [];
  const seen = new Set();
  const openOrClosed = jobs.filter(({ job }) => ['OPEN', 'CLOSED'].includes(job.status));
  // Each job receives applications from ~70% of the students who are actually eligible for it,
  // so the applications table is large enough (tens of thousands of rows) for its indexes to matter.
  const pool = students.slice(DEMO_SHORTLISTED);
  for (const { job, branches } of openOrClosed) {
    for (const st of pool) {
      if (st.batch !== job.batch || !branches.includes(st.branch) || Number(st.cgpa) < Number(job.minCgpa) || st.backlogs > job.maxBacklogs) continue;
      if (rand() > 0.7) continue;
      const key = `${job.id}:${st.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      appRows.push({ jobId: job.id, studentId: st.id, status: pick(statuses) });
    }
  }
  await inChunks(appRows, 2000, (chunk) => m.Application.bulkCreate(chunk));
  console.log(`  ${appRows.length} applications`);

  /* ---- concurrency demo job ---- */
  const demoCompany = companies[0];
  const demoJob = await m.Job.create({
    companyId: demoCompany.id,
    createdById: recruiterUsers[0].id,
    title: 'Concurrency Demo - SDE Intern',
    description: 'Seeded job used to demonstrate transaction-protected interview slot booking. 60 shortlisted applicants compete for a handful of slots.',
    location: 'Bengaluru',
    ctcLpa: 12,
    minCgpa: 7,
    maxBacklogs: 0,
    batch: 2026,
    deadline: new Date(now + 30 * day),
    status: 'OPEN',
  });
  await m.JobBranch.create({ jobId: demoJob.id, branch: 'CSE' });
  await m.Application.bulkCreate(students.slice(0, DEMO_SHORTLISTED).map((st) => ({ jobId: demoJob.id, studentId: st.id, status: 'SHORTLISTED' })));
  const slotStart = new Date(now + 3 * day);
  slotStart.setUTCHours(4, 30, 0, 0);
  for (let i = 0; i < 6; i++) {
    const start = new Date(slotStart.getTime() + i * 45 * 60 * 1000);
    await m.InterviewSlot.create({
      jobId: demoJob.id,
      startTime: start,
      endTime: new Date(start.getTime() + 30 * 60 * 1000),
      mode: i % 2 ? 'ONSITE' : 'ONLINE',
      location: i % 2 ? 'Placement Cell, Room 101' : 'https://meet.example.com/acme-demo',
      createdById: recruiterUsers[0].id,
    });
  }

  await m.sequelize.query('ANALYZE');

  /* ---- MongoDB: clear logs from previous runs ---- */
  try {
    await connectMongo();
    await AuditLog.collection.deleteMany({});
    await Notification.collection.deleteMany({});
    await AuditLog.syncIndexes();
    await Notification.syncIndexes();
    await AuditLog.create({ action: 'DATABASE_SEEDED', entity: 'system', entityId: 'seed', changes: { students: STUDENTS, applications: appRows.length } });
    await mongoose.disconnect();
  } catch (err) {
    console.warn('  MongoDB not reachable, skipped clearing logs:', err.message);
  }

  console.log(`Done in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  console.log(`
Accounts (password for all: ${PASSWORD})
  TPO admin : tpo@campus.edu
  Recruiter : recruiter@acme.com   (owns "Concurrency Demo - SDE Intern", job id ${demoJob.id})
  Recruiter : recruiter@globex.com, recruiter@initech.com, ...
  Student   : student1@campus.edu ... student${STUDENTS}@campus.edu
              student1..student${DEMO_SHORTLISTED} are SHORTLISTED for the demo job
`);
  await m.sequelize.close();
}

main().catch(async (err) => {
  console.error(err);
  await m.sequelize.close().catch(() => {});
  process.exit(1);
});
