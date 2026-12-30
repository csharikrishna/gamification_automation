// Core Artifact Lifecycle Schema
// The 17 lifecycle state names shared by the orchestrator stages and the
// publishing queue. Stages set lifecycleState directly; no transition table
// is enforced here.

const LIFECYCLE_STATES = Object.freeze({
  GENERATED: 'GENERATED',
  SIMULATED: 'SIMULATED',
  SCORED: 'SCORED',
  RENDERED: 'RENDERED',
  VALIDATED: 'VALIDATED',
  APPROVED: 'APPROVED',
  SCHEDULED: 'SCHEDULED',
  UPLOAD_PENDING: 'UPLOAD_PENDING',
  UPLOAD_IN_PROGRESS: 'UPLOAD_IN_PROGRESS',
  UPLOAD_PREFLIGHT_PASSED: 'UPLOAD_PREFLIGHT_PASSED',
  UPLOADED: 'UPLOADED',
  PROCESSING: 'PROCESSING',
  PUBLISHED: 'PUBLISHED',
  ANALYTICS_AVAILABLE: 'ANALYTICS_AVAILABLE',
  FAILED: 'FAILED',
  RETRY_PENDING: 'RETRY_PENDING',
  REJECTED: 'REJECTED'
});

module.exports = {
  LIFECYCLE_STATES
};
