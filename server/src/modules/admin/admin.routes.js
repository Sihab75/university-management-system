const express = require('express');
const bcrypt = require('bcryptjs');
const { pool } = require('../../config/db');
const { authenticate, authorize } = require('../../middleware/auth');
const router = express.Router();
router.use(authenticate, authorize('Admin'));

const studentSelect = `
  SELECT s.student_id, s.student_id_no, s.batch_id, s.admission_date,
         u.name, u.email, u.phone, u.status,
         b.name AS batch_name, b.year AS batch_year,
         p.program_id, p.name AS program_name,
         d.dept_id, d.name AS department_name, d.code AS department_code,
         f.faculty_id, f.name AS faculty_name,
         c.campus_id, c.name AS campus_name
  FROM students s
  JOIN users u ON u.user_id = s.user_id
  LEFT JOIN batches b ON b.batch_id = s.batch_id
  LEFT JOIN programs p ON p.program_id = b.program_id
  LEFT JOIN departments d ON d.dept_id = p.dept_id
  LEFT JOIN faculties f ON f.faculty_id = d.faculty_id
  LEFT JOIN campuses c ON c.campus_id = f.campus_id`;

function studentError(status, message, code) {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  return error;
}

function requireObjectBody(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw studentError(400, 'A JSON object is required', 'INVALID_INPUT');
  }
}

function requiredText(value, label, maxLength) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > maxLength) {
    throw studentError(400, `${label} is required and must be at most ${maxLength} characters`, 'INVALID_INPUT');
  }
  return value.trim();
}

function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function batchId(value) {
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) {
    throw studentError(400, 'A valid batch is required', 'INVALID_INPUT');
  }
  return parsed;
}

function normalizeStudentCreate(body) {
  requireObjectBody(body);
  const name = requiredText(body.name, 'Name', 100);
  const email = requiredText(body.email, 'Email', 100).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw studentError(400, 'A valid email address is required', 'INVALID_INPUT');
  }
  const studentIdNo = requiredText(body.student_id_no, 'Student ID', 30);
  const admissionDate = body.admission_date;
  if (!validDate(admissionDate)) {
    throw studentError(400, 'Admission date must be a valid YYYY-MM-DD date', 'INVALID_INPUT');
  }
  if (typeof body.password !== 'string' || body.password.length < 8 || Buffer.byteLength(body.password, 'utf8') > 72) {
    throw studentError(400, 'Initial password must be at least 8 characters and at most 72 UTF-8 bytes', 'INVALID_INPUT');
  }
  const phone = body.phone === undefined || body.phone === null || body.phone === ''
    ? null
    : requiredText(body.phone, 'Phone', 20);
  return { name, email, studentIdNo, admissionDate, password: body.password, phone, batchId: batchId(body.batch_id) };
}

function normalizeStudentUpdate(body) {
  requireObjectBody(body);
  const allowed = ['name', 'email', 'phone', 'student_id_no', 'batch_id', 'admission_date'];
  const unknown = Object.keys(body).filter((key) => !allowed.includes(key));
  if (unknown.length) throw studentError(400, `Fields cannot be updated: ${unknown.join(', ')}`, 'INVALID_INPUT');
  if (!allowed.some((key) => Object.prototype.hasOwnProperty.call(body, key))) {
    throw studentError(400, 'At least one permitted field is required', 'INVALID_INPUT');
  }

  const update = {};
  if (Object.prototype.hasOwnProperty.call(body, 'name')) update.name = requiredText(body.name, 'Name', 100);
  if (Object.prototype.hasOwnProperty.call(body, 'email')) {
    update.email = requiredText(body.email, 'Email', 100).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(update.email)) {
      throw studentError(400, 'A valid email address is required', 'INVALID_INPUT');
    }
  }
  if (Object.prototype.hasOwnProperty.call(body, 'phone')) {
    update.phone = body.phone === null || body.phone === '' ? null : requiredText(body.phone, 'Phone', 20);
  }
  if (Object.prototype.hasOwnProperty.call(body, 'student_id_no')) {
    update.studentIdNo = requiredText(body.student_id_no, 'Student ID', 30);
  }
  if (Object.prototype.hasOwnProperty.call(body, 'batch_id')) update.batchId = batchId(body.batch_id);
  if (Object.prototype.hasOwnProperty.call(body, 'admission_date')) {
    if (!validDate(body.admission_date)) {
      throw studentError(400, 'Admission date must be a valid YYYY-MM-DD date', 'INVALID_INPUT');
    }
    update.admissionDate = body.admission_date;
  }
  return update;
}

function parseStudentId(value) {
  if (!/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(Number(value))) {
    throw studentError(400, 'Student ID must be a positive integer', 'INVALID_INPUT');
  }
  return Number(value);
}

async function findStudent(db, id) {
  const [rows] = await db.execute(`${studentSelect} WHERE s.student_id = ?`, [id]);
  return rows[0] || null;
}

async function withTransaction(work) {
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
        console.error('Transaction rollback failed:', rollbackError);
      }
    }
    throw error;
  } finally {
    connection.release();
  }
}

function handleStudentError(res, error, operation) {
  if (error.status) return res.status(error.status).json({ message: error.message, code: error.code });
  if (error.code === 'ER_DUP_ENTRY') {
    return res.status(409).json({ message: 'Email or student ID is already in use', code: 'DUPLICATE_STUDENT' });
  }
  if (error.code === 'ER_NO_REFERENCED_ROW_2') {
    return res.status(400).json({ message: 'The selected batch does not exist', code: 'INVALID_BATCH' });
  }
  if (error.code === 'ER_ROW_IS_REFERENCED_2' || error.code === 'ER_ROW_IS_REFERENCED') {
    return res.status(409).json({ message: 'Student has dependent records; physical deletion is unsafe. Deactivate the account instead.' });
  }
  console.error(`${operation} error:`, error);
  return res.status(500).json({ message: 'Unable to complete student request' });
}

const teacherSelect = `
  SELECT t.teacher_id, t.user_id, t.dept_id, t.designation, t.joining_date,
         u.name, u.email, u.phone, u.status,
         d.name AS department_name, d.code AS department_code,
         f.faculty_id, f.name AS faculty_name,
         c.campus_id, c.name AS campus_name
  FROM teachers t
  JOIN users u ON u.user_id = t.user_id
  LEFT JOIN departments d ON d.dept_id = t.dept_id
  LEFT JOIN faculties f ON f.faculty_id = d.faculty_id
  LEFT JOIN campuses c ON c.campus_id = f.campus_id`;

function teacherError(status, message, code) {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  return error;
}

function requiredTeacherText(value, label, maxLength) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > maxLength) {
    throw teacherError(400, `${label} is required and must be at most ${maxLength} characters`, 'INVALID_INPUT');
  }
  return value.trim();
}

function teacherDepartmentId(value) {
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) {
    throw teacherError(400, 'A valid department is required', 'INVALID_INPUT');
  }
  return parsed;
}

function normalizeTeacherCreate(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw teacherError(400, 'A JSON object is required', 'INVALID_INPUT');
  }
  const allowed = ['name', 'email', 'phone', 'designation', 'joining_date', 'dept_id', 'password'];
  const unknown = Object.keys(body).filter((key) => !allowed.includes(key));
  if (unknown.length) throw teacherError(400, `Fields are not accepted: ${unknown.join(', ')}`, 'INVALID_INPUT');
  const name = requiredTeacherText(body.name, 'Name', 100);
  const email = requiredTeacherText(body.email, 'Email', 100).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw teacherError(400, 'A valid email address is required', 'INVALID_INPUT');
  }
  const designation = requiredTeacherText(body.designation, 'Designation', 60);
  if (!validDate(body.joining_date)) {
    throw teacherError(400, 'Joining date must be a valid YYYY-MM-DD date', 'INVALID_INPUT');
  }
  if (typeof body.password !== 'string' || body.password.length < 8 || Buffer.byteLength(body.password, 'utf8') > 72) {
    throw teacherError(400, 'Initial password must be at least 8 characters and at most 72 UTF-8 bytes', 'INVALID_INPUT');
  }
  const phone = body.phone === undefined || body.phone === null || body.phone === ''
    ? null
    : requiredTeacherText(body.phone, 'Phone', 20);
  return {
    name,
    email,
    phone,
    designation,
    joiningDate: body.joining_date,
    departmentId: teacherDepartmentId(body.dept_id),
    password: body.password
  };
}

function normalizeTeacherUpdate(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw teacherError(400, 'A JSON object is required', 'INVALID_INPUT');
  }
  const allowed = ['name', 'email', 'phone', 'designation', 'joining_date', 'dept_id'];
  const unknown = Object.keys(body).filter((key) => !allowed.includes(key));
  if (unknown.length) throw teacherError(400, `Fields cannot be updated: ${unknown.join(', ')}`, 'INVALID_INPUT');
  if (!allowed.some((key) => Object.prototype.hasOwnProperty.call(body, key))) {
    throw teacherError(400, 'At least one permitted field is required', 'INVALID_INPUT');
  }
  const update = {};
  if (Object.prototype.hasOwnProperty.call(body, 'name')) update.name = requiredTeacherText(body.name, 'Name', 100);
  if (Object.prototype.hasOwnProperty.call(body, 'email')) {
    update.email = requiredTeacherText(body.email, 'Email', 100).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(update.email)) {
      throw teacherError(400, 'A valid email address is required', 'INVALID_INPUT');
    }
  }
  if (Object.prototype.hasOwnProperty.call(body, 'phone')) {
    update.phone = body.phone === null || body.phone === '' ? null : requiredTeacherText(body.phone, 'Phone', 20);
  }
  if (Object.prototype.hasOwnProperty.call(body, 'designation')) {
    update.designation = requiredTeacherText(body.designation, 'Designation', 60);
  }
  if (Object.prototype.hasOwnProperty.call(body, 'joining_date')) {
    if (!validDate(body.joining_date)) {
      throw teacherError(400, 'Joining date must be a valid YYYY-MM-DD date', 'INVALID_INPUT');
    }
    update.joiningDate = body.joining_date;
  }
  if (Object.prototype.hasOwnProperty.call(body, 'dept_id')) update.departmentId = teacherDepartmentId(body.dept_id);
  return update;
}

function parseTeacherId(value) {
  if (!/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(Number(value))) {
    throw teacherError(400, 'Teacher ID must be a positive integer', 'INVALID_INPUT');
  }
  return Number(value);
}

async function findTeacher(db, id) {
  const [rows] = await db.execute(`${teacherSelect} WHERE t.teacher_id = ?`, [id]);
  return rows[0] || null;
}

function handleTeacherError(res, error, operation) {
  if (error.status) return res.status(error.status).json({ message: error.message, code: error.code });
  if (error.code === 'ER_DUP_ENTRY') {
    return res.status(409).json({ message: 'Email is already in use', code: 'DUPLICATE_EMAIL' });
  }
  if (error.code === 'ER_NO_REFERENCED_ROW_2') {
    return res.status(400).json({ message: 'The selected department does not exist', code: 'INVALID_DEPARTMENT' });
  }
  if (error.code === 'ER_ROW_IS_REFERENCED_2' || error.code === 'ER_ROW_IS_REFERENCED') {
    return res.status(409).json({
      message: 'Teacher account has dependent records; physical deletion is unsafe. Deactivate the account instead.',
      code: 'DEPENDENT_RECORDS'
    });
  }
  console.error(`${operation} error:`, error);
  return res.status(500).json({ message: 'Unable to complete teacher request' });
}

router.get('/dashboard', async (_req, res) => {
  try {
    const checks = [
      ['students','SELECT COUNT(*) AS value FROM students'],
      ['teachers','SELECT COUNT(*) AS value FROM teachers'],
      ['departments','SELECT COUNT(*) AS value FROM departments'],
      ['courses','SELECT COUNT(*) AS value FROM courses'],
      ['programs','SELECT COUNT(*) AS value FROM programs'],
      ['campuses','SELECT COUNT(*) AS value FROM campuses'],
      ['semesters','SELECT COUNT(*) AS value FROM semesters'],
      ['courseOfferings','SELECT COUNT(*) AS value FROM sections'],
      ['totalInvoices','SELECT COUNT(*) AS value FROM invoices'],
      ['totalInvoiceAmount','SELECT COALESCE(SUM(total_amount),0) AS value FROM invoices'],
      ['totalPaid','SELECT COALESCE(SUM(amount_paid),0) AS value FROM payments'],
      ['outstandingPayments','SELECT COALESCE(SUM(GREATEST(total_amount - COALESCE((SELECT SUM(p.amount_paid) FROM payments p WHERE p.invoice_id=i.invoice_id),0),0)),0) AS value FROM invoices i']
    ];
    const entries = await Promise.all(checks.map(async ([key, sql]) => {
      const [rows] = await pool.query(sql);
      return [key, Number(rows[0].value)];
    }));
    const distributionQueries = [
      ['studentsByDepartment', `
        SELECT d.name AS label, COUNT(*) AS value
        FROM students st
        JOIN batches b ON b.batch_id=st.batch_id
        JOIN programs p ON p.program_id=b.program_id
        JOIN departments d ON d.dept_id=p.dept_id
        GROUP BY d.dept_id,d.name ORDER BY d.name
      `],
      ['coursesByDepartment', `
        SELECT d.name AS label, COUNT(*) AS value
        FROM courses c JOIN departments d ON d.dept_id=c.dept_id
        GROUP BY d.dept_id,d.name ORDER BY d.name
      `],
      ['registrationsBySemester', `
        SELECT sem.name AS label, COUNT(*) AS value
        FROM course_registration cr JOIN semesters sem ON sem.semester_id=cr.semester_id
        GROUP BY sem.semester_id,sem.name ORDER BY sem.start_date DESC
      `]
    ];
    const distributions = {};
    for (const [key, sql] of distributionQueries) {
      const [rows] = await pool.query(sql);
      distributions[key] = rows.map((row) => ({ label: row.label, value: Number(row.value) }));
    }
    res.json({ ...Object.fromEntries(entries), ...distributions });
  } catch (error) {
    console.error('Dashboard error:', error);
    res.status(500).json({ message: 'Unable to load dashboard' });
  }
});

router.get('/students', async (_req, res) => {
  try {
    const [rows] = await pool.query(`${studentSelect} ORDER BY s.student_id`);
    res.json(rows);
  } catch (error) {
    handleStudentError(res, error, 'Get students');
  }
});

router.get('/students/:studentId', async (req, res) => {
  try {
    const id = parseStudentId(req.params.studentId);
    const student = await findStudent(pool, id);
    if (!student) return res.status(404).json({ message: 'Student not found' });
    res.json(student);
  } catch (error) {
    handleStudentError(res, error, 'Get student profile');
  }
});

router.post('/students', async (req, res) => {
  try {
    const input = normalizeStudentCreate(req.body);
    const student = await withTransaction(async (connection) => {
      const [emailRows] = await connection.execute('SELECT user_id FROM users WHERE email = ? LIMIT 1', [input.email]);
      if (emailRows.length) throw studentError(409, 'Email is already in use', 'DUPLICATE_EMAIL');

      const [idRows] = await connection.execute('SELECT student_id FROM students WHERE student_id_no = ? LIMIT 1', [input.studentIdNo]);
      if (idRows.length) throw studentError(409, 'Student ID is already in use', 'DUPLICATE_STUDENT_ID');

      const [batchRows] = await connection.execute('SELECT batch_id FROM batches WHERE batch_id = ? LIMIT 1', [input.batchId]);
      if (!batchRows.length) throw studentError(400, 'Selected batch does not exist', 'INVALID_BATCH');

      const [roleRows] = await connection.execute('SELECT role_id FROM roles WHERE name = ? LIMIT 1', ['Student']);
      if (!roleRows.length) throw studentError(500, 'Student role is not configured', 'STUDENT_ROLE_MISSING');

      const passwordHash = await bcrypt.hash(input.password, 12);
      const [userResult] = await connection.execute(
        'INSERT INTO users (role_id, name, email, password_hash, phone, status) VALUES (?, ?, ?, ?, ?, ?)',
        [roleRows[0].role_id, input.name, input.email, passwordHash, input.phone, 'active']
      );
      const [studentResult] = await connection.execute(
        'INSERT INTO students (user_id, student_id_no, batch_id, admission_date) VALUES (?, ?, ?, ?)',
        [userResult.insertId, input.studentIdNo, input.batchId, input.admissionDate]
      );
      return findStudent(connection, studentResult.insertId);
    });
    res.status(201).json({ message: 'Student created', student });
  } catch (error) {
    handleStudentError(res, error, 'Create student');
  }
});

router.put('/students/:studentId', async (req, res) => {
  try {
    const id = parseStudentId(req.params.studentId);
    const update = normalizeStudentUpdate(req.body);
    const student = await withTransaction(async (connection) => {
      const [existingRows] = await connection.execute(
        'SELECT student_id, user_id FROM students WHERE student_id = ? FOR UPDATE',
        [id]
      );
      if (!existingRows.length) throw studentError(404, 'Student not found', 'STUDENT_NOT_FOUND');
      const existing = existingRows[0];

      if (update.email !== undefined) {
        const [duplicates] = await connection.execute(
          'SELECT user_id FROM users WHERE email = ? AND user_id <> ? LIMIT 1',
          [update.email, existing.user_id]
        );
        if (duplicates.length) throw studentError(409, 'Email is already in use', 'DUPLICATE_EMAIL');
      }
      if (update.studentIdNo !== undefined) {
        const [duplicates] = await connection.execute(
          'SELECT student_id FROM students WHERE student_id_no = ? AND student_id <> ? LIMIT 1',
          [update.studentIdNo, id]
        );
        if (duplicates.length) throw studentError(409, 'Student ID is already in use', 'DUPLICATE_STUDENT_ID');
      }
      if (update.batchId !== undefined) {
        const [batches] = await connection.execute('SELECT batch_id FROM batches WHERE batch_id = ? LIMIT 1', [update.batchId]);
        if (!batches.length) throw studentError(400, 'Selected batch does not exist', 'INVALID_BATCH');
      }

      const userFields = ['name', 'email', 'phone'].filter((field) => update[field] !== undefined);
      if (userFields.length) {
        const assignments = userFields.map((field) => `${field} = ?`).join(', ');
        await connection.execute(
          `UPDATE users SET ${assignments} WHERE user_id = ?`,
          [...userFields.map((field) => update[field]), existing.user_id]
        );
      }
      const studentFields = [
        ['studentIdNo', 'student_id_no'],
        ['batchId', 'batch_id'],
        ['admissionDate', 'admission_date']
      ].filter(([key]) => update[key] !== undefined);
      if (studentFields.length) {
        const assignments = studentFields.map(([, column]) => `${column} = ?`).join(', ');
        await connection.execute(
          `UPDATE students SET ${assignments} WHERE student_id = ?`,
          [...studentFields.map(([key]) => update[key]), id]
        );
      }
      return findStudent(connection, id);
    });
    res.json({ message: 'Student updated', student });
  } catch (error) {
    handleStudentError(res, error, 'Update student');
  }
});

router.patch('/students/:studentId/deactivate', async (req, res) => {
  try {
    const id = parseStudentId(req.params.studentId);
    await withTransaction(async (connection) => {
      const [rows] = await connection.execute('SELECT user_id FROM students WHERE student_id = ? FOR UPDATE', [id]);
      if (!rows.length) throw studentError(404, 'Student not found', 'STUDENT_NOT_FOUND');
      await connection.execute("UPDATE users SET status = 'inactive' WHERE user_id = ?", [rows[0].user_id]);
    });
    res.json({ message: 'Student account deactivated' });
  } catch (error) {
    handleStudentError(res, error, 'Deactivate student');
  }
});

router.patch('/students/:studentId/password', async (req, res) => {
  try {
    const id = parseStudentId(req.params.studentId);
    const { newPassword } = req.body || {};
    if (typeof newPassword !== 'string' || newPassword.length < 8 || Buffer.byteLength(newPassword, 'utf8') > 72) {
      return res.status(400).json({ message: 'New password must be at least 8 characters and at most 72 UTF-8 bytes', code: 'INVALID_PASSWORD' });
    }
    const result = await withTransaction(async (connection) => {
      const [rows] = await connection.execute(
        'SELECT u.user_id FROM students s JOIN users u ON u.user_id=s.user_id WHERE s.student_id=? FOR UPDATE',
        [id]
      );
      if (!rows.length) return null;
      const hash = await bcrypt.hash(newPassword, 12);
      await connection.execute('UPDATE users SET password_hash=? WHERE user_id=?', [hash, rows[0].user_id]);
      return true;
    });
    if (!result) return res.status(404).json({ message: 'Student not found', code: 'STUDENT_NOT_FOUND' });
    res.json({ message: 'Student password reset successfully' });
  } catch (error) {
    handleStudentError(res, error, 'Reset student password');
  }
});

router.delete('/students/:studentId', async (req, res) => {
  try {
    const id = parseStudentId(req.params.studentId);
    const dependencies = await withTransaction(async (connection) => {
      const [rows] = await connection.execute('SELECT user_id FROM students WHERE student_id = ? FOR UPDATE', [id]);
      if (!rows.length) throw studentError(404, 'Student not found', 'STUDENT_NOT_FOUND');
      const userId = rows[0].user_id;
      const references = [
        ['course registrations', 'SELECT COUNT(*) AS count FROM course_registration WHERE student_id = ?', id],
        ['attendance records', 'SELECT COUNT(*) AS count FROM attendance_logs WHERE student_id = ?', id],
        ['marks', 'SELECT COUNT(*) AS count FROM marks WHERE student_id = ?', id],
        ['grades', 'SELECT COUNT(*) AS count FROM grades WHERE student_id = ?', id],
        ['transcripts', 'SELECT COUNT(*) AS count FROM transcripts WHERE student_id = ?', id],
        ['invoices and financial records', 'SELECT COUNT(*) AS count FROM invoices WHERE student_id = ?', id],
        ['hostel allocations', 'SELECT COUNT(*) AS count FROM hostel_allocations WHERE student_id = ?', id],
        ['transport allocations', 'SELECT COUNT(*) AS count FROM transport_allocations WHERE student_id = ?', id],
        ['library loans', 'SELECT COUNT(*) AS count FROM book_loan WHERE user_id = ?', userId],
        ['teacher profile', 'SELECT COUNT(*) AS count FROM teachers WHERE user_id = ?', userId]
      ];
      const found = [];
      for (const [label, sql, value] of references) {
        const [countRows] = await connection.execute(sql, [value]);
        if (Number(countRows[0].count) > 0) found.push(label);
      }
      if (found.length) return found;
      await connection.execute('DELETE FROM students WHERE student_id = ?', [id]);
      await connection.execute('DELETE FROM users WHERE user_id = ?', [userId]);
      return [];
    });
    if (dependencies.length) {
      return res.status(409).json({
        message: `Student has dependent records (${dependencies.join(', ')}); physical deletion is unsafe. Deactivate the account instead.`,
        dependencies
      });
    }
    res.json({ message: 'Student and user account deleted; no dependent records were found' });
  } catch (error) {
    handleStudentError(res, error, 'Delete student');
  }
});

router.get('/teachers', async (_req, res) => {
  try {
    const [rows] = await pool.query(`${teacherSelect} ORDER BY t.teacher_id`);
    res.json(rows);
  } catch (error) {
    handleTeacherError(res, error, 'Get teachers');
  }
});

router.get('/teachers/:teacherId', async (req, res) => {
  try {
    const id = parseTeacherId(req.params.teacherId);
    const teacher = await findTeacher(pool, id);
    if (!teacher) return res.status(404).json({ message: 'Teacher not found' });
    res.json(teacher);
  } catch (error) {
    handleTeacherError(res, error, 'Get teacher profile');
  }
});

router.post('/teachers', async (req, res) => {
  try {
    const input = normalizeTeacherCreate(req.body);
    const teacher = await withTransaction(async (connection) => {
      const [emailRows] = await connection.execute('SELECT user_id FROM users WHERE email = ? LIMIT 1', [input.email]);
      if (emailRows.length) throw teacherError(409, 'Email is already in use', 'DUPLICATE_EMAIL');

      const [departmentRows] = await connection.execute(
        'SELECT dept_id FROM departments WHERE dept_id = ? LIMIT 1',
        [input.departmentId]
      );
      if (!departmentRows.length) {
        throw teacherError(400, 'Selected department does not exist', 'INVALID_DEPARTMENT');
      }

      const [roleRows] = await connection.execute('SELECT role_id FROM roles WHERE name = ? LIMIT 1', ['Teacher']);
      if (!roleRows.length) throw teacherError(500, 'Teacher role is not configured', 'TEACHER_ROLE_MISSING');

      const passwordHash = await bcrypt.hash(input.password, 12);
      const [userResult] = await connection.execute(
        'INSERT INTO users (role_id, name, email, password_hash, phone, status) VALUES (?, ?, ?, ?, ?, ?)',
        [roleRows[0].role_id, input.name, input.email, passwordHash, input.phone, 'active']
      );
      const [teacherResult] = await connection.execute(
        'INSERT INTO teachers (user_id, dept_id, designation, joining_date) VALUES (?, ?, ?, ?)',
        [userResult.insertId, input.departmentId, input.designation, input.joiningDate]
      );
      return findTeacher(connection, teacherResult.insertId);
    });
    res.status(201).json({ message: 'Teacher created', teacher });
  } catch (error) {
    handleTeacherError(res, error, 'Create teacher');
  }
});

router.put('/teachers/:teacherId', async (req, res) => {
  try {
    const id = parseTeacherId(req.params.teacherId);
    const update = normalizeTeacherUpdate(req.body);
    const teacher = await withTransaction(async (connection) => {
      const [existingRows] = await connection.execute(
        'SELECT teacher_id, user_id FROM teachers WHERE teacher_id = ? FOR UPDATE',
        [id]
      );
      if (!existingRows.length) throw teacherError(404, 'Teacher not found', 'TEACHER_NOT_FOUND');
      const existing = existingRows[0];

      if (update.email !== undefined) {
        const [duplicates] = await connection.execute(
          'SELECT user_id FROM users WHERE email = ? AND user_id <> ? LIMIT 1',
          [update.email, existing.user_id]
        );
        if (duplicates.length) throw teacherError(409, 'Email is already in use', 'DUPLICATE_EMAIL');
      }
      if (update.departmentId !== undefined) {
        const [departments] = await connection.execute(
          'SELECT dept_id FROM departments WHERE dept_id = ? LIMIT 1',
          [update.departmentId]
        );
        if (!departments.length) {
          throw teacherError(400, 'Selected department does not exist', 'INVALID_DEPARTMENT');
        }
      }

      const userFields = ['name', 'email', 'phone'].filter((field) => update[field] !== undefined);
      if (userFields.length) {
        const assignments = userFields.map((field) => `${field} = ?`).join(', ');
        await connection.execute(
          `UPDATE users SET ${assignments} WHERE user_id = ?`,
          [...userFields.map((field) => update[field]), existing.user_id]
        );
      }
      const teacherFields = [
        ['departmentId', 'dept_id'],
        ['designation', 'designation'],
        ['joiningDate', 'joining_date']
      ].filter(([key]) => update[key] !== undefined);
      if (teacherFields.length) {
        const assignments = teacherFields.map(([, column]) => `${column} = ?`).join(', ');
        await connection.execute(
          `UPDATE teachers SET ${assignments} WHERE teacher_id = ?`,
          [...teacherFields.map(([key]) => update[key]), id]
        );
      }
      return findTeacher(connection, id);
    });
    res.json({ message: 'Teacher updated', teacher });
  } catch (error) {
    handleTeacherError(res, error, 'Update teacher');
  }
});

router.patch('/teachers/:teacherId/deactivate', async (req, res) => {
  try {
    const id = parseTeacherId(req.params.teacherId);
    await withTransaction(async (connection) => {
      const [rows] = await connection.execute(
        'SELECT user_id FROM teachers WHERE teacher_id = ? FOR UPDATE',
        [id]
      );
      if (!rows.length) throw teacherError(404, 'Teacher not found', 'TEACHER_NOT_FOUND');
      await connection.execute("UPDATE users SET status = 'inactive' WHERE user_id = ?", [rows[0].user_id]);
    });
    res.json({ message: 'Teacher account deactivated' });
  } catch (error) {
    handleTeacherError(res, error, 'Deactivate teacher');
  }
});

router.patch('/teachers/:teacherId/password', async (req, res) => {
  try {
    const id = parseTeacherId(req.params.teacherId);
    const { newPassword } = req.body || {};
    if (typeof newPassword !== 'string' || newPassword.length < 8 || Buffer.byteLength(newPassword, 'utf8') > 72) {
      return res.status(400).json({ message: 'New password must be at least 8 characters and at most 72 UTF-8 bytes', code: 'INVALID_PASSWORD' });
    }
    const result = await withTransaction(async (connection) => {
      const [rows] = await connection.execute(
        'SELECT u.user_id FROM teachers t JOIN users u ON u.user_id=t.user_id WHERE t.teacher_id=? FOR UPDATE',
        [id]
      );
      if (!rows.length) return null;
      const hash = await bcrypt.hash(newPassword, 12);
      await connection.execute('UPDATE users SET password_hash=? WHERE user_id=?', [hash, rows[0].user_id]);
      return true;
    });
    if (!result) return res.status(404).json({ message: 'Teacher not found', code: 'TEACHER_NOT_FOUND' });
    res.json({ message: 'Teacher password reset successfully' });
  } catch (error) {
    handleTeacherError(res, error, 'Reset teacher password');
  }
});

router.delete('/teachers/:teacherId', async (req, res) => {
  try {
    const id = parseTeacherId(req.params.teacherId);
    await withTransaction(async (connection) => {
      const [rows] = await connection.execute(
        'SELECT user_id FROM teachers WHERE teacher_id = ? FOR UPDATE',
        [id]
      );
      if (!rows.length) throw teacherError(404, 'Teacher not found', 'TEACHER_NOT_FOUND');
      await connection.execute('DELETE FROM teachers WHERE teacher_id = ?', [id]);
      await connection.execute('DELETE FROM users WHERE user_id = ?', [rows[0].user_id]);
    });
    res.json({ message: 'Teacher and user account deleted; no dependent records were found' });
  } catch (error) {
    handleTeacherError(res, error, 'Delete teacher');
  }
});

const academicModules = {
  campuses: {
    table: 'campuses',
    id: 'campus_id',
    label: 'Campus',
    fields: [
      { name: 'name', type: 'text', max: 100 },
      { name: 'address', type: 'text', max: 255 }
    ],
    select: `SELECT c.campus_id, c.name, c.address FROM campuses c`,
    orderBy: 'c.name',
    dependencies: [['faculties', 'SELECT COUNT(*) AS count FROM faculties WHERE campus_id = ?']]
  },
  faculties: {
    table: 'faculties',
    id: 'faculty_id',
    label: 'Faculty',
    fields: [
      { name: 'campus_id', type: 'id' },
      { name: 'name', type: 'text', max: 100 }
    ],
    select: `SELECT f.faculty_id, f.campus_id, f.name,
        c.name AS campus_name, c.name AS campus, c.address AS campus_address
      FROM faculties f LEFT JOIN campuses c ON c.campus_id = f.campus_id`,
    orderBy: 'f.name',
    parent: { table: 'campuses', id: 'campus_id', label: 'Campus' },
    dependencies: [['departments', 'SELECT COUNT(*) AS count FROM departments WHERE faculty_id = ?']]
  },
  departments: {
    table: 'departments',
    id: 'dept_id',
    label: 'Department',
    fields: [
      { name: 'faculty_id', type: 'id' },
      { name: 'name', type: 'text', max: 100 },
      { name: 'code', type: 'text', max: 20 }
    ],
    select: `SELECT d.dept_id, d.faculty_id, d.name, d.code,
        f.name AS faculty_name, f.name AS faculty, f.campus_id,
        c.name AS campus_name, c.name AS campus
      FROM departments d
      LEFT JOIN faculties f ON f.faculty_id = d.faculty_id
      LEFT JOIN campuses c ON c.campus_id = f.campus_id`,
    orderBy: 'd.name',
    parent: { table: 'faculties', id: 'faculty_id', label: 'Faculty' },
    dependencies: [
      ['teachers', 'SELECT COUNT(*) AS count FROM teachers WHERE dept_id = ?'],
      ['courses', 'SELECT COUNT(*) AS count FROM courses WHERE dept_id = ?'],
      ['programs', 'SELECT COUNT(*) AS count FROM programs WHERE dept_id = ?']
    ]
  },
  programs: {
    table: 'programs',
    id: 'program_id',
    label: 'Program',
    fields: [
      { name: 'dept_id', type: 'id' },
      { name: 'duration_year', type: 'positiveInteger' },
      { name: 'name', type: 'text', max: 30 }
    ],
    select: `SELECT p.program_id, p.dept_id, p.duration_year, p.name,
        d.name AS department_name, d.name AS department, d.code AS department_code,
        f.faculty_id, f.name AS faculty_name, c.campus_id, c.name AS campus_name
      FROM programs p
      LEFT JOIN departments d ON d.dept_id = p.dept_id
      LEFT JOIN faculties f ON f.faculty_id = d.faculty_id
      LEFT JOIN campuses c ON c.campus_id = f.campus_id`,
    orderBy: 'p.name',
    parent: { table: 'departments', id: 'dept_id', label: 'Department' },
    dependencies: [
      ['batches', 'SELECT COUNT(*) AS count FROM batches WHERE program_id = ?'],
      ['semesters', 'SELECT COUNT(*) AS count FROM semesters WHERE program_id = ?'],
      ['curricula', 'SELECT COUNT(*) AS count FROM curricula WHERE program_id = ?'],
      ['fees', 'SELECT COUNT(*) AS count FROM fees WHERE program_id = ?']
    ]
  },
  batches: {
    table: 'batches',
    id: 'batch_id',
    label: 'Batch',
    fields: [
      { name: 'program_id', type: 'id' },
      { name: 'year', type: 'year' },
      { name: 'name', type: 'text', max: 30 }
    ],
    select: `SELECT b.batch_id, b.program_id, b.year, b.name,
        p.name AS program_name, p.name AS program, p.dept_id, d.name AS department_name,
        d.code AS department_code, f.faculty_id, f.name AS faculty_name,
        c.campus_id, c.name AS campus_name
      FROM batches b
      LEFT JOIN programs p ON p.program_id = b.program_id
      LEFT JOIN departments d ON d.dept_id = p.dept_id
      LEFT JOIN faculties f ON f.faculty_id = d.faculty_id
      LEFT JOIN campuses c ON c.campus_id = f.campus_id`,
    orderBy: 'b.year DESC, b.name',
    parent: { table: 'programs', id: 'program_id', label: 'Program' },
    dependencies: [['students', 'SELECT COUNT(*) AS count FROM students WHERE batch_id = ?']]
  },
  semesters: {
    table: 'semesters',
    id: 'semester_id',
    label: 'Semester',
    fields: [
      { name: 'program_id', type: 'id' },
      { name: 'name', type: 'text', max: 50 },
      { name: 'start_date', type: 'date' },
      { name: 'end_date', type: 'date' }
    ],
    select: `SELECT s.semester_id, s.program_id, s.name, s.start_date, s.end_date,
        p.name AS program_name, p.name AS program, p.dept_id, d.name AS department_name,
        d.code AS department_code, f.faculty_id, f.name AS faculty_name,
        c.campus_id, c.name AS campus_name
      FROM semesters s
      LEFT JOIN programs p ON p.program_id = s.program_id
      LEFT JOIN departments d ON d.dept_id = p.dept_id
      LEFT JOIN faculties f ON f.faculty_id = d.faculty_id
      LEFT JOIN campuses c ON c.campus_id = f.campus_id`,
    orderBy: 's.start_date DESC, s.name',
    parent: { table: 'programs', id: 'program_id', label: 'Program' },
    dependencies: [
      ['curricula', 'SELECT COUNT(*) AS count FROM curricula WHERE semester_id = ?'],
      ['sections (including schedules, attendance, and exams)', 'SELECT COUNT(*) AS count FROM sections WHERE semester_id = ?'],
      ['course registrations', 'SELECT COUNT(*) AS count FROM course_registration WHERE semester_id = ?'],
      ['grades', 'SELECT COUNT(*) AS count FROM grades WHERE semester_id = ?'],
      ['transcripts', 'SELECT COUNT(*) AS count FROM transcripts WHERE semester_id = ?'],
      ['fees', 'SELECT COUNT(*) AS count FROM fees WHERE semester_id = ?']
    ]
  }
};

function academicError(status, message, code = 'INVALID_INPUT') {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  return error;
}

function parseAcademicId(value, label) {
  if (!/^[1-9]\d*$/.test(String(value)) || !Number.isSafeInteger(Number(value))) {
    throw academicError(400, `${label} ID must be a positive integer`);
  }
  return Number(value);
}

function normalizeAcademicBody(config, body, partial) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw academicError(400, 'A JSON object is required');
  }
  const allowedFields = config.fields.map((field) => field.name);
  const unknownFields = Object.keys(body).filter((field) => !allowedFields.includes(field));
  if (unknownFields.length) {
    throw academicError(400, `Fields are not accepted: ${unknownFields.join(', ')}`);
  }
  const supplied = config.fields.filter((field) => Object.prototype.hasOwnProperty.call(body, field.name));
  if (partial && !supplied.length) throw academicError(400, 'At least one permitted field is required');
  const missing = config.fields.filter((field) => !partial && !Object.prototype.hasOwnProperty.call(body, field.name));
  if (missing.length) {
    throw academicError(400, `Missing required fields: ${missing.map((field) => field.name).join(', ')}`);
  }

  const normalized = {};
  for (const field of supplied) {
    const value = body[field.name];
    if (field.type === 'text') {
      if (typeof value !== 'string' || !value.trim() || value.trim().length > field.max) {
        throw academicError(400, `${field.name} is required and must be at most ${field.max} characters`);
      }
      normalized[field.name] = value.trim();
    } else if (field.type === 'id') {
      normalized[field.name] = parseAcademicId(value, field.name);
    } else if (field.type === 'positiveInteger') {
      const parsed = Number(value);
      if (!Number.isSafeInteger(parsed) || parsed <= 0 || parsed > 4294967295) {
        throw academicError(400, `${field.name} must be a positive whole number`);
      }
      normalized[field.name] = parsed;
    } else if (field.type === 'year') {
      const parsed = Number(value);
      if (!Number.isInteger(parsed) || parsed < 1901 || parsed > 2155) {
        throw academicError(400, 'year must be between 1901 and 2155');
      }
      normalized[field.name] = parsed;
    } else if (field.type === 'date') {
      if (!validDate(value)) throw academicError(400, `${field.name} must be a valid YYYY-MM-DD date`);
      normalized[field.name] = value;
    }
  }
  if (normalized.start_date && normalized.end_date && normalized.end_date < normalized.start_date) {
    throw academicError(400, 'end_date must not be earlier than start_date', 'INVALID_DATE_RANGE');
  }
  return normalized;
}

async function validateAcademicParent(connection, config, values) {
  if (!config.parent || values[config.parent.id] === undefined) return;
  const [rows] = await connection.execute(
    `SELECT ${config.parent.id} FROM ${config.parent.table} WHERE ${config.parent.id} = ? LIMIT 1`,
    [values[config.parent.id]]
  );
  if (!rows.length) {
    throw academicError(400, `Selected ${config.parent.label.toLowerCase()} does not exist`, 'INVALID_REFERENCE');
  }
}

function handleAcademicError(res, error, operation, label) {
  if (error.status) return res.status(error.status).json({ message: error.message, code: error.code });
  if (error.code === 'ER_DUP_ENTRY') {
    const constraintHint = {
      Department: 'The department code is already used by another department in this faculty.',
      Batch: 'A batch with this program, year, and name already exists.'
    }[label];
    return res.status(409).json({
      message: constraintHint || `A ${label.toLowerCase()} with these values already exists.`,
      code: 'DUPLICATE_RECORD'
    });
  }
  if (error.code === 'ER_NO_REFERENCED_ROW_2') {
    return res.status(400).json({ message: 'A selected parent record does not exist', code: 'INVALID_REFERENCE' });
  }
  if (error.code === 'ER_ROW_IS_REFERENCED_2' || error.code === 'ER_ROW_IS_REFERENCED') {
    return res.status(409).json({
      message: `${label} has dependent records; deletion is unsafe. Remove dependencies through their authorized module first.`,
      code: 'DEPENDENT_RECORDS'
    });
  }
  if (error.code === 'ER_CHECK_CONSTRAINT_VIOLATED' || error.code === 'ER_DATA_OUT_OF_RANGE' || error.code === 'ER_TRUNCATED_WRONG_VALUE') {
    return res.status(400).json({ message: 'The supplied values violate the academic record constraints', code: 'INVALID_INPUT' });
  }
  console.error(`${operation} ${label.toLowerCase()} error:`, error);
  return res.status(500).json({ message: `Unable to complete ${label.toLowerCase()} request` });
}

for (const [path, config] of Object.entries(academicModules)) {
  router.get(`/${path}`, async (_req, res) => {
    try {
      const [rows] = await pool.query(`${config.select} ORDER BY ${config.orderBy}`);
      res.json(rows);
    } catch (error) {
      handleAcademicError(res, error, 'Get', config.label);
    }
  });

  router.get(`/${path}/:id`, async (req, res) => {
    try {
      const id = parseAcademicId(req.params.id, config.label);
      const [rows] = await pool.execute(`${config.select} WHERE ${config.id} = ?`, [id]);
      if (!rows.length) return res.status(404).json({ message: `${config.label} not found` });
      res.json(rows[0]);
    } catch (error) {
      handleAcademicError(res, error, 'Get', config.label);
    }
  });

  router.post(`/${path}`, async (req, res) => {
    try {
      const values = normalizeAcademicBody(config, req.body, false);
      await validateAcademicParent(pool, config, values);
      const fields = config.fields.map((field) => field.name);
      const placeholders = fields.map(() => '?').join(', ');
      const [result] = await pool.execute(
        `INSERT INTO ${config.table} (${fields.join(', ')}) VALUES (${placeholders})`,
        fields.map((field) => values[field])
      );
      const [rows] = await pool.execute(`${config.select} WHERE ${config.id} = ?`, [result.insertId]);
      res.status(201).json({ message: `${config.label} created`, record: rows[0] });
    } catch (error) {
      handleAcademicError(res, error, 'Create', config.label);
    }
  });

  router.put(`/${path}/:id`, async (req, res) => {
    try {
      const id = parseAcademicId(req.params.id, config.label);
      const values = normalizeAcademicBody(config, req.body, true);
      const selectedFields = config.fields.map((field) => field.type === 'date'
        ? `DATE_FORMAT(${field.name}, '%Y-%m-%d') AS ${field.name}`
        : field.name);
      const [existing] = await pool.execute(
        `SELECT ${config.id}, ${selectedFields.join(', ')} FROM ${config.table} WHERE ${config.id} = ?`,
        [id]
      );
      if (!existing.length) return res.status(404).json({ message: `${config.label} not found` });
      if (config.fields.some((field) => field.name === 'start_date' || field.name === 'end_date')) {
        const effectiveDates = { ...existing[0], ...values };
        if (effectiveDates.end_date < effectiveDates.start_date) {
          throw academicError(400, 'end_date must not be earlier than start_date', 'INVALID_DATE_RANGE');
        }
      }
      await validateAcademicParent(pool, config, values);
      const fields = config.fields.map((field) => field.name).filter((field) => values[field] !== undefined);
      const assignments = fields.map((field) => `${field} = ?`).join(', ');
      await pool.execute(
        `UPDATE ${config.table} SET ${assignments} WHERE ${config.id} = ?`,
        [...fields.map((field) => values[field]), id]
      );
      const [rows] = await pool.execute(`${config.select} WHERE ${config.id} = ?`, [id]);
      res.json({ message: `${config.label} updated`, record: rows[0] });
    } catch (error) {
      handleAcademicError(res, error, 'Update', config.label);
    }
  });

  router.delete(`/${path}/:id`, async (req, res) => {
    try {
      const id = parseAcademicId(req.params.id, config.label);
      const dependencies = await withTransaction(async (connection) => {
        const [rows] = await connection.execute(
          `SELECT ${config.id} FROM ${config.table} WHERE ${config.id} = ? FOR UPDATE`,
          [id]
        );
        if (!rows.length) throw academicError(404, `${config.label} not found`, 'NOT_FOUND');
        const found = [];
        for (const [dependencyLabel, sql] of config.dependencies) {
          const [countRows] = await connection.execute(sql, [id]);
          if (Number(countRows[0].count) > 0) found.push(dependencyLabel);
        }
        if (found.length) return found;
        await connection.execute(`DELETE FROM ${config.table} WHERE ${config.id} = ?`, [id]);
        return [];
      });
      if (dependencies.length) {
        return res.status(409).json({
          message: `${config.label} has dependent records (${dependencies.join(', ')}); deletion is blocked and existing data was preserved.`,
          dependencies,
          code: 'DEPENDENT_RECORDS'
        });
      }
      res.json({ message: `${config.label} deleted` });
    } catch (error) {
      handleAcademicError(res, error, 'Delete', config.label);
    }
  });
}

router.get('/academic-structure/overview', async (_req, res) => {
  try {
    const modules = Object.keys(academicModules);
    const counts = await Promise.all(modules.map(async (module) => {
      const config = academicModules[module];
      const [rows] = await pool.query(`SELECT COUNT(*) AS count FROM ${config.table}`);
      return [module, Number(rows[0].count)];
    }));
    res.json(Object.fromEntries(counts));
  } catch (error) {
    console.error('Academic structure overview error:', error);
    res.status(500).json({ message: 'Unable to load academic structure overview' });
  }
});

router.use(require('./phase6.routes'));
router.use('/lab-equipment', require('./lab-equipment.routes'));

const readRoutes = [
 ['rooms','SELECT * FROM rooms ORDER BY room_no'],
 ['attendance',"SELECT s.student_id_no,u.name,c.code,c.title,DATE_FORMAT(a.date,'%Y-%m-%d') AS date,a.status FROM attendance_logs a JOIN students s ON s.student_id=a.student_id JOIN users u ON u.user_id=s.user_id JOIN courses c ON c.course_id=a.course_id ORDER BY a.date DESC,c.code"],
 ['equipment','SELECT * FROM lab_equipments ORDER BY name']
];

for (const [path, sql] of readRoutes) {
  router.get(`/${path}`, async (_req, res) => {
    try { const [rows] = await pool.query(sql); res.json(rows); }
    catch (error) { console.error(`Admin ${path} error:`, error); res.status(500).json({ message:`Unable to load ${path}` }); }
  });
}

const crudTables = {
  rooms: { table:'rooms', id:'room_id', fields:['room_no','capacity'] },
  equipment: { table:'lab_equipments', id:'lab_equipment', fields:['name','total_qty','available_qty','condition'] }
};

for (const [path, config] of Object.entries(crudTables)) {
  router.post(`/${path}`, async (req, res) => {
    const missing = config.fields.filter((field) => req.body[field] === undefined || req.body[field] === '');
    if (missing.length) return res.status(400).json({ message:`Missing required fields: ${missing.join(', ')}` });
    const values = config.fields.map((field) => req.body[field]);
    const columns = config.fields.map((field) => field === 'condition' ? '`condition`' : field).join(',');
    const placeholders = config.fields.map(() => '?').join(',');
    try {
      const [result] = await pool.query(`INSERT INTO ${config.table} (${columns}) VALUES (${placeholders})`, values);
      res.status(201).json({ id: result.insertId, message:'Record created' });
    } catch (error) {
      if (error.code === 'ER_DUP_ENTRY') return res.status(409).json({ message:'A duplicate record already exists' });
      if (error.code === 'ER_NO_REFERENCED_ROW_2') return res.status(400).json({ message:'A referenced record does not exist' });
      console.error(`Create ${path} error:`, error);
      res.status(400).json({ message:'Unable to create record; verify the values and existing relationships' });
    }
  });

  router.put(`/${path}/:id`, async (req, res) => {
    const updates = config.fields.filter((field) => req.body[field] !== undefined);
    if (!updates.length) return res.status(400).json({ message:'No valid fields supplied' });
    const setClause = updates.map((field) => `${field === 'condition' ? '`condition`' : field}=?`).join(',');
    const values = updates.map((field) => req.body[field]);
    values.push(req.params.id);
    try {
      const [result] = await pool.query(`UPDATE ${config.table} SET ${setClause} WHERE ${config.id}=?`, values);
      if (!result.affectedRows) return res.status(404).json({ message:'Record not found' });
      res.json({ message:'Record updated' });
    } catch (error) {
      if (error.code === 'ER_DUP_ENTRY') return res.status(409).json({ message:'A duplicate record already exists' });
      if (error.code === 'ER_NO_REFERENCED_ROW_2') return res.status(400).json({ message:'A referenced record does not exist' });
      console.error(`Update ${path} error:`, error);
      res.status(400).json({ message:'Unable to update record; verify the values and existing relationships' });
    }
  });

  router.delete(`/${path}/:id`, async (req, res) => {
    try {
      const [result] = await pool.query(`DELETE FROM ${config.table} WHERE ${config.id}=?`, [req.params.id]);
      if (!result.affectedRows) return res.status(404).json({ message:'Record not found' });
      res.json({ message:'Record deleted' });
    } catch (error) {
      if (error.code === 'ER_ROW_IS_REFERENCED_2' || error.code === 'ER_ROW_IS_REFERENCED') {
        return res.status(409).json({ message:'Record cannot be deleted because it is referenced by existing records' });
      }
      console.error(`Delete ${path} error:`, error);
      res.status(400).json({ message:'Unable to delete record' });
    }
  });
}

router.use(require('./academic-management.routes'));
router.use(require('./assessment.routes'));

module.exports = router;
