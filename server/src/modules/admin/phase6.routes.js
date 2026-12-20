const express = require('express');
const { pool } = require('../../config/db');

const router = express.Router();

function requestError(status, message, code = 'INVALID_INPUT') {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  return error;
}

function requireBody(body, allowed, required = []) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw requestError(400, 'A JSON object is required');
  }
  const unknown = Object.keys(body).filter((key) => !allowed.includes(key));
  if (unknown.length) throw requestError(400, `Fields are not accepted: ${unknown.join(', ')}`);
  const missing = required.filter((key) => !Object.prototype.hasOwnProperty.call(body, key));
  if (missing.length) throw requestError(400, `Missing required fields: ${missing.join(', ')}`);
  return body;
}

function parseId(value, label) {
  if (!/^[1-9]\d*$/.test(String(value)) || !Number.isSafeInteger(Number(value)) || Number(value) > 4294967295) {
    throw requestError(400, `${label} must be a positive integer`);
  }
  return Number(value);
}

function optionalQueryId(value, label) {
  return value === undefined || value === '' ? null : parseId(value, label);
}

function text(value, label, maxLength, { optional = false } = {}) {
  if (optional && (value === null || value === undefined || value === '')) return null;
  if (typeof value !== 'string' || !value.trim() || value.trim().length > maxLength) {
    throw requestError(400, `${label} is required and must be at most ${maxLength} characters`);
  }
  return value.trim();
}

function decimal(value, label, { minimum = 0, maximum = 99999999.99, exclusiveMinimum = false } = {}) {
  if ((typeof value !== 'number' && typeof value !== 'string') ||
      (typeof value === 'string' && !value.trim())) {
    throw requestError(400, `${label} must be a valid number`);
  }
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed > maximum ||
      (exclusiveMinimum ? parsed <= minimum : parsed < minimum)) {
    throw requestError(400, `${label} must be ${exclusiveMinimum ? 'greater than' : 'at least'} ${minimum} and no greater than ${maximum}`);
  }
  if (Math.abs(parsed * 100 - Math.round(parsed * 100)) > 1e-8) {
    throw requestError(400, `${label} must have at most two decimal places`);
  }
  return parsed;
}

function positiveInteger(value, label, allowZero = false) {
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed > 4294967295 || (allowZero ? parsed < 0 : parsed <= 0)) {
    throw requestError(400, `${label} must be a ${allowZero ? 'non-negative' : 'positive'} whole number`);
  }
  return parsed;
}

function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function date(value, label) {
  if (!validDate(value)) throw requestError(400, `${label} must be a valid YYYY-MM-DD date`);
  return value;
}

function dateRange(issueDate, dueDate) {
  if (dueDate < issueDate) throw requestError(400, 'Due date cannot precede issue date');
}

async function transaction(work) {
  const connection = await pool.getConnection();
  let active = false;
  try {
    await connection.beginTransaction();
    active = true;
    const result = await work(connection);
    await connection.commit();
    active = false;
    return result;
  } catch (error) {
    if (active) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error('Phase 6 transaction rollback failed:', rollbackError);
      }
    }
    throw error;
  } finally {
    connection.release();
  }
}

function sendError(res, error, operation, entity) {
  if (error.status) return res.status(error.status).json({ message: error.message, code: error.code });
  if (error.code === 'ER_DUP_ENTRY') {
    return res.status(409).json({ message: `A ${entity.toLowerCase()} with these key values already exists`, code: 'DUPLICATE_RECORD' });
  }
  if (error.code === 'ER_NO_REFERENCED_ROW_2') {
    return res.status(400).json({ message: 'A selected related record does not exist', code: 'INVALID_REFERENCE' });
  }
  if (error.code === 'ER_ROW_IS_REFERENCED_2' || error.code === 'ER_ROW_IS_REFERENCED') {
    return res.status(409).json({ message: `${entity} has dependent records; deletion is blocked.`, code: 'DEPENDENT_RECORDS' });
  }
  if (error.code === 'ER_CHECK_CONSTRAINT_VIOLATED' || error.code === 'ER_DATA_OUT_OF_RANGE' ||
      error.code === 'ER_TRUNCATED_WRONG_VALUE' || error.code === 'ER_WARN_DATA_OUT_OF_RANGE' ||
      error.code === 'ER_SIGNAL_EXCEPTION') {
    return res.status(400).json({ message: 'The supplied values violate the database constraints', code: 'INVALID_INPUT' });
  }
  console.error(`Phase 6 ${operation.toLowerCase()} ${entity.toLowerCase()} error:`, error);
  return res.status(500).json({ message: `Unable to ${operation.toLowerCase()} ${entity.toLowerCase()}` });
}

function sendNotFound(res, entity) {
  return res.status(404).json({ message: `${entity} not found`, code: 'NOT_FOUND' });
}

function invoiceStatus(total, paid) {
  if (Math.round(paid * 100) >= Math.round(total * 100)) return 'Paid';
  return Math.round(paid * 100) > 0 ? 'Partially Paid' : 'Unpaid';
}

async function requireStudent(connection, studentId, lock = false) {
  const [rows] = await connection.execute(
    `SELECT student_id FROM students WHERE student_id = ? LIMIT 1${lock ? ' FOR UPDATE' : ''}`,
    [studentId]
  );
  if (!rows.length) throw requestError(400, 'Selected student does not exist', 'INVALID_REFERENCE');
}

async function requireUser(connection, userId, lock = false) {
  const [rows] = await connection.execute(
    `SELECT user_id FROM users WHERE user_id = ? LIMIT 1${lock ? ' FOR UPDATE' : ''}`,
    [userId]
  );
  if (!rows.length) throw requestError(400, 'Selected user does not exist', 'INVALID_REFERENCE');
}

const studentOptionsSql = `
  SELECT st.student_id, st.student_id_no, st.user_id, u.name, u.email
  FROM students st
  JOIN users u ON u.user_id = st.user_id
  JOIN roles r ON r.role_id = u.role_id
  WHERE r.name = 'Student'
  ORDER BY st.student_id_no`;

router.get('/options/students', async (_req, res) => {
  try {
    const [rows] = await pool.query(studentOptionsSql);
    res.json(rows);
  } catch (error) {
    sendError(res, error, 'Get', 'Student options');
  }
});

const invoiceSelect = `
  SELECT i.invoice_id, i.student_id,
         DATE_FORMAT(i.issue_date, '%Y-%m-%d') AS issue_date,
         DATE_FORMAT(i.due_date, '%Y-%m-%d') AS due_date,
         i.total_amount, i.status,
         st.student_id_no, u.name AS student_name,
         COALESCE((SELECT SUM(p.amount_paid) FROM payments p WHERE p.invoice_id = i.invoice_id), 0) AS paid_amount,
         i.total_amount - COALESCE((SELECT SUM(p.amount_paid) FROM payments p WHERE p.invoice_id = i.invoice_id), 0) AS outstanding_balance
  FROM invoices i
  JOIN students st ON st.student_id = i.student_id
  JOIN users u ON u.user_id = st.user_id`;

function invoiceFields(body, partial) {
  const allowed = ['student_id', 'issue_date', 'due_date', 'total_amount'];
  requireBody(body, allowed, partial ? [] : allowed);
  if (partial && !allowed.some((field) => Object.prototype.hasOwnProperty.call(body, field))) {
    throw requestError(400, 'At least one permitted field is required');
  }
  const fields = {};
  if (Object.prototype.hasOwnProperty.call(body, 'student_id')) {
    fields.student_id = parseId(body.student_id, 'Student ID');
  }
  if (Object.prototype.hasOwnProperty.call(body, 'issue_date')) fields.issue_date = date(body.issue_date, 'Issue date');
  if (Object.prototype.hasOwnProperty.call(body, 'due_date')) fields.due_date = date(body.due_date, 'Due date');
  if (Object.prototype.hasOwnProperty.call(body, 'total_amount')) {
    fields.total_amount = decimal(body.total_amount, 'Invoice amount');
  }
  return fields;
}

router.get('/invoices', async (req, res) => {
  try {
    const clauses = [];
    const values = [];
    const studentId = optionalQueryId(req.query.student_id, 'Student ID');
    if (studentId) {
      clauses.push('i.student_id = ?');
      values.push(studentId);
    }
    if (req.query.status !== undefined && String(req.query.status).trim()) {
      const status = text(String(req.query.status), 'Status', 20);
      clauses.push('i.status = ?');
      values.push(status);
    }
    if (req.query.search !== undefined && String(req.query.search).trim()) {
      const search = String(req.query.search).trim();
      if (search.length > 100) throw requestError(400, 'Search must be at most 100 characters');
      clauses.push('(st.student_id_no LIKE ? OR u.name LIKE ? OR CAST(i.invoice_id AS CHAR) LIKE ?)');
      values.push(`%${search}%`, `%${search}%`, `%${search}%`);
    }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const [rows] = await pool.execute(
      `${invoiceSelect} ${where} ORDER BY i.issue_date DESC, i.invoice_id DESC`,
      values
    );
    res.json(rows);
  } catch (error) {
    sendError(res, error, 'Get', 'Invoice');
  }
});

router.get('/invoices/:invoice_id', async (req, res) => {
  try {
    const invoiceId = parseId(req.params.invoice_id, 'Invoice ID');
    const [rows] = await pool.execute(`${invoiceSelect} WHERE i.invoice_id = ?`, [invoiceId]);
    if (!rows.length) return sendNotFound(res, 'Invoice');
    res.json(rows[0]);
  } catch (error) {
    sendError(res, error, 'Get', 'Invoice');
  }
});

router.post('/invoices', async (req, res) => {
  try {
    const fields = invoiceFields(req.body, false);
    dateRange(fields.issue_date, fields.due_date);
    const result = await transaction(async (connection) => {
      await requireStudent(connection, fields.student_id);
      const [inserted] = await connection.execute(
        'INSERT INTO invoices (student_id, issue_date, due_date, total_amount, status) VALUES (?, ?, ?, ?, ?)',
        [fields.student_id, fields.issue_date, fields.due_date, fields.total_amount, invoiceStatus(fields.total_amount, 0)]
      );
      return inserted.insertId;
    });
    const [rows] = await pool.execute(`${invoiceSelect} WHERE i.invoice_id = ?`, [result]);
    res.status(201).json({ message: 'Invoice created', record: rows[0] });
  } catch (error) {
    sendError(res, error, 'Create', 'Invoice');
  }
});

router.put('/invoices/:invoice_id', async (req, res) => {
  try {
    const invoiceId = parseId(req.params.invoice_id, 'Invoice ID');
    const fields = invoiceFields(req.body, true);
    const updated = await transaction(async (connection) => {
      const [invoices] = await connection.execute(
        `SELECT invoice_id, student_id,
                DATE_FORMAT(issue_date, '%Y-%m-%d') AS issue_date,
                DATE_FORMAT(due_date, '%Y-%m-%d') AS due_date,
                total_amount
         FROM invoices WHERE invoice_id = ? FOR UPDATE`,
        [invoiceId]
      );
      if (!invoices.length) return false;
      const current = invoices[0];
      const issueDate = fields.issue_date || String(current.issue_date).slice(0, 10);
      const dueDate = fields.due_date || String(current.due_date).slice(0, 10);
      dateRange(issueDate, dueDate);
      const [paidRows] = await connection.execute(
        'SELECT COALESCE(SUM(amount_paid), 0) AS paid_amount FROM payments WHERE invoice_id = ?',
        [invoiceId]
      );
      const paid = Number(paidRows[0].paid_amount);
      const total = fields.total_amount ?? Number(current.total_amount);
      if (Math.round(total * 100) < Math.round(paid * 100)) {
        throw requestError(409, 'Invoice amount cannot be lower than payments already recorded', 'AMOUNT_BELOW_PAID');
      }
      if (fields.student_id !== undefined && fields.student_id !== Number(current.student_id)) {
        const [dependencies] = await connection.execute(
          `SELECT
             (SELECT COUNT(*) FROM payments WHERE invoice_id = ?) AS payments,
             (SELECT COUNT(*) FROM fees WHERE invoice_id = ?) AS fees`,
          [invoiceId, invoiceId]
        );
        if (Number(dependencies[0].payments) || Number(dependencies[0].fees)) {
          throw requestError(409, 'Invoice owner cannot be changed after payments or fee mappings exist', 'INVOICE_HAS_DEPENDENCIES');
        }
        await requireStudent(connection, fields.student_id);
      }
      const values = { ...fields, issue_date: issueDate, due_date: dueDate, status: invoiceStatus(total, paid) };
      const updates = Object.keys(fields);
      if (total !== Number(current.total_amount) || fields.total_amount !== undefined) {
        if (!updates.includes('total_amount')) updates.push('total_amount');
        values.total_amount = total;
      }
      updates.push('status');
      const setClause = updates.map((field) => `${field} = ?`).join(', ');
      await connection.execute(
        `UPDATE invoices SET ${setClause} WHERE invoice_id = ?`,
        [...updates.map((field) => values[field]), invoiceId]
      );
      return true;
    });
    if (!updated) return sendNotFound(res, 'Invoice');
    const [rows] = await pool.execute(`${invoiceSelect} WHERE i.invoice_id = ?`, [invoiceId]);
    res.json({ message: 'Invoice updated', record: rows[0] });
  } catch (error) {
    sendError(res, error, 'Update', 'Invoice');
  }
});

router.delete('/invoices/:invoice_id', async (req, res) => {
  try {
    const invoiceId = parseId(req.params.invoice_id, 'Invoice ID');
    const result = await transaction(async (connection) => {
      const [invoices] = await connection.execute(
        'SELECT invoice_id FROM invoices WHERE invoice_id = ? FOR UPDATE',
        [invoiceId]
      );
      if (!invoices.length) return { found: false, dependencies: [] };
      const [rows] = await connection.execute(
        `SELECT
           (SELECT COUNT(*) FROM payments WHERE invoice_id = ?) AS payments,
           (SELECT COUNT(*) FROM fees WHERE invoice_id = ?) AS fees`,
        [invoiceId, invoiceId]
      );
      const dependencies = [];
      if (Number(rows[0].payments)) dependencies.push('payments');
      if (Number(rows[0].fees)) dependencies.push('fee mappings');
      if (!dependencies.length) {
        await connection.execute('DELETE FROM invoices WHERE invoice_id = ?', [invoiceId]);
      }
      return { found: true, dependencies };
    });
    if (!result.found) return sendNotFound(res, 'Invoice');
    if (result.dependencies.length) {
      return res.status(409).json({
        message: `Invoice deletion is blocked by dependent ${result.dependencies.join(' and ')}. Existing records were preserved.`,
        dependencies: result.dependencies,
        code: 'DEPENDENT_RECORDS'
      });
    }
    res.json({ message: 'Invoice deleted' });
  } catch (error) {
    sendError(res, error, 'Delete', 'Invoice');
  }
});

const paymentSelect = `
  SELECT p.payment_id, p.invoice_id, p.amount_paid,
         DATE_FORMAT(p.payment_date, '%Y-%m-%d %H:%i:%s') AS payment_date,
         p.method, i.student_id, st.student_id_no, u.name AS student_name,
         i.total_amount,
         COALESCE((SELECT SUM(px.amount_paid) FROM payments px WHERE px.invoice_id = i.invoice_id), 0) AS paid_amount,
         i.total_amount - COALESCE((SELECT SUM(px.amount_paid) FROM payments px WHERE px.invoice_id = i.invoice_id), 0) AS outstanding_balance
  FROM payments p
  JOIN invoices i ON i.invoice_id = p.invoice_id
  JOIN students st ON st.student_id = i.student_id
  JOIN users u ON u.user_id = st.user_id`;

router.get('/payments', async (req, res) => {
  try {
    const clauses = [];
    const values = [];
    const invoiceId = optionalQueryId(req.query.invoice_id, 'Invoice ID');
    const studentId = optionalQueryId(req.query.student_id, 'Student ID');
    if (invoiceId) {
      clauses.push('p.invoice_id = ?');
      values.push(invoiceId);
    }
    if (studentId) {
      clauses.push('i.student_id = ?');
      values.push(studentId);
    }
    if (req.query.search !== undefined && String(req.query.search).trim()) {
      const search = String(req.query.search).trim();
      if (search.length > 100) throw requestError(400, 'Search must be at most 100 characters');
      clauses.push('(st.student_id_no LIKE ? OR u.name LIKE ? OR p.method LIKE ?)');
      values.push(`%${search}%`, `%${search}%`, `%${search}%`);
    }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const [rows] = await pool.execute(
      `${paymentSelect} ${where} ORDER BY p.payment_date DESC, p.payment_id DESC`,
      values
    );
    res.json(rows);
  } catch (error) {
    sendError(res, error, 'Get', 'Payment');
  }
});

router.get('/payments/:payment_id', async (req, res) => {
  try {
    const paymentId = parseId(req.params.payment_id, 'Payment ID');
    const [rows] = await pool.execute(`${paymentSelect} WHERE p.payment_id = ?`, [paymentId]);
    if (!rows.length) return sendNotFound(res, 'Payment');
    res.json(rows[0]);
  } catch (error) {
    sendError(res, error, 'Get', 'Payment');
  }
});

router.post('/payments', async (req, res) => {
  try {
    const body = requireBody(req.body, ['invoice_id', 'amount_paid', 'method'], ['invoice_id', 'amount_paid', 'method']);
    const invoiceId = parseId(body.invoice_id, 'Invoice ID');
    const amount = decimal(body.amount_paid, 'Payment amount', { minimum: 0, exclusiveMinimum: true });
    const method = text(body.method, 'Payment method', 30);
    const paymentId = await transaction(async (connection) => {
      const [invoices] = await connection.execute(
        'SELECT invoice_id, total_amount FROM invoices WHERE invoice_id = ? FOR UPDATE',
        [invoiceId]
      );
      if (!invoices.length) throw requestError(400, 'Invoice does not exist', 'INVALID_REFERENCE');
      const [paidRows] = await connection.execute(
        'SELECT COALESCE(SUM(amount_paid), 0) AS paid_amount FROM payments WHERE invoice_id = ?',
        [invoiceId]
      );
      const paid = Number(paidRows[0].paid_amount);
      const total = Number(invoices[0].total_amount);
      if (Math.round(amount * 100) > Math.round((total - paid) * 100)) {
        throw requestError(409, 'Payment exceeds the invoice outstanding balance', 'OVERPAYMENT');
      }
      const [duplicates] = await connection.execute(
        `SELECT payment_id FROM payments
         WHERE invoice_id = ? AND amount_paid = ? AND method = ?
           AND payment_date >= DATE_SUB(CURRENT_TIMESTAMP, INTERVAL 10 SECOND)
         LIMIT 1`,
        [invoiceId, amount, method]
      );
      if (duplicates.length) {
        throw requestError(409, 'A matching payment was recorded moments ago; verify payment history before retrying', 'POSSIBLE_DUPLICATE_PAYMENT');
      }
      const [inserted] = await connection.execute(
        'INSERT INTO payments (invoice_id, amount_paid, method) VALUES (?, ?, ?)',
        [invoiceId, amount, method]
      );
      const [newPaidRows] = await connection.execute(
        'SELECT COALESCE(SUM(amount_paid), 0) AS paid_amount FROM payments WHERE invoice_id = ?',
        [invoiceId]
      );
      await connection.execute(
        'UPDATE invoices SET status = ? WHERE invoice_id = ?',
        [invoiceStatus(total, Number(newPaidRows[0].paid_amount)), invoiceId]
      );
      return inserted.insertId;
    });
    const [rows] = await pool.execute(`${paymentSelect} WHERE p.payment_id = ?`, [paymentId]);
    res.status(201).json({ message: 'Payment recorded', record: rows[0] });
  } catch (error) {
    sendError(res, error, 'Record', 'Payment');
  }
});

const feeSelect = `
  SELECT f.program_id, f.semester_id, f.fee_type, f.invoice_id,
         p.name AS program_name, s.name AS semester_name,
         i.total_amount AS invoice_amount, i.status AS invoice_status,
         st.student_id_no, u.name AS student_name
  FROM fees f
  JOIN programs p ON p.program_id = f.program_id
  JOIN semesters s ON s.semester_id = f.semester_id
  JOIN invoices i ON i.invoice_id = f.invoice_id
  JOIN students st ON st.student_id = i.student_id
  JOIN users u ON u.user_id = st.user_id`;

router.get('/fees', async (req, res) => {
  try {
    const clauses = [];
    const values = [];
    for (const [field, column, label] of [
      ['program_id', 'f.program_id', 'Program ID'],
      ['semester_id', 'f.semester_id', 'Semester ID'],
      ['invoice_id', 'f.invoice_id', 'Invoice ID']
    ]) {
      const id = optionalQueryId(req.query[field], label);
      if (id) {
        clauses.push(`${column} = ?`);
        values.push(id);
      }
    }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const [rows] = await pool.execute(`${feeSelect} ${where} ORDER BY p.name, s.start_date DESC, f.fee_type`, values);
    res.json(rows);
  } catch (error) {
    sendError(res, error, 'Get', 'Fee mapping');
  }
});

router.post('/fees', async (req, res) => {
  try {
    const body = requireBody(req.body, ['program_id', 'semester_id', 'fee_type', 'invoice_id'], ['program_id', 'semester_id', 'fee_type', 'invoice_id']);
    const programId = parseId(body.program_id, 'Program ID');
    const semesterId = parseId(body.semester_id, 'Semester ID');
    const feeType = text(body.fee_type, 'Fee type', 50);
    const invoiceId = parseId(body.invoice_id, 'Invoice ID');
    await transaction(async (connection) => {
      const [programs] = await connection.execute('SELECT program_id FROM programs WHERE program_id = ? LIMIT 1', [programId]);
      if (!programs.length) throw requestError(400, 'Selected program does not exist', 'INVALID_REFERENCE');
      const [semesters] = await connection.execute('SELECT program_id FROM semesters WHERE semester_id = ? LIMIT 1', [semesterId]);
      if (!semesters.length) throw requestError(400, 'Selected semester does not exist', 'INVALID_REFERENCE');
      if (Number(semesters[0].program_id) !== programId) {
        throw requestError(400, 'Selected semester does not belong to the selected program', 'INVALID_PROGRAM_SEMESTER');
      }
      const [invoices] = await connection.execute('SELECT invoice_id FROM invoices WHERE invoice_id = ? LIMIT 1', [invoiceId]);
      if (!invoices.length) throw requestError(400, 'Selected invoice does not exist', 'INVALID_REFERENCE');
      await connection.execute(
        'INSERT INTO fees (program_id, semester_id, fee_type, invoice_id) VALUES (?, ?, ?, ?)',
        [programId, semesterId, feeType, invoiceId]
      );
    });
    const [rows] = await pool.execute(
      `${feeSelect} WHERE f.program_id = ? AND f.semester_id = ? AND f.fee_type = ?`,
      [programId, semesterId, feeType]
    );
    res.status(201).json({ message: 'Fee mapping created', record: rows[0] });
  } catch (error) {
    sendError(res, error, 'Create', 'Fee mapping');
  }
});

router.delete('/fees/:program_id/:semester_id/:fee_type', async (req, res) => {
  try {
    const programId = parseId(req.params.program_id, 'Program ID');
    const semesterId = parseId(req.params.semester_id, 'Semester ID');
    const feeType = text(req.params.fee_type, 'Fee type', 50);
    const result = await transaction(async (connection) => {
      const [mappings] = await connection.execute(
        'SELECT invoice_id FROM fees WHERE program_id = ? AND semester_id = ? AND fee_type = ? FOR UPDATE',
        [programId, semesterId, feeType]
      );
      if (!mappings.length) return { found: false, payments: 0 };
      const [payments] = await connection.execute('SELECT COUNT(*) AS count FROM payments WHERE invoice_id = ?', [mappings[0].invoice_id]);
      if (Number(payments[0].count)) return { found: true, payments: Number(payments[0].count) };
      await connection.execute(
        'DELETE FROM fees WHERE program_id = ? AND semester_id = ? AND fee_type = ?',
        [programId, semesterId, feeType]
      );
      return { found: true, payments: 0 };
    });
    if (!result.found) return sendNotFound(res, 'Fee mapping');
    if (result.payments) {
      return res.status(409).json({
        message: 'Fee mapping cannot be removed while its invoice has payment history.',
        code: 'DEPENDENT_PAYMENTS'
      });
    }
    res.json({ message: 'Fee mapping deleted' });
  } catch (error) {
    sendError(res, error, 'Delete', 'Fee mapping');
  }
});

const bookSelect = `
  SELECT b.book_id, b.title, b.author, b.isbn, b.category, b.total_copies, b.available_copies,
         (SELECT COUNT(*) FROM book_loan bl WHERE bl.book_id = b.book_id AND bl.return_date IS NULL) AS issued_copies
  FROM book b`;

function bookFields(body, partial) {
  const allowed = ['title', 'author', 'isbn', 'category', 'total_copies'];
  requireBody(body, allowed, partial ? [] : ['title', 'author', 'total_copies']);
  if (partial && !allowed.some((field) => Object.prototype.hasOwnProperty.call(body, field))) {
    throw requestError(400, 'At least one permitted field is required');
  }
  const fields = {};
  if (Object.prototype.hasOwnProperty.call(body, 'title')) fields.title = text(body.title, 'Title', 100);
  if (Object.prototype.hasOwnProperty.call(body, 'author')) fields.author = text(body.author, 'Author', 100);
  if (Object.prototype.hasOwnProperty.call(body, 'isbn')) fields.isbn = text(body.isbn, 'ISBN', 30, { optional: true });
  if (Object.prototype.hasOwnProperty.call(body, 'category')) fields.category = text(body.category, 'Category', 50, { optional: true });
  if (Object.prototype.hasOwnProperty.call(body, 'total_copies')) fields.total_copies = positiveInteger(body.total_copies, 'Total copies');
  return fields;
}

router.get('/books', async (req, res) => {
  try {
    const clauses = [];
    const values = [];
    if (req.query.search !== undefined && String(req.query.search).trim()) {
      const term = String(req.query.search).trim();
      if (term.length > 100) throw requestError(400, 'Search must be at most 100 characters');
      clauses.push('(b.title LIKE ? OR b.author LIKE ? OR b.isbn LIKE ? OR b.category LIKE ?)');
      values.push(`%${term}%`, `%${term}%`, `%${term}%`, `%${term}%`);
    }
    if (req.query.category !== undefined && String(req.query.category).trim()) {
      clauses.push('b.category = ?');
      values.push(String(req.query.category).trim());
    }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const [rows] = await pool.execute(`${bookSelect} ${where} ORDER BY b.title`, values);
    res.json(rows);
  } catch (error) {
    sendError(res, error, 'Get', 'Book');
  }
});

router.get('/books/:book_id', async (req, res) => {
  try {
    const bookId = parseId(req.params.book_id, 'Book ID');
    const [rows] = await pool.execute(`${bookSelect} WHERE b.book_id = ?`, [bookId]);
    if (!rows.length) return sendNotFound(res, 'Book');
    res.json(rows[0]);
  } catch (error) {
    sendError(res, error, 'Get', 'Book');
  }
});

router.post('/books', async (req, res) => {
  try {
    const fields = bookFields(req.body, false);
    const [result] = await pool.execute(
      'INSERT INTO book (title, author, isbn, category, total_copies, available_copies) VALUES (?, ?, ?, ?, ?, ?)',
      [fields.title, fields.author, fields.isbn, fields.category, fields.total_copies, fields.total_copies]
    );
    const [rows] = await pool.execute(`${bookSelect} WHERE b.book_id = ?`, [result.insertId]);
    res.status(201).json({ message: 'Book added', record: rows[0] });
  } catch (error) {
    sendError(res, error, 'Create', 'Book');
  }
});

router.put('/books/:book_id', async (req, res) => {
  try {
    const bookId = parseId(req.params.book_id, 'Book ID');
    const fields = bookFields(req.body, true);
    const updated = await transaction(async (connection) => {
      const [books] = await connection.execute(
        'SELECT book_id, total_copies FROM book WHERE book_id = ? FOR UPDATE',
        [bookId]
      );
      if (!books.length) return false;
      const [issuedRows] = await connection.execute(
        'SELECT COUNT(*) AS count FROM book_loan WHERE book_id = ? AND return_date IS NULL',
        [bookId]
      );
      const issued = Number(issuedRows[0].count);
      const total = fields.total_copies ?? Number(books[0].total_copies);
      if (total < issued) {
        throw requestError(409, 'Total copies cannot be lower than currently issued copies', 'TOTAL_BELOW_ISSUED');
      }
      const updates = Object.keys(fields);
      const values = { ...fields };
      if (fields.total_copies !== undefined) {
        updates.push('available_copies');
        values.available_copies = total - issued;
      }
      if (!updates.length) throw requestError(400, 'At least one permitted field is required');
      await connection.execute(
        `UPDATE book SET ${updates.map((field) => `${field} = ?`).join(', ')} WHERE book_id = ?`,
        [...updates.map((field) => values[field]), bookId]
      );
      return true;
    });
    if (!updated) return sendNotFound(res, 'Book');
    const [rows] = await pool.execute(`${bookSelect} WHERE b.book_id = ?`, [bookId]);
    res.json({ message: 'Book updated', record: rows[0] });
  } catch (error) {
    sendError(res, error, 'Update', 'Book');
  }
});

router.delete('/books/:book_id', async (req, res) => {
  try {
    const bookId = parseId(req.params.book_id, 'Book ID');
    const result = await transaction(async (connection) => {
      const [books] = await connection.execute('SELECT book_id FROM book WHERE book_id = ? FOR UPDATE', [bookId]);
      if (!books.length) return { found: false, loans: 0 };
      const [loans] = await connection.execute('SELECT COUNT(*) AS count FROM book_loan WHERE book_id = ?', [bookId]);
      if (Number(loans[0].count)) return { found: true, loans: Number(loans[0].count) };
      await connection.execute('DELETE FROM book WHERE book_id = ?', [bookId]);
      return { found: true, loans: 0 };
    });
    if (!result.found) return sendNotFound(res, 'Book');
    if (result.loans) {
      return res.status(409).json({
        message: 'Book cannot be deleted while loan history exists.',
        code: 'DEPENDENT_LOANS'
      });
    }
    res.json({ message: 'Book deleted' });
  } catch (error) {
    sendError(res, error, 'Delete', 'Book');
  }
});

const loanSelect = `
  SELECT bl.book_loan_id, bl.book_id, bl.user_id,
         DATE_FORMAT(bl.issue_date, '%Y-%m-%d') AS issue_date,
         DATE_FORMAT(bl.due_date, '%Y-%m-%d') AS due_date,
         DATE_FORMAT(bl.return_date, '%Y-%m-%d') AS return_date,
         bl.status, b.title AS book_title, b.author, b.isbn,
         u.name AS borrower_name, u.email AS borrower_email,
         st.student_id, st.student_id_no`;
const loanFrom = `
  FROM book_loan bl
  JOIN book b ON b.book_id = bl.book_id
  JOIN users u ON u.user_id = bl.user_id
  LEFT JOIN students st ON st.user_id = u.user_id`;

router.get('/book-loans/overdue', async (_req, res) => {
  try {
    const [rows] = await pool.query(
      `${loanSelect} ${loanFrom}
       WHERE bl.return_date IS NULL AND bl.due_date < CURRENT_DATE
       ORDER BY bl.due_date, bl.book_loan_id`
    );
    res.json(rows);
  } catch (error) {
    sendError(res, error, 'Get', 'Overdue loan');
  }
});

router.get('/book-loans', async (req, res) => {
  try {
    const clauses = [];
    const values = [];
    const bookId = optionalQueryId(req.query.book_id, 'Book ID');
    const userId = optionalQueryId(req.query.user_id, 'User ID');
    if (bookId) {
      clauses.push('bl.book_id = ?');
      values.push(bookId);
    }
    if (userId) {
      clauses.push('bl.user_id = ?');
      values.push(userId);
    }
    if (req.query.status !== undefined && String(req.query.status).trim()) {
      clauses.push('bl.status = ?');
      values.push(String(req.query.status).trim());
    }
    if (req.query.search !== undefined && String(req.query.search).trim()) {
      const term = String(req.query.search).trim();
      if (term.length > 100) throw requestError(400, 'Search must be at most 100 characters');
      clauses.push('(b.title LIKE ? OR u.name LIKE ? OR st.student_id_no LIKE ?)');
      values.push(`%${term}%`, `%${term}%`, `%${term}%`);
    }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const [rows] = await pool.execute(
      `${loanSelect} ${loanFrom} ${where} ORDER BY bl.issue_date DESC, bl.book_loan_id DESC`,
      values
    );
    res.json(rows);
  } catch (error) {
    sendError(res, error, 'Get', 'Book loan');
  }
});

router.get('/book-loans/:loan_id', async (req, res) => {
  try {
    const loanId = parseId(req.params.loan_id, 'Loan ID');
    const [rows] = await pool.execute(`${loanSelect} ${loanFrom} WHERE bl.book_loan_id = ?`, [loanId]);
    if (!rows.length) return sendNotFound(res, 'Book loan');
    res.json(rows[0]);
  } catch (error) {
    sendError(res, error, 'Get', 'Book loan');
  }
});

router.post('/book-loans', async (req, res) => {
  try {
    const body = requireBody(req.body, ['book_id', 'user_id', 'issue_date', 'due_date'], ['book_id', 'user_id', 'issue_date', 'due_date']);
    const bookId = parseId(body.book_id, 'Book ID');
    const userId = parseId(body.user_id, 'User ID');
    const issueDate = date(body.issue_date, 'Issue date');
    const dueDate = date(body.due_date, 'Due date');
    dateRange(issueDate, dueDate);
    const loanId = await transaction(async (connection) => {
      const [books] = await connection.execute(
        'SELECT book_id, total_copies, available_copies FROM book WHERE book_id = ? FOR UPDATE',
        [bookId]
      );
      if (!books.length) throw requestError(400, 'Selected book does not exist', 'INVALID_REFERENCE');
      const [issuedRows] = await connection.execute(
        'SELECT COUNT(*) AS count FROM book_loan WHERE book_id = ? AND return_date IS NULL',
        [bookId]
      );
      if (Number(books[0].available_copies) + Number(issuedRows[0].count) !== Number(books[0].total_copies)) {
        throw requestError(409, 'Book inventory and outstanding loans are inconsistent; issue was not applied', 'INVENTORY_INCONSISTENT');
      }
      if (Number(books[0].available_copies) <= 0) {
        throw requestError(409, 'No copies are currently available', 'NO_AVAILABLE_COPIES');
      }
      await requireUser(connection, userId);
      const [inserted] = await connection.execute(
        `INSERT INTO book_loan (book_id, user_id, issue_date, due_date, return_date, status)
         VALUES (?, ?, ?, ?, NULL, 'Issued')`,
        [bookId, userId, issueDate, dueDate]
      );
      const [updated] = await connection.execute(
        'UPDATE book SET available_copies = available_copies - 1 WHERE book_id = ? AND available_copies > 0',
        [bookId]
      );
      if (!updated.affectedRows) throw requestError(409, 'No copies are currently available', 'NO_AVAILABLE_COPIES');
      return inserted.insertId;
    });
    const [rows] = await pool.execute(`${loanSelect} ${loanFrom} WHERE bl.book_loan_id = ?`, [loanId]);
    res.status(201).json({ message: 'Book issued', record: rows[0] });
  } catch (error) {
    sendError(res, error, 'Issue', 'Book loan');
  }
});

router.post('/book-loans/:loan_id/return', async (req, res) => {
  try {
    const loanId = parseId(req.params.loan_id, 'Loan ID');
    const returned = await transaction(async (connection) => {
      const [loans] = await connection.execute(
        'SELECT book_loan_id, book_id, user_id, return_date, status FROM book_loan WHERE book_loan_id = ? FOR UPDATE',
        [loanId]
      );
      if (!loans.length) return { found: false };
      const loan = loans[0];
      if (loan.return_date || String(loan.status).toLowerCase() === 'returned') {
        throw requestError(409, 'This loan has already been returned', 'ALREADY_RETURNED');
      }
      const [books] = await connection.execute(
        'SELECT book_id, total_copies, available_copies FROM book WHERE book_id = ? FOR UPDATE',
        [loan.book_id]
      );
      if (!books.length) throw requestError(409, 'The loan book record is missing; inventory was not changed', 'BOOK_NOT_FOUND');
      const [issuedRows] = await connection.execute(
        'SELECT COUNT(*) AS count FROM book_loan WHERE book_id = ? AND return_date IS NULL',
        [loan.book_id]
      );
      if (Number(books[0].available_copies) + Number(issuedRows[0].count) !== Number(books[0].total_copies)) {
        throw requestError(409, 'Book inventory and outstanding loans are inconsistent; return was not applied', 'INVENTORY_INCONSISTENT');
      }
      if (Number(books[0].available_copies) >= Number(books[0].total_copies)) {
        throw requestError(409, 'Book inventory is already at total copies; return was not applied', 'INVENTORY_INCONSISTENT');
      }
      await connection.execute(
        `UPDATE book_loan SET return_date = CURRENT_DATE, status = 'Returned'
         WHERE book_loan_id = ? AND return_date IS NULL`,
        [loanId]
      );
      await connection.execute(
        'UPDATE book SET available_copies = available_copies + 1 WHERE book_id = ? AND available_copies < total_copies',
        [loan.book_id]
      );
      return { found: true };
    });
    if (!returned.found) return sendNotFound(res, 'Book loan');
    const [rows] = await pool.execute(`${loanSelect} ${loanFrom} WHERE bl.book_loan_id = ?`, [loanId]);
    res.json({ message: 'Book returned', record: rows[0] });
  } catch (error) {
    sendError(res, error, 'Return', 'Book loan');
  }
});

const fineSelect = `
  SELECT f.fine_id, f.book_loan_id, f.amount, f.is_paid,
         bl.book_id, bl.user_id, bl.due_date, bl.return_date, bl.status AS loan_status,
         b.title AS book_title, u.name AS borrower_name, st.student_id_no
  FROM fines f
  JOIN book_loan bl ON bl.book_loan_id = f.book_loan_id
  JOIN book b ON b.book_id = bl.book_id
  JOIN users u ON u.user_id = bl.user_id
  LEFT JOIN students st ON st.user_id = u.user_id`;

router.get('/fines', async (req, res) => {
  try {
    const clauses = [];
    const values = [];
    const loanId = optionalQueryId(req.query.book_loan_id, 'Loan ID');
    if (loanId) {
      clauses.push('f.book_loan_id = ?');
      values.push(loanId);
    }
    if (req.query.is_paid !== undefined) {
      if (!['true', 'false', '1', '0'].includes(String(req.query.is_paid).toLowerCase())) {
        throw requestError(400, 'is_paid must be true or false');
      }
      clauses.push('f.is_paid = ?');
      values.push(['true', '1'].includes(String(req.query.is_paid).toLowerCase()) ? 1 : 0);
    }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const [rows] = await pool.execute(`${fineSelect} ${where} ORDER BY f.fine_id DESC`, values);
    res.json(rows);
  } catch (error) {
    sendError(res, error, 'Get', 'Fine');
  }
});

router.post('/fines', async (req, res) => {
  try {
    const body = requireBody(req.body, ['book_loan_id', 'amount'], ['book_loan_id', 'amount']);
    const loanId = parseId(body.book_loan_id, 'Loan ID');
    const amount = decimal(body.amount, 'Fine amount', { minimum: 0, exclusiveMinimum: true });
    const [loans] = await pool.execute('SELECT book_loan_id FROM book_loan WHERE book_loan_id = ?', [loanId]);
    if (!loans.length) throw requestError(400, 'Selected loan does not exist', 'INVALID_REFERENCE');
    const [result] = await pool.execute(
      'INSERT INTO fines (book_loan_id, amount, is_paid) VALUES (?, ?, FALSE)',
      [loanId, amount]
    );
    const [rows] = await pool.execute(`${fineSelect} WHERE f.fine_id = ?`, [result.insertId]);
    res.status(201).json({ message: 'Fine created', record: rows[0] });
  } catch (error) {
    sendError(res, error, 'Create', 'Fine');
  }
});

router.patch('/fines/:fine_id/pay', async (req, res) => {
  try {
    const fineId = parseId(req.params.fine_id, 'Fine ID');
    const result = await transaction(async (connection) => {
      const [fines] = await connection.execute(
        'SELECT fine_id, is_paid FROM fines WHERE fine_id = ? FOR UPDATE',
        [fineId]
      );
      if (!fines.length) return { found: false, alreadyPaid: false };
      if (Number(fines[0].is_paid)) return { found: true, alreadyPaid: true };
      await connection.execute('UPDATE fines SET is_paid = TRUE WHERE fine_id = ?', [fineId]);
      return { found: true, alreadyPaid: false };
    });
    if (!result.found) return sendNotFound(res, 'Fine');
    if (result.alreadyPaid) {
      return res.status(409).json({ message: 'Fine has already been marked paid', code: 'ALREADY_PAID' });
    }
    const [rows] = await pool.execute(`${fineSelect} WHERE f.fine_id = ?`, [fineId]);
    res.json({ message: 'Fine marked paid', record: rows[0] });
  } catch (error) {
    sendError(res, error, 'Update', 'Fine');
  }
});

const roomSelect = `
  SELECT hr.hostel_room_id, hr.room_number, hr.capacity, hr.occupied,
         hr.capacity - hr.occupied AS available_vacancy,
         (SELECT COUNT(*) FROM hostel_allocations ha WHERE ha.hostel_room_id = hr.hostel_room_id) AS allocation_count
  FROM hostel_rooms hr`;

function roomFields(body, partial) {
  const allowed = ['room_number', 'capacity'];
  requireBody(body, allowed, partial ? [] : allowed);
  if (partial && !allowed.some((field) => Object.prototype.hasOwnProperty.call(body, field))) {
    throw requestError(400, 'At least one permitted field is required');
  }
  const fields = {};
  if (Object.prototype.hasOwnProperty.call(body, 'room_number')) fields.room_number = text(body.room_number, 'Room number', 20);
  if (Object.prototype.hasOwnProperty.call(body, 'capacity')) fields.capacity = positiveInteger(body.capacity, 'Capacity');
  return fields;
}

router.get('/hostel-rooms', async (_req, res) => {
  try {
    const [rows] = await pool.query(`${roomSelect} ORDER BY hr.room_number`);
    res.json(rows);
  } catch (error) {
    sendError(res, error, 'Get', 'Hostel room');
  }
});

router.get('/hostel-rooms/:room_id', async (req, res) => {
  try {
    const roomId = parseId(req.params.room_id, 'Hostel room ID');
    const [rows] = await pool.execute(`${roomSelect} WHERE hr.hostel_room_id = ?`, [roomId]);
    if (!rows.length) return sendNotFound(res, 'Hostel room');
    res.json(rows[0]);
  } catch (error) {
    sendError(res, error, 'Get', 'Hostel room');
  }
});

router.post('/hostel-rooms', async (req, res) => {
  try {
    const fields = roomFields(req.body, false);
    const roomId = await transaction(async (connection) => {
      const [duplicates] = await connection.execute(
        'SELECT hostel_room_id FROM hostel_rooms WHERE room_number = ? LIMIT 1 FOR UPDATE',
        [fields.room_number]
      );
      if (duplicates.length) throw requestError(409, 'Room number already exists', 'DUPLICATE_ROOM');
      const [result] = await connection.execute(
        'INSERT INTO hostel_rooms (room_number, capacity, occupied) VALUES (?, ?, 0)',
        [fields.room_number, fields.capacity]
      );
      return result.insertId;
    });
    const [rows] = await pool.execute(`${roomSelect} WHERE hr.hostel_room_id = ?`, [roomId]);
    res.status(201).json({ message: 'Hostel room created', record: rows[0] });
  } catch (error) {
    sendError(res, error, 'Create', 'Hostel room');
  }
});

router.put('/hostel-rooms/:room_id', async (req, res) => {
  try {
    const roomId = parseId(req.params.room_id, 'Hostel room ID');
    const fields = roomFields(req.body, true);
    const updated = await transaction(async (connection) => {
      const [rooms] = await connection.execute(
        'SELECT hostel_room_id, capacity, occupied FROM hostel_rooms WHERE hostel_room_id = ? FOR UPDATE',
        [roomId]
      );
      if (!rooms.length) return false;
      const capacity = fields.capacity ?? Number(rooms[0].capacity);
      if (capacity < Number(rooms[0].occupied)) {
        throw requestError(409, 'Capacity cannot be lower than current occupancy', 'CAPACITY_BELOW_OCCUPANCY');
      }
      if (fields.room_number !== undefined) {
        const [duplicates] = await connection.execute(
          'SELECT hostel_room_id FROM hostel_rooms WHERE room_number = ? AND hostel_room_id <> ? LIMIT 1 FOR UPDATE',
          [fields.room_number, roomId]
        );
        if (duplicates.length) throw requestError(409, 'Room number already exists', 'DUPLICATE_ROOM');
      }
      const names = Object.keys(fields);
      await connection.execute(
        `UPDATE hostel_rooms SET ${names.map((field) => `${field} = ?`).join(', ')} WHERE hostel_room_id = ?`,
        [...names.map((field) => fields[field]), roomId]
      );
      return true;
    });
    if (!updated) return sendNotFound(res, 'Hostel room');
    const [rows] = await pool.execute(`${roomSelect} WHERE hr.hostel_room_id = ?`, [roomId]);
    res.json({ message: 'Hostel room updated', record: rows[0] });
  } catch (error) {
    sendError(res, error, 'Update', 'Hostel room');
  }
});

router.delete('/hostel-rooms/:room_id', async (req, res) => {
  try {
    const roomId = parseId(req.params.room_id, 'Hostel room ID');
    const result = await transaction(async (connection) => {
      const [rooms] = await connection.execute('SELECT hostel_room_id FROM hostel_rooms WHERE hostel_room_id = ? FOR UPDATE', [roomId]);
      if (!rooms.length) return { found: false, allocations: 0 };
      const [allocations] = await connection.execute('SELECT COUNT(*) AS count FROM hostel_allocations WHERE hostel_room_id = ?', [roomId]);
      if (Number(allocations[0].count)) return { found: true, allocations: Number(allocations[0].count) };
      await connection.execute('DELETE FROM hostel_rooms WHERE hostel_room_id = ?', [roomId]);
      return { found: true, allocations: 0 };
    });
    if (!result.found) return sendNotFound(res, 'Hostel room');
    if (result.allocations) {
      return res.status(409).json({ message: 'Room cannot be deleted while allocations exist.', code: 'DEPENDENT_ALLOCATIONS' });
    }
    res.json({ message: 'Hostel room deleted' });
  } catch (error) {
    sendError(res, error, 'Delete', 'Hostel room');
  }
});

const hostelAllocationSelect = `
  SELECT ha.hostel_allocation_id, ha.student_id, ha.hostel_room_id,
         DATE_FORMAT(ha.allotment_date, '%Y-%m-%d') AS allotment_date,
         st.student_id_no, u.name AS student_name, hr.room_number, hr.capacity, hr.occupied,
         hr.capacity - hr.occupied AS available_vacancy
  FROM hostel_allocations ha
  JOIN students st ON st.student_id = ha.student_id
  JOIN users u ON u.user_id = st.user_id
  JOIN hostel_rooms hr ON hr.hostel_room_id = ha.hostel_room_id`;

router.get('/hostel-allocations', async (req, res) => {
  try {
    const clauses = [];
    const values = [];
    const studentId = optionalQueryId(req.query.student_id, 'Student ID');
    const roomId = optionalQueryId(req.query.hostel_room_id, 'Hostel room ID');
    if (studentId) {
      clauses.push('ha.student_id = ?');
      values.push(studentId);
    }
    if (roomId) {
      clauses.push('ha.hostel_room_id = ?');
      values.push(roomId);
    }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const [rows] = await pool.execute(`${hostelAllocationSelect} ${where} ORDER BY hr.room_number, st.student_id_no`, values);
    res.json(rows);
  } catch (error) {
    sendError(res, error, 'Get', 'Hostel allocation');
  }
});

router.get('/hostel-allocations/:allocation_id', async (req, res) => {
  try {
    const allocationId = parseId(req.params.allocation_id, 'Allocation ID');
    const [rows] = await pool.execute(`${hostelAllocationSelect} WHERE ha.hostel_allocation_id = ?`, [allocationId]);
    if (!rows.length) return sendNotFound(res, 'Hostel allocation');
    res.json(rows[0]);
  } catch (error) {
    sendError(res, error, 'Get', 'Hostel allocation');
  }
});

router.post('/hostel-allocations', async (req, res) => {
  try {
    const body = requireBody(req.body, ['student_id', 'hostel_room_id'], ['student_id', 'hostel_room_id']);
    const studentId = parseId(body.student_id, 'Student ID');
    const roomId = parseId(body.hostel_room_id, 'Hostel room ID');
    const allocationId = await transaction(async (connection) => {
      const [rooms] = await connection.execute(
        'SELECT hostel_room_id, capacity, occupied FROM hostel_rooms WHERE hostel_room_id = ? FOR UPDATE',
        [roomId]
      );
      if (!rooms.length) throw requestError(400, 'Selected room does not exist', 'INVALID_REFERENCE');
      if (Number(rooms[0].occupied) >= Number(rooms[0].capacity)) {
        throw requestError(409, 'No vacancy is available in this room', 'ROOM_FULL');
      }
      const [occupancy] = await connection.execute(
        'SELECT COUNT(*) AS count FROM hostel_allocations WHERE hostel_room_id = ?',
        [roomId]
      );
      if (Number(occupancy[0].count) !== Number(rooms[0].occupied)) {
        throw requestError(409, 'Room occupancy and allocations are inconsistent; allocation was not applied', 'INVALID_OCCUPANCY');
      }
      await requireStudent(connection, studentId, true);
      const [existing] = await connection.execute(
        'SELECT hostel_allocation_id FROM hostel_allocations WHERE student_id = ? LIMIT 1 FOR UPDATE',
        [studentId]
      );
      if (existing.length) throw requestError(409, 'Student already has a hostel allocation', 'DUPLICATE_ALLOCATION');
      const [inserted] = await connection.execute(
        'INSERT INTO hostel_allocations (student_id, hostel_room_id, allotment_date) VALUES (?, ?, CURRENT_DATE)',
        [studentId, roomId]
      );
      const [updated] = await connection.execute(
        'UPDATE hostel_rooms SET occupied = occupied + 1 WHERE hostel_room_id = ? AND occupied < capacity',
        [roomId]
      );
      if (!updated.affectedRows) throw requestError(409, 'No vacancy is available in this room', 'ROOM_FULL');
      return inserted.insertId;
    });
    const [rows] = await pool.execute(`${hostelAllocationSelect} WHERE ha.hostel_allocation_id = ?`, [allocationId]);
    res.status(201).json({ message: 'Student allocated to hostel room', record: rows[0] });
  } catch (error) {
    sendError(res, error, 'Create', 'Hostel allocation');
  }
});

router.delete('/hostel-allocations/:allocation_id', async (req, res) => {
  try {
    const allocationId = parseId(req.params.allocation_id, 'Allocation ID');
    const deallocated = await transaction(async (connection) => {
      const [allocations] = await connection.execute(
        'SELECT hostel_allocation_id, student_id, hostel_room_id FROM hostel_allocations WHERE hostel_allocation_id = ?',
        [allocationId]
      );
      if (!allocations.length) return false;
      const allocation = allocations[0];
      const [rooms] = await connection.execute(
        'SELECT hostel_room_id, occupied FROM hostel_rooms WHERE hostel_room_id = ? FOR UPDATE',
        [allocation.hostel_room_id]
      );
      await requireStudent(connection, Number(allocation.student_id), true);
      const [lockedAllocations] = await connection.execute(
        'SELECT hostel_allocation_id, student_id, hostel_room_id FROM hostel_allocations WHERE hostel_allocation_id = ? FOR UPDATE',
        [allocationId]
      );
      if (!lockedAllocations.length) return false;
      const [occupancy] = await connection.execute(
        'SELECT COUNT(*) AS count FROM hostel_allocations WHERE hostel_room_id = ?',
        [allocation.hostel_room_id]
      );
      if (!rooms.length || Number(rooms[0].occupied) <= 0 || Number(occupancy[0].count) !== Number(rooms[0].occupied)) {
        throw requestError(409, 'Room occupancy is inconsistent; allocation was not removed', 'INVALID_OCCUPANCY');
      }
      await connection.execute('DELETE FROM hostel_allocations WHERE hostel_allocation_id = ?', [allocationId]);
      const [updated] = await connection.execute(
        'UPDATE hostel_rooms SET occupied = occupied - 1 WHERE hostel_room_id = ? AND occupied > 0',
        [allocation.hostel_room_id]
      );
      if (!updated.affectedRows) throw requestError(409, 'Room occupancy is inconsistent; allocation was not removed', 'INVALID_OCCUPANCY');
      return true;
    });
    if (!deallocated) return sendNotFound(res, 'Hostel allocation');
    res.json({ message: 'Student deallocated from hostel room' });
  } catch (error) {
    sendError(res, error, 'Delete', 'Hostel allocation');
  }
});

const busSelect = `
  SELECT b.buss_id, b.reg_number, b.capacity, b.driver_name, b.driver_phone,
         (SELECT COUNT(*) FROM transport_allocations ta WHERE ta.buss_id = b.buss_id) AS allocated_students,
         b.capacity - (SELECT COUNT(*) FROM transport_allocations ta WHERE ta.buss_id = b.buss_id) AS available_seats
  FROM buss b`;

function busFields(body, partial) {
  const allowed = ['reg_number', 'capacity', 'driver_name', 'driver_phone'];
  requireBody(body, allowed, partial ? [] : allowed);
  if (partial && !allowed.some((field) => Object.prototype.hasOwnProperty.call(body, field))) {
    throw requestError(400, 'At least one permitted field is required');
  }
  const fields = {};
  if (Object.prototype.hasOwnProperty.call(body, 'reg_number')) fields.reg_number = text(body.reg_number, 'Registration number', 30);
  if (Object.prototype.hasOwnProperty.call(body, 'capacity')) fields.capacity = positiveInteger(body.capacity, 'Capacity');
  if (Object.prototype.hasOwnProperty.call(body, 'driver_name')) fields.driver_name = text(body.driver_name, 'Driver name', 100);
  if (Object.prototype.hasOwnProperty.call(body, 'driver_phone')) fields.driver_phone = text(body.driver_phone, 'Driver phone', 20);
  return fields;
}

router.get('/buses', async (req, res) => {
  try {
    const clauses = [];
    const values = [];
    if (req.query.search !== undefined && String(req.query.search).trim()) {
      const term = String(req.query.search).trim();
      if (term.length > 100) throw requestError(400, 'Search must be at most 100 characters');
      clauses.push('(b.reg_number LIKE ? OR b.driver_name LIKE ? OR b.driver_phone LIKE ?)');
      values.push(`%${term}%`, `%${term}%`, `%${term}%`);
    }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const [rows] = await pool.execute(`${busSelect} ${where} ORDER BY b.reg_number`, values);
    res.json(rows);
  } catch (error) {
    sendError(res, error, 'Get', 'Bus');
  }
});

router.get('/buses/:bus_id', async (req, res) => {
  try {
    const busId = parseId(req.params.bus_id, 'Bus ID');
    const [rows] = await pool.execute(`${busSelect} WHERE b.buss_id = ?`, [busId]);
    if (!rows.length) return sendNotFound(res, 'Bus');
    res.json(rows[0]);
  } catch (error) {
    sendError(res, error, 'Get', 'Bus');
  }
});

router.post('/buses', async (req, res) => {
  try {
    const fields = busFields(req.body, false);
    const [result] = await pool.execute(
      'INSERT INTO buss (reg_number, capacity, driver_name, driver_phone) VALUES (?, ?, ?, ?)',
      [fields.reg_number, fields.capacity, fields.driver_name, fields.driver_phone]
    );
    const [rows] = await pool.execute(`${busSelect} WHERE b.buss_id = ?`, [result.insertId]);
    res.status(201).json({ message: 'Bus created', record: rows[0] });
  } catch (error) {
    sendError(res, error, 'Create', 'Bus');
  }
});

router.put('/buses/:bus_id', async (req, res) => {
  try {
    const busId = parseId(req.params.bus_id, 'Bus ID');
    const fields = busFields(req.body, true);
    const updated = await transaction(async (connection) => {
      const [buses] = await connection.execute('SELECT buss_id FROM buss WHERE buss_id = ? FOR UPDATE', [busId]);
      if (!buses.length) return false;
      if (fields.capacity !== undefined) {
        const [allocations] = await connection.execute(
          'SELECT COUNT(*) AS count FROM transport_allocations WHERE buss_id = ?',
          [busId]
        );
        if (fields.capacity < Number(allocations[0].count)) {
          throw requestError(409, 'Bus capacity cannot be lower than current allocations', 'CAPACITY_BELOW_ALLOCATIONS');
        }
      }
      const names = Object.keys(fields);
      await connection.execute(
        `UPDATE buss SET ${names.map((field) => `${field} = ?`).join(', ')} WHERE buss_id = ?`,
        [...names.map((field) => fields[field]), busId]
      );
      return true;
    });
    if (!updated) return sendNotFound(res, 'Bus');
    const [rows] = await pool.execute(`${busSelect} WHERE b.buss_id = ?`, [busId]);
    res.json({ message: 'Bus updated', record: rows[0] });
  } catch (error) {
    sendError(res, error, 'Update', 'Bus');
  }
});

router.delete('/buses/:bus_id', async (req, res) => {
  try {
    const busId = parseId(req.params.bus_id, 'Bus ID');
    const result = await transaction(async (connection) => {
      const [buses] = await connection.execute('SELECT buss_id FROM buss WHERE buss_id = ? FOR UPDATE', [busId]);
      if (!buses.length) return { found: false, allocations: 0 };
      const [allocations] = await connection.execute('SELECT COUNT(*) AS count FROM transport_allocations WHERE buss_id = ?', [busId]);
      if (Number(allocations[0].count)) return { found: true, allocations: Number(allocations[0].count) };
      await connection.execute('DELETE FROM buss WHERE buss_id = ?', [busId]);
      return { found: true, allocations: 0 };
    });
    if (!result.found) return sendNotFound(res, 'Bus');
    if (result.allocations) {
      return res.status(409).json({ message: 'Bus cannot be deleted while transport allocations exist.', code: 'DEPENDENT_ALLOCATIONS' });
    }
    res.json({ message: 'Bus deleted' });
  } catch (error) {
    sendError(res, error, 'Delete', 'Bus');
  }
});

const routeSelect = `
  SELECT r.route_id, r.start_point, r.end_point, r.fare,
         (SELECT COUNT(*) FROM transport_allocations ta WHERE ta.route_id = r.route_id) AS allocated_students
  FROM routes r`;

function routeFields(body, partial) {
  const allowed = ['start_point', 'end_point', 'fare'];
  requireBody(body, allowed, partial ? [] : allowed);
  if (partial && !allowed.some((field) => Object.prototype.hasOwnProperty.call(body, field))) {
    throw requestError(400, 'At least one permitted field is required');
  }
  const fields = {};
  if (Object.prototype.hasOwnProperty.call(body, 'start_point')) fields.start_point = text(body.start_point, 'Start point', 100);
  if (Object.prototype.hasOwnProperty.call(body, 'end_point')) fields.end_point = text(body.end_point, 'End point', 100);
  if (Object.prototype.hasOwnProperty.call(body, 'fare')) fields.fare = decimal(body.fare, 'Route fare');
  return fields;
}

router.get('/routes', async (req, res) => {
  try {
    const clauses = [];
    const values = [];
    if (req.query.search !== undefined && String(req.query.search).trim()) {
      const term = String(req.query.search).trim();
      if (term.length > 100) throw requestError(400, 'Search must be at most 100 characters');
      clauses.push('(r.start_point LIKE ? OR r.end_point LIKE ?)');
      values.push(`%${term}%`, `%${term}%`);
    }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const [rows] = await pool.execute(`${routeSelect} ${where} ORDER BY r.start_point, r.end_point`, values);
    res.json(rows);
  } catch (error) {
    sendError(res, error, 'Get', 'Route');
  }
});

router.get('/routes/:route_id', async (req, res) => {
  try {
    const routeId = parseId(req.params.route_id, 'Route ID');
    const [rows] = await pool.execute(`${routeSelect} WHERE r.route_id = ?`, [routeId]);
    if (!rows.length) return sendNotFound(res, 'Route');
    res.json(rows[0]);
  } catch (error) {
    sendError(res, error, 'Get', 'Route');
  }
});

router.post('/routes', async (req, res) => {
  try {
    const fields = routeFields(req.body, false);
    const [result] = await pool.execute(
      'INSERT INTO routes (start_point, end_point, fare) VALUES (?, ?, ?)',
      [fields.start_point, fields.end_point, fields.fare]
    );
    const [rows] = await pool.execute(`${routeSelect} WHERE r.route_id = ?`, [result.insertId]);
    res.status(201).json({ message: 'Route created', record: rows[0] });
  } catch (error) {
    sendError(res, error, 'Create', 'Route');
  }
});

router.put('/routes/:route_id', async (req, res) => {
  try {
    const routeId = parseId(req.params.route_id, 'Route ID');
    const fields = routeFields(req.body, true);
    const updated = await transaction(async (connection) => {
      const [routes] = await connection.execute('SELECT route_id FROM routes WHERE route_id = ? FOR UPDATE', [routeId]);
      if (!routes.length) return false;
      const names = Object.keys(fields);
      await connection.execute(
        `UPDATE routes SET ${names.map((field) => `${field} = ?`).join(', ')} WHERE route_id = ?`,
        [...names.map((field) => fields[field]), routeId]
      );
      return true;
    });
    if (!updated) return sendNotFound(res, 'Route');
    const [rows] = await pool.execute(`${routeSelect} WHERE r.route_id = ?`, [routeId]);
    res.json({ message: 'Route updated', record: rows[0] });
  } catch (error) {
    sendError(res, error, 'Update', 'Route');
  }
});

router.delete('/routes/:route_id', async (req, res) => {
  try {
    const routeId = parseId(req.params.route_id, 'Route ID');
    const result = await transaction(async (connection) => {
      const [routes] = await connection.execute('SELECT route_id FROM routes WHERE route_id = ? FOR UPDATE', [routeId]);
      if (!routes.length) return { found: false, allocations: 0 };
      const [allocations] = await connection.execute('SELECT COUNT(*) AS count FROM transport_allocations WHERE route_id = ?', [routeId]);
      if (Number(allocations[0].count)) return { found: true, allocations: Number(allocations[0].count) };
      await connection.execute('DELETE FROM routes WHERE route_id = ?', [routeId]);
      return { found: true, allocations: 0 };
    });
    if (!result.found) return sendNotFound(res, 'Route');
    if (result.allocations) {
      return res.status(409).json({ message: 'Route cannot be deleted while transport allocations exist.', code: 'DEPENDENT_ALLOCATIONS' });
    }
    res.json({ message: 'Route deleted' });
  } catch (error) {
    sendError(res, error, 'Delete', 'Route');
  }
});

const transportAllocationSelect = `
  SELECT ta.transport_allocation_id, ta.student_id, ta.buss_id, ta.route_id,
         st.student_id_no, u.name AS student_name,
         b.reg_number, b.capacity AS bus_capacity, b.driver_name, b.driver_phone,
         r.start_point, r.end_point, r.fare
  FROM transport_allocations ta
  JOIN students st ON st.student_id = ta.student_id
  JOIN users u ON u.user_id = st.user_id
  JOIN buss b ON b.buss_id = ta.buss_id
  JOIN routes r ON r.route_id = ta.route_id`;

router.get('/transport-allocations', async (req, res) => {
  try {
    const clauses = [];
    const values = [];
    const studentId = optionalQueryId(req.query.student_id, 'Student ID');
    const busId = optionalQueryId(req.query.buss_id, 'Bus ID');
    const routeId = optionalQueryId(req.query.route_id, 'Route ID');
    if (studentId) {
      clauses.push('ta.student_id = ?');
      values.push(studentId);
    }
    if (busId) {
      clauses.push('ta.buss_id = ?');
      values.push(busId);
    }
    if (routeId) {
      clauses.push('ta.route_id = ?');
      values.push(routeId);
    }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const [rows] = await pool.execute(`${transportAllocationSelect} ${where} ORDER BY b.reg_number, st.student_id_no`, values);
    res.json(rows);
  } catch (error) {
    sendError(res, error, 'Get', 'Transport allocation');
  }
});

router.get('/transport-allocations/:allocation_id', async (req, res) => {
  try {
    const allocationId = parseId(req.params.allocation_id, 'Allocation ID');
    const [rows] = await pool.execute(`${transportAllocationSelect} WHERE ta.transport_allocation_id = ?`, [allocationId]);
    if (!rows.length) return sendNotFound(res, 'Transport allocation');
    res.json(rows[0]);
  } catch (error) {
    sendError(res, error, 'Get', 'Transport allocation');
  }
});

router.post('/transport-allocations', async (req, res) => {
  try {
    const body = requireBody(req.body, ['student_id', 'buss_id', 'route_id'], ['student_id', 'buss_id', 'route_id']);
    const studentId = parseId(body.student_id, 'Student ID');
    const busId = parseId(body.buss_id, 'Bus ID');
    const routeId = parseId(body.route_id, 'Route ID');
    const allocationId = await transaction(async (connection) => {
      await requireStudent(connection, studentId, true);
      const [buses] = await connection.execute('SELECT buss_id, capacity FROM buss WHERE buss_id = ? FOR UPDATE', [busId]);
      if (!buses.length) throw requestError(400, 'Selected bus does not exist', 'INVALID_REFERENCE');
      const [routes] = await connection.execute('SELECT route_id FROM routes WHERE route_id = ? FOR UPDATE', [routeId]);
      if (!routes.length) throw requestError(400, 'Selected route does not exist', 'INVALID_REFERENCE');
      const [existing] = await connection.execute(
        'SELECT transport_allocation_id FROM transport_allocations WHERE student_id = ? LIMIT 1 FOR UPDATE',
        [studentId]
      );
      if (existing.length) throw requestError(409, 'Student already has a current transport allocation', 'DUPLICATE_ALLOCATION');
      const [counts] = await connection.execute('SELECT COUNT(*) AS count FROM transport_allocations WHERE buss_id = ?', [busId]);
      if (Number(counts[0].count) >= Number(buses[0].capacity)) {
        throw requestError(409, 'Bus has no available capacity', 'BUS_FULL');
      }
      const [inserted] = await connection.execute(
        'INSERT INTO transport_allocations (student_id, buss_id, route_id) VALUES (?, ?, ?)',
        [studentId, busId, routeId]
      );
      return inserted.insertId;
    });
    const [rows] = await pool.execute(`${transportAllocationSelect} WHERE ta.transport_allocation_id = ?`, [allocationId]);
    res.status(201).json({ message: 'Student allocated to transport', record: rows[0] });
  } catch (error) {
    sendError(res, error, 'Create', 'Transport allocation');
  }
});

router.put('/transport-allocations/:allocation_id', async (req, res) => {
  try {
    const allocationId = parseId(req.params.allocation_id, 'Allocation ID');
    const body = requireBody(req.body, ['buss_id', 'route_id']);
    if (!Object.keys(body).length) throw requestError(400, 'At least one permitted field is required');
    const busId = body.buss_id === undefined ? null : parseId(body.buss_id, 'Bus ID');
    const routeId = body.route_id === undefined ? null : parseId(body.route_id, 'Route ID');
    const updated = await transaction(async (connection) => {
      const [allocations] = await connection.execute(
        'SELECT transport_allocation_id, student_id, buss_id, route_id FROM transport_allocations WHERE transport_allocation_id = ?',
        [allocationId]
      );
      if (!allocations.length) return false;
      const allocation = allocations[0];
      await requireStudent(connection, Number(allocation.student_id), true);
      const [lockedAllocations] = await connection.execute(
        'SELECT transport_allocation_id, student_id, buss_id, route_id FROM transport_allocations WHERE transport_allocation_id = ? FOR UPDATE',
        [allocationId]
      );
      if (!lockedAllocations.length) return false;
      const nextBusId = busId ?? Number(allocation.buss_id);
      const nextRouteId = routeId ?? Number(allocation.route_id);
      const [buses] = await connection.execute('SELECT buss_id, capacity FROM buss WHERE buss_id = ? FOR UPDATE', [nextBusId]);
      if (!buses.length) throw requestError(400, 'Selected bus does not exist', 'INVALID_REFERENCE');
      const [routes] = await connection.execute('SELECT route_id FROM routes WHERE route_id = ? FOR UPDATE', [nextRouteId]);
      if (!routes.length) throw requestError(400, 'Selected route does not exist', 'INVALID_REFERENCE');
      if (nextBusId !== Number(allocation.buss_id)) {
        const [counts] = await connection.execute(
          'SELECT COUNT(*) AS count FROM transport_allocations WHERE buss_id = ? AND transport_allocation_id <> ?',
          [nextBusId, allocationId]
        );
        if (Number(counts[0].count) >= Number(buses[0].capacity)) {
          throw requestError(409, 'Bus has no available capacity', 'BUS_FULL');
        }
      }
      await connection.execute(
        'UPDATE transport_allocations SET buss_id = ?, route_id = ? WHERE transport_allocation_id = ?',
        [nextBusId, nextRouteId, allocationId]
      );
      return true;
    });
    if (!updated) return sendNotFound(res, 'Transport allocation');
    const [rows] = await pool.execute(`${transportAllocationSelect} WHERE ta.transport_allocation_id = ?`, [allocationId]);
    res.json({ message: 'Transport allocation updated', record: rows[0] });
  } catch (error) {
    sendError(res, error, 'Update', 'Transport allocation');
  }
});

router.delete('/transport-allocations/:allocation_id', async (req, res) => {
  try {
    const allocationId = parseId(req.params.allocation_id, 'Allocation ID');
    const removed = await transaction(async (connection) => {
      const [allocations] = await connection.execute(
        'SELECT transport_allocation_id, student_id FROM transport_allocations WHERE transport_allocation_id = ?',
        [allocationId]
      );
      if (!allocations.length) return false;
      await requireStudent(connection, Number(allocations[0].student_id), true);
      const [lockedAllocations] = await connection.execute(
        'SELECT transport_allocation_id FROM transport_allocations WHERE transport_allocation_id = ? FOR UPDATE',
        [allocationId]
      );
      if (!lockedAllocations.length) return false;
      await connection.execute('DELETE FROM transport_allocations WHERE transport_allocation_id = ?', [allocationId]);
      return true;
    });
    if (!removed) return sendNotFound(res, 'Transport allocation');
    res.json({ message: 'Transport allocation removed' });
  } catch (error) {
    sendError(res, error, 'Delete', 'Transport allocation');
  }
});

module.exports = router;
