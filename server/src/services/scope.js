'use strict';
const { Recruiter, Student, Job } = require('../models');
const ApiError = require('../utils/ApiError');
const { can } = require('../middleware/authorize');

/**
 * Contextual authorisation helpers. RBAC answers "may a recruiter change
 * application status at all?"; these answer "may THIS recruiter change THIS
 * application?" (only for jobs of their own company).
 */

async function recruiterCompanyId(userId) {
  const r = await Recruiter.findOne({ where: { userId } });
  return r ? r.companyId : null;
}

async function studentForUser(userId) {
  return Student.findOne({ where: { userId } });
}

/**
 * Load a job and verify the caller may manage it (TPO-style global permission
 * or recruiter of the owning company).
 */
async function loadManageableJob(req, jobId, { globalPermission } = {}) {
  const job = await Job.findByPk(jobId);
  if (!job) throw ApiError.notFound('Job');
  if (globalPermission && can(req, globalPermission)) return job;
  const companyId = await recruiterCompanyId(req.user.id);
  if (!companyId || companyId !== job.companyId) {
    throw ApiError.forbidden('This job belongs to another company');
  }
  return job;
}

/** Eligibility rules for a student applying to a job. Returns a list of failed rules. */
function eligibilityProblems(student, job, branches) {
  const problems = [];
  if (Number(student.cgpa) < Number(job.minCgpa)) problems.push(`CGPA ${student.cgpa} is below the minimum ${job.minCgpa}`);
  if (student.backlogs > job.maxBacklogs) problems.push(`${student.backlogs} backlog(s) exceeds the maximum ${job.maxBacklogs}`);
  if (student.batch !== job.batch) problems.push(`Job is for batch ${job.batch}, you are batch ${student.batch}`);
  if (branches.length && !branches.includes(student.branch)) problems.push(`Branch ${student.branch} is not eligible`);
  return problems;
}

module.exports = { recruiterCompanyId, studentForUser, loadManageableJob, eligibilityProblems };
