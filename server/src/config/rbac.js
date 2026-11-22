'use strict';
/**
 * Source of truth for the seed data of roles, permissions and their mapping.
 * At runtime the API reads these from the role_permissions table, never from
 * this file - so permissions can be changed in the database without a deploy.
 */

const PERMISSIONS = {
  // own profile (students)
  'profile:read_own': 'Read own student profile',
  'profile:update_own': 'Update own student profile',
  'resume:upload': 'Upload own resume',
  // students directory
  'student:read': 'Browse and filter student records',
  'student:update': 'Correct academic records (CGPA, backlogs, branch, batch)',
  // jobs
  'job:read': 'View job postings',
  'job:create': 'Create job postings',
  'job:update_own': 'Edit or close postings of own company',
  'job:approve': 'Approve or reject job postings',
  // applications
  'application:create': 'Apply to a job',
  'application:read_own': 'View own applications',
  'application:read_job': 'View applications to own company jobs',
  'application:read_all': 'View every application',
  'application:transition': 'Move an application through its lifecycle',
  // interview scheduling
  'slot:read': 'View interview slots',
  'slot:manage': 'Create and delete interview slots for own company jobs',
  'slot:book': 'Book an interview slot',
  // administration
  'company:manage': 'Create and edit companies',
  'user:manage': 'Create, list and deactivate user accounts',
  'audit:read': 'Read the audit trail',
  'stats:read': 'View placement statistics',
};

const ROLES = {
  STUDENT: {
    description: 'Student looking for placement',
    permissions: [
      'profile:read_own',
      'profile:update_own',
      'resume:upload',
      'job:read',
      'application:create',
      'application:read_own',
      'slot:read',
      'slot:book',
    ],
  },
  RECRUITER: {
    description: 'Company recruiter',
    permissions: [
      'student:read',
      'job:read',
      'job:create',
      'job:update_own',
      'application:read_job',
      'application:transition',
      'slot:read',
      'slot:manage',
    ],
  },
  TPO_ADMIN: {
    description: 'Training & Placement Officer (administrator)',
    permissions: [
      'student:read',
      'student:update',
      'job:read',
      'job:approve',
      'application:read_all',
      'application:transition',
      'slot:read',
      'company:manage',
      'user:manage',
      'audit:read',
      'stats:read',
    ],
  },
};

module.exports = { PERMISSIONS, ROLES };
