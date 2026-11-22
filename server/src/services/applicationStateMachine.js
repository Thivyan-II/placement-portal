'use strict';
/**
 * Application lifecycle, enforced on the server:
 *
 *   APPLIED ──► SHORTLISTED ──► INTERVIEWED ──► OFFERED
 *      │             │               │
 *      └─────────────┴───────────────┴──────► REJECTED
 *
 * OFFERED and REJECTED are terminal. Any other transition is refused with
 * 409 INVALID_TRANSITION. The table is data, not a chain of if-statements,
 * so the rules can be read (and documented) in one place.
 */
const TRANSITIONS = Object.freeze({
  APPLIED: ['SHORTLISTED', 'REJECTED'],
  SHORTLISTED: ['INTERVIEWED', 'REJECTED'],
  INTERVIEWED: ['OFFERED', 'REJECTED'],
  OFFERED: [],
  REJECTED: [],
});

function canTransition(from, to) {
  return (TRANSITIONS[from] || []).includes(to);
}

function allowedNext(from) {
  return TRANSITIONS[from] || [];
}

module.exports = { TRANSITIONS, canTransition, allowedNext };
