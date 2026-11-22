'use strict';
/**
 * Relational model (PostgreSQL via Sequelize).
 *
 * Everything that needs referential integrity or takes part in a transaction
 * lives here. Append-only, schema-flexible data (audit trail, notifications)
 * lives in MongoDB - see src/mongo.
 *
 * Index names are explicit so that scripts/explain.js can drop and recreate
 * them for the before/after EXPLAIN demonstration. Every index has a written
 * justification in docs/INDEXES.md.
 */
const { DataTypes } = require('sequelize');
const sequelize = require('../db/sequelize');

const BRANCHES = ['CSE', 'IT', 'ECE', 'EEE', 'ME', 'CE', 'MCA', 'AIML'];
const JOB_STATUSES = ['PENDING_APPROVAL', 'OPEN', 'CLOSED', 'REJECTED'];
const APPLICATION_STATUSES = ['APPLIED', 'SHORTLISTED', 'INTERVIEWED', 'OFFERED', 'REJECTED'];

/* ---------------------------------------------------------------- RBAC */

const Role = sequelize.define(
  'Role',
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    name: { type: DataTypes.STRING(30), allowNull: false, unique: true },
    description: { type: DataTypes.STRING(200) },
  },
  { tableName: 'roles', timestamps: false }
);

const Permission = sequelize.define(
  'Permission',
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    code: { type: DataTypes.STRING(60), allowNull: false, unique: true },
    description: { type: DataTypes.STRING(200) },
  },
  { tableName: 'permissions', timestamps: false }
);

const RolePermission = sequelize.define(
  'RolePermission',
  {
    roleId: { type: DataTypes.INTEGER, primaryKey: true, references: { model: 'roles', key: 'id' }, onDelete: 'CASCADE' },
    permissionId: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      references: { model: 'permissions', key: 'id' },
      onDelete: 'CASCADE',
    },
  },
  { tableName: 'role_permissions', timestamps: false }
);

/* ---------------------------------------------------------------- Users & auth */

const User = sequelize.define(
  'User',
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    email: { type: DataTypes.STRING(160), allowNull: false, unique: true },
    passwordHash: { type: DataTypes.STRING(100), allowNull: false },
    fullName: { type: DataTypes.STRING(120), allowNull: false },
    roleId: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'roles', key: 'id' } },
    isActive: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
  },
  {
    tableName: 'users',
    indexes: [{ name: 'idx_users_role_id', fields: ['role_id'] }],
    defaultScope: { attributes: { exclude: ['passwordHash'] } },
    scopes: { withPassword: { attributes: { include: ['passwordHash'] } } },
  }
);

const RefreshToken = sequelize.define(
  'RefreshToken',
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    userId: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'users', key: 'id' }, onDelete: 'CASCADE' },
    // Only a SHA-256 hash of the opaque token is stored; the raw token never touches the DB.
    tokenHash: { type: DataTypes.STRING(64), allowNull: false, unique: true },
    expiresAt: { type: DataTypes.DATE, allowNull: false },
    revokedAt: { type: DataTypes.DATE },
    replacedById: { type: DataTypes.INTEGER },
  },
  {
    tableName: 'refresh_tokens',
    updatedAt: false,
    indexes: [{ name: 'idx_refresh_tokens_user_id', fields: ['user_id'] }],
  }
);

/* ---------------------------------------------------------------- Domain */

const Company = sequelize.define(
  'Company',
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    name: { type: DataTypes.STRING(120), allowNull: false, unique: true },
    website: { type: DataTypes.STRING(200) },
    industry: { type: DataTypes.STRING(80) },
  },
  { tableName: 'companies' }
);

const Recruiter = sequelize.define(
  'Recruiter',
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    userId: {
      type: DataTypes.INTEGER,
      allowNull: false,
      unique: true,
      references: { model: 'users', key: 'id' },
      onDelete: 'CASCADE',
    },
    companyId: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'companies', key: 'id' } },
    designation: { type: DataTypes.STRING(80) },
  },
  { tableName: 'recruiters', indexes: [{ name: 'idx_recruiters_company_id', fields: ['company_id'] }] }
);

const Student = sequelize.define(
  'Student',
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    userId: {
      type: DataTypes.INTEGER,
      allowNull: false,
      unique: true,
      references: { model: 'users', key: 'id' },
      onDelete: 'CASCADE',
    },
    rollNo: { type: DataTypes.STRING(20), allowNull: false, unique: true },
    branch: { type: DataTypes.ENUM(...BRANCHES), allowNull: false },
    batch: { type: DataTypes.SMALLINT, allowNull: false }, // graduation year
    cgpa: { type: DataTypes.DECIMAL(4, 2), allowNull: false, validate: { min: 0, max: 10 } },
    backlogs: { type: DataTypes.SMALLINT, allowNull: false, defaultValue: 0, validate: { min: 0 } },
    phone: { type: DataTypes.STRING(15) },
    resumePath: { type: DataTypes.STRING(255) },
    resumeOriginalName: { type: DataTypes.STRING(255) },
    resumeUploadedAt: { type: DataTypes.DATE },
  },
  {
    tableName: 'students',
    indexes: [
      // Eligibility filter: equality on branch+batch, then range on cgpa. See docs/INDEXES.md.
      { name: 'idx_students_eligibility', fields: ['branch', 'batch', 'cgpa'] },
    ],
  }
);

const Job = sequelize.define(
  'Job',
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    companyId: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'companies', key: 'id' } },
    createdById: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'users', key: 'id' } },
    title: { type: DataTypes.STRING(120), allowNull: false },
    description: { type: DataTypes.TEXT, allowNull: false },
    location: { type: DataTypes.STRING(120) },
    ctcLpa: { type: DataTypes.DECIMAL(6, 2), allowNull: false },
    minCgpa: { type: DataTypes.DECIMAL(4, 2), allowNull: false, defaultValue: 0 },
    maxBacklogs: { type: DataTypes.SMALLINT, allowNull: false, defaultValue: 0 },
    batch: { type: DataTypes.SMALLINT, allowNull: false },
    deadline: { type: DataTypes.DATE, allowNull: false },
    status: { type: DataTypes.ENUM(...JOB_STATUSES), allowNull: false, defaultValue: 'PENDING_APPROVAL' },
    reviewedById: { type: DataTypes.INTEGER, references: { model: 'users', key: 'id' } },
    reviewedAt: { type: DataTypes.DATE },
  },
  {
    tableName: 'jobs',
    indexes: [
      { name: 'idx_jobs_status_deadline', fields: ['status', 'deadline'] },
      { name: 'idx_jobs_company_id', fields: ['company_id'] },
    ],
  }
);

// Normalised many-valued attribute: which branches may apply to a job (1NF).
const JobBranch = sequelize.define(
  'JobBranch',
  {
    jobId: { type: DataTypes.INTEGER, primaryKey: true, references: { model: 'jobs', key: 'id' }, onDelete: 'CASCADE' },
    branch: { type: DataTypes.ENUM(...BRANCHES), primaryKey: true },
  },
  { tableName: 'job_branches', timestamps: false, indexes: [{ name: 'idx_job_branches_branch', fields: ['branch'] }] }
);

const Application = sequelize.define(
  'Application',
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    jobId: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'jobs', key: 'id' }, onDelete: 'CASCADE' },
    studentId: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: { model: 'students', key: 'id' },
      onDelete: 'CASCADE',
    },
    status: { type: DataTypes.ENUM(...APPLICATION_STATUSES), allowNull: false, defaultValue: 'APPLIED' },
  },
  {
    tableName: 'applications',
    indexes: [
      // One application per student per job; also serves lookups by job_id (leftmost column).
      { name: 'uq_applications_job_student', unique: true, fields: ['job_id', 'student_id'] },
      { name: 'idx_applications_job_status', fields: ['job_id', 'status'] },
      { name: 'idx_applications_student_id', fields: ['student_id'] },
    ],
  }
);

const InterviewSlot = sequelize.define(
  'InterviewSlot',
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    jobId: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'jobs', key: 'id' }, onDelete: 'CASCADE' },
    startTime: { type: DataTypes.DATE, allowNull: false },
    endTime: { type: DataTypes.DATE, allowNull: false },
    mode: { type: DataTypes.ENUM('ONLINE', 'ONSITE'), allowNull: false, defaultValue: 'ONLINE' },
    location: { type: DataTypes.STRING(200) }, // room number or meeting link
    createdById: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'users', key: 'id' } },
  },
  {
    tableName: 'interview_slots',
    indexes: [{ name: 'idx_interview_slots_job_start', fields: ['job_id', 'start_time'] }],
    validate: {
      endAfterStart() {
        if (this.endTime <= this.startTime) throw new Error('endTime must be after startTime');
      },
    },
  }
);

const SlotBooking = sequelize.define(
  'SlotBooking',
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    // UNIQUE(slot_id) is the second line of defence against double booking:
    // even if the row lock were bypassed, the database rejects a second row.
    slotId: {
      type: DataTypes.INTEGER,
      allowNull: false,
      unique: 'uq_slot_bookings_slot_id',
      references: { model: 'interview_slots', key: 'id' },
      onDelete: 'CASCADE',
    },
    // A student books at most one slot per application (i.e. per job).
    applicationId: {
      type: DataTypes.INTEGER,
      allowNull: false,
      unique: 'uq_slot_bookings_application_id',
      references: { model: 'applications', key: 'id' },
      onDelete: 'CASCADE',
    },
  },
  { tableName: 'slot_bookings', updatedAt: false }
);

/* ---------------------------------------------------------------- Associations */

Role.belongsToMany(Permission, { through: RolePermission, foreignKey: 'roleId', otherKey: 'permissionId', as: 'permissions' });
Permission.belongsToMany(Role, { through: RolePermission, foreignKey: 'permissionId', otherKey: 'roleId' });

User.belongsTo(Role, { foreignKey: 'roleId', as: 'role' });
Role.hasMany(User, { foreignKey: 'roleId' });
User.hasMany(RefreshToken, { foreignKey: 'userId' });
User.hasOne(Student, { foreignKey: 'userId', as: 'student' });
User.hasOne(Recruiter, { foreignKey: 'userId', as: 'recruiter' });

Student.belongsTo(User, { foreignKey: 'userId', as: 'user' });
Recruiter.belongsTo(User, { foreignKey: 'userId', as: 'user' });
Recruiter.belongsTo(Company, { foreignKey: 'companyId', as: 'company' });
Company.hasMany(Recruiter, { foreignKey: 'companyId', as: 'recruiters' });

Company.hasMany(Job, { foreignKey: 'companyId', as: 'jobs' });
Job.belongsTo(Company, { foreignKey: 'companyId', as: 'company' });
Job.belongsTo(User, { foreignKey: 'createdById', as: 'createdBy' });
Job.hasMany(JobBranch, { foreignKey: 'jobId', as: 'branches' });
JobBranch.belongsTo(Job, { foreignKey: 'jobId' });

Job.hasMany(Application, { foreignKey: 'jobId', as: 'applications' });
Application.belongsTo(Job, { foreignKey: 'jobId', as: 'job' });
Student.hasMany(Application, { foreignKey: 'studentId', as: 'applications' });
Application.belongsTo(Student, { foreignKey: 'studentId', as: 'student' });

Job.hasMany(InterviewSlot, { foreignKey: 'jobId', as: 'slots' });
InterviewSlot.belongsTo(Job, { foreignKey: 'jobId', as: 'job' });
InterviewSlot.hasOne(SlotBooking, { foreignKey: 'slotId', as: 'booking' });
SlotBooking.belongsTo(InterviewSlot, { foreignKey: 'slotId', as: 'slot' });
Application.hasOne(SlotBooking, { foreignKey: 'applicationId', as: 'booking' });
SlotBooking.belongsTo(Application, { foreignKey: 'applicationId', as: 'application' });

module.exports = {
  sequelize,
  BRANCHES,
  JOB_STATUSES,
  APPLICATION_STATUSES,
  Role,
  Permission,
  RolePermission,
  User,
  RefreshToken,
  Company,
  Recruiter,
  Student,
  Job,
  JobBranch,
  Application,
  InterviewSlot,
  SlotBooking,
};
