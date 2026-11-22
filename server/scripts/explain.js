'use strict';
/**
 * Before/after EXPLAIN ANALYZE for the two hottest queries.
 *
 *  1. Eligibility filter used by recruiters/TPO on GET /students
 *     (branch + batch equality, CGPA range, sorted by CGPA)
 *  2. A student's "My applications" list (applications by student_id)
 *
 * For each, the supporting index is dropped, the plan captured, the index
 * recreated, and the plan captured again. Output is printed and written to
 * docs/explain-output.txt for the report.
 *
 * Run after seeding:  npm run explain
 */
const fs = require('fs');
const path = require('path');
const { sequelize } = require('../src/models');

const CASES = [
  {
    title: 'Eligibility filter: CSE, batch 2026, CGPA >= 8.5, no backlogs (GET /students)',
    index: 'idx_students_eligibility',
    create: 'CREATE INDEX idx_students_eligibility ON students (branch, batch, cgpa)',
    sql: `SELECT id, roll_no, branch, batch, cgpa, backlogs
            FROM students
           WHERE branch = 'CSE' AND batch = 2026 AND cgpa >= 8.5 AND backlogs <= 0
           ORDER BY cgpa DESC
           LIMIT 20`,
  },
  {
    title: "A student's own applications (GET /applications/me)",
    index: 'idx_applications_student_id',
    create: 'CREATE INDEX idx_applications_student_id ON applications (student_id)',
    // student_id is filled in at runtime with a student who has several applications
    sql: `SELECT a.id, a.status, a.job_id FROM applications a WHERE a.student_id = :studentId ORDER BY a.created_at DESC`,
  },
];

async function plan(sql) {
  const rows = await sequelize.query(`EXPLAIN (ANALYZE, BUFFERS) ${sql}`, { type: sequelize.QueryTypes.SELECT });
  return rows.map((r) => r['QUERY PLAN']).join('\n');
}

const execTime = (p) => Number((p.match(/Execution Time: ([\d.]+) ms/) || [])[1]);
// Top-level "Buffers: shared hit=N read=M" line of the plan = total pages touched.
const buffers = (p) => {
  const m = p.match(/Buffers: shared(?: hit=(\d+))?(?: read=(\d+))?/);
  return m ? Number(m[1] || 0) + Number(m[2] || 0) : NaN;
};

(async () => {
  await sequelize.authenticate();
  const [{ count }] = await sequelize.query('SELECT COUNT(*)::int AS count FROM students', { type: sequelize.QueryTypes.SELECT });
  const [{ apps }] = await sequelize.query('SELECT COUNT(*)::int AS apps FROM applications', { type: sequelize.QueryTypes.SELECT });
  const [{ student_id: studentId }] = await sequelize.query(
    'SELECT student_id FROM applications GROUP BY student_id ORDER BY COUNT(*) DESC, student_id LIMIT 1',
    { type: sequelize.QueryTypes.SELECT }
  );
  let out = `EXPLAIN ANALYZE before/after indexing\nGenerated: ${new Date().toISOString()}\nstudents table rows: ${count}\napplications table rows: ${apps}\n`;

  for (const c of CASES) {
    c.sql = c.sql.replace(':studentId', String(Number(studentId)));
    await sequelize.query(`DROP INDEX IF EXISTS ${c.index}`);
    await sequelize.query('ANALYZE');
    await plan(c.sql); // warm the cache so both runs are compared fairly
    const before = await plan(c.sql);

    await sequelize.query(c.create);
    await sequelize.query('ANALYZE');
    await plan(c.sql);
    const after = await plan(c.sql);

    const b = execTime(before);
    const a = execTime(after);
    out += `\n${'='.repeat(100)}\n${c.title}\n${'='.repeat(100)}\n${c.sql.replace(/\s+/g, ' ').trim()}\n`;
    out += `\n--- BEFORE (no ${c.index}) ---\n${before}\n`;
    out += `\n--- AFTER (with ${c.index}) ---\n${after}\n`;
    const bb = buffers(before);
    const ab = buffers(after);
    out += `\nSummary: ${b.toFixed(3)} ms -> ${a.toFixed(3)} ms (${(b / a).toFixed(1)}x faster); `;
    out += `buffers read ${bb} -> ${ab} (${(bb / ab).toFixed(1)}x fewer pages)\n`;
  }

  console.log(out);
  const file = path.join(__dirname, '..', '..', 'docs', 'explain-output.txt');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, out);
  console.log(`Written to ${path.relative(process.cwd(), file)}`);
  await sequelize.close();
})().catch(async (err) => {
  console.error(err);
  await sequelize.close().catch(() => {});
  process.exit(1);
});
