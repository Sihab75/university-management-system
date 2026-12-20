const express = require('express');
const { pool } = require('../../config/db');
const { labEquipmentSelect } = require('../lab-equipment/lab-equipment.data');

const router = express.Router();
const fields = ['name', 'total_qty', 'available_qty', 'condition'];
const columns = {
  name: 'name',
  total_qty: 'total_qty',
  available_qty: 'available_qty',
  condition: '`condition`'
};

function requestError(status, message, code = 'INVALID_INPUT') {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  return error;
}

function requireBody(body, partial) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw requestError(400, 'A JSON object is required');
  }
  const unknown = Object.keys(body).filter((field) => !fields.includes(field));
  if (unknown.length) throw requestError(400, `Fields cannot be changed: ${unknown.join(', ')}`);
  if (!partial) {
    const missing = fields.filter((field) => body[field] === undefined);
    if (missing.length) throw requestError(400, `Missing required fields: ${missing.join(', ')}`);
  } else if (!fields.some((field) => Object.prototype.hasOwnProperty.call(body, field))) {
    throw requestError(400, 'At least one permitted field is required');
  }
}

function requiredText(value, label, maxLength) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > maxLength) {
    throw requestError(400, `${label} is required and must be at most ${maxLength} characters`);
  }
  return value.trim();
}

function quantity(value, label) {
  if (typeof value !== 'number' && (typeof value !== 'string' || !value.trim())) {
    throw requestError(400, `${label} must be a non-negative integer`);
  }
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 0) {
    throw requestError(400, `${label} must be a non-negative integer`);
  }
  return parsed;
}

function normalizeFields(body, partial = false) {
  requireBody(body, partial);
  const result = {};
  if (Object.prototype.hasOwnProperty.call(body, 'name')) result.name = requiredText(body.name, 'Name', 100);
  if (Object.prototype.hasOwnProperty.call(body, 'total_qty')) result.total_qty = quantity(body.total_qty, 'Total quantity');
  if (Object.prototype.hasOwnProperty.call(body, 'available_qty')) result.available_qty = quantity(body.available_qty, 'Available quantity');
  if (Object.prototype.hasOwnProperty.call(body, 'condition')) result.condition = requiredText(body.condition, 'Condition', 50);
  return result;
}

function parseId(value) {
  if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(Number(value))) {
    throw requestError(400, 'Equipment ID must be a positive integer');
  }
  return Number(value);
}

async function ensureUniqueName(connection, name, id = null) {
  const [matches] = id === null
    ? await connection.execute(
      'SELECT lab_equipment FROM lab_equipments WHERE LOWER(name) = LOWER(?) LIMIT 1 FOR UPDATE',
      [name]
    )
    : await connection.execute(
      'SELECT lab_equipment FROM lab_equipments WHERE LOWER(name) = LOWER(?) AND lab_equipment <> ? LIMIT 1 FOR UPDATE',
      [name, id]
    );
  if (matches.length) {
    throw requestError(409, 'Equipment with this name already exists', 'DUPLICATE_EQUIPMENT');
  }
}

function sendError(res, error, action) {
  if (error.status) {
    return res.status(error.status).json({ message: error.message, code: error.code });
  }
  if (error.code === 'ER_DUP_ENTRY') {
    return res.status(409).json({ message: 'Equipment with this name already exists', code: 'DUPLICATE_EQUIPMENT' });
  }
  console.error(`Lab equipment ${action} error:`, error);
  return res.status(500).json({ message: `Unable to ${action} lab equipment` });
}

router.get('/', async (req, res) => {
  try {
    const clauses = [];
    const values = [];
    if (req.query.search !== undefined && String(req.query.search).trim()) {
      const search = String(req.query.search).trim();
      if (search.length > 100) throw requestError(400, 'Search must be at most 100 characters');
      clauses.push('name LIKE ?');
      values.push(`%${search}%`);
    }
    if (req.query.condition !== undefined && String(req.query.condition).trim()) {
      const condition = String(req.query.condition).trim();
      if (condition.length > 50) throw requestError(400, 'Condition must be at most 50 characters');
      clauses.push('`condition` = ?');
      values.push(condition);
    }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const [rows] = await pool.execute(`${labEquipmentSelect} ${where} ORDER BY name, lab_equipment`, values);
    res.json(rows);
  } catch (error) {
    sendError(res, error, 'list');
  }
});

router.get('/:id', async (req, res) => {
  try {
    const id = parseId(req.params.id);
    const [rows] = await pool.execute(`${labEquipmentSelect} WHERE lab_equipment = ?`, [id]);
    if (!rows.length) return res.status(404).json({ message: 'Lab equipment record not found', code: 'NOT_FOUND' });
    res.json(rows[0]);
  } catch (error) {
    sendError(res, error, 'get');
  }
});

router.post('/', async (req, res) => {
  let connection;
  try {
    const values = normalizeFields(req.body);
    if (values.available_qty > values.total_qty) {
      throw requestError(400, 'Available quantity cannot exceed total quantity');
    }
    connection = await pool.getConnection();
    await connection.beginTransaction();
    await ensureUniqueName(connection, values.name);
    const [result] = await connection.execute(
      'INSERT INTO lab_equipments (name, total_qty, available_qty, `condition`) VALUES (?, ?, ?, ?)',
      [values.name, values.total_qty, values.available_qty, values.condition]
    );
    await connection.commit();
    const [rows] = await pool.execute(`${labEquipmentSelect} WHERE lab_equipment = ?`, [result.insertId]);
    res.status(201).json({ message: 'Lab equipment created', record: rows[0] });
  } catch (error) {
    if (connection) await connection.rollback();
    sendError(res, error, 'create');
  } finally {
    if (connection) connection.release();
  }
});

router.put('/:id', async (req, res) => {
  let connection;
  try {
    const id = parseId(req.params.id);
    const updates = normalizeFields(req.body, true);
    connection = await pool.getConnection();
    await connection.beginTransaction();
    const [records] = await connection.execute(
      `SELECT lab_equipment, name, total_qty, available_qty, \`condition\`
       FROM lab_equipments WHERE lab_equipment = ? FOR UPDATE`,
      [id]
    );
    if (!records.length) {
      await connection.rollback();
      return res.status(404).json({ message: 'Lab equipment record not found', code: 'NOT_FOUND' });
    }
    const current = records[0];
    const total = updates.total_qty ?? Number(current.total_qty);
    const available = updates.available_qty ?? Number(current.available_qty);
    if (available > total) throw requestError(400, 'Available quantity cannot exceed total quantity');
    if (updates.name !== undefined) await ensureUniqueName(connection, updates.name, id);

    const updateFields = Object.keys(updates);
    const setClause = updateFields.map((field) => `${columns[field]} = ?`).join(', ');
    await connection.execute(
      `UPDATE lab_equipments SET ${setClause} WHERE lab_equipment = ?`,
      [...updateFields.map((field) => updates[field]), id]
    );
    await connection.commit();
    const [rows] = await pool.execute(`${labEquipmentSelect} WHERE lab_equipment = ?`, [id]);
    res.json({ message: 'Lab equipment updated', record: rows[0] });
  } catch (error) {
    if (connection) await connection.rollback();
    sendError(res, error, 'update');
  } finally {
    if (connection) connection.release();
  }
});

router.delete('/:id', async (req, res) => {
  let connection;
  try {
    const id = parseId(req.params.id);
    connection = await pool.getConnection();
    await connection.beginTransaction();
    const [records] = await connection.execute(
      'SELECT lab_equipment FROM lab_equipments WHERE lab_equipment = ? FOR UPDATE',
      [id]
    );
    if (!records.length) {
      await connection.rollback();
      return res.status(404).json({ message: 'Lab equipment record not found', code: 'NOT_FOUND' });
    }
    await connection.execute('DELETE FROM lab_equipments WHERE lab_equipment = ?', [id]);
    await connection.commit();
    res.json({ message: 'Lab equipment deleted' });
  } catch (error) {
    if (connection) await connection.rollback();
    sendError(res, error, 'delete');
  } finally {
    if (connection) connection.release();
  }
});

module.exports = router;
