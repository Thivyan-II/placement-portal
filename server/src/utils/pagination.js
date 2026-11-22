'use strict';
const Joi = require('joi');

/** Common query-string schema fragment for paginated list endpoints. */
const paginationSchema = {
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(20),
};

/**
 * Turn "?sort=-cgpa" into a Sequelize order clause, restricted to an allow-list
 * mapping public sort keys to model attributes (never trust raw column names).
 */
function toOrder(sort, allowed, fallback) {
  const raw = sort || fallback;
  const desc = raw.startsWith('-');
  const key = desc ? raw.slice(1) : raw;
  const column = allowed[key];
  if (!column) return [[allowed[fallback.replace('-', '')], fallback.startsWith('-') ? 'DESC' : 'ASC']];
  return [[...(Array.isArray(column) ? column : [column]), desc ? 'DESC' : 'ASC']];
}

function sortSchema(allowedKeys, def) {
  const values = allowedKeys.flatMap((k) => [k, `-${k}`]);
  return Joi.string().valid(...values).default(def);
}

/** Uniform list envelope: the client needs total and hasNext to render pagers. */
function paginate({ rows, count }, page, limit) {
  const totalPages = Math.max(1, Math.ceil(count / limit));
  return {
    data: rows,
    meta: { page, limit, total: count, totalPages, hasNext: page < totalPages, hasPrev: page > 1 },
  };
}

module.exports = { paginationSchema, toOrder, sortSchema, paginate };
