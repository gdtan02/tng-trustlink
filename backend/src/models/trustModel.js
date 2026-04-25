import { randomUUID } from 'crypto';
import { config } from '../config/index.js';
import { query } from '../db/pgClient.js';
import { memDb } from '../db/memoryStore.js';

const usePg = () => config.pg.enabled;

export async function createTrustRequest({ sender_id, receiver_id, relationship }) {
  if (!usePg()) return memDb.createTrustRequest({ sender_id, receiver_id, relationship });
  const id = randomUUID();
  const { rows } = await query(
    `INSERT INTO trust_requests (id, sender_id, receiver_id, relationship, status)
     VALUES ($1,$2,$3,$4,'pending') RETURNING *`,
    [id, sender_id, receiver_id, relationship || null]
  );
  return rows[0];
}

export async function getTrustRequest(id) {
  if (!usePg()) return memDb.getTrustRequest(id);
  const { rows } = await query('SELECT * FROM trust_requests WHERE id = $1', [id]);
  return rows[0] || null;
}

export async function setTrustRequestStatus(id, status) {
  if (!usePg()) return memDb.updateTrustRequestStatus(id, status);
  const { rows } = await query(
    `UPDATE trust_requests SET status=$2, responded_at=NOW() WHERE id=$1 RETURNING *`,
    [id, status]
  );
  return rows[0] || null;
}

export async function listTrustRequests({ userId, status } = {}) {
  if (!usePg()) return memDb.listTrustRequests({ userId, status });
  const where = [];
  const params = [];
  if (userId) {
    params.push(userId);
    where.push(`(sender_id = $${params.length} OR receiver_id = $${params.length})`);
  }
  if (status) { params.push(status); where.push(`status = $${params.length}`); }
  const sql = 'SELECT * FROM trust_requests' + (where.length ? ` WHERE ${where.join(' AND ')}` : '') +
              ' ORDER BY created_at DESC';
  const { rows } = await query(sql, params);
  return rows;
}

export async function listAcceptedEdges(userId) {
  if (!usePg()) return memDb.listAcceptedTrustEdges(userId);
  const { rows } = await query(
    `SELECT * FROM trust_requests
     WHERE status='accepted' AND (sender_id=$1 OR receiver_id=$1)`,
    [userId]
  );
  return rows;
}
