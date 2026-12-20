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

function requiredText(value, label, maxLength) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > maxLength) {
    throw requestError(400, `${label} is required and must be at most ${maxLength} characters`);
  }
  return value.trim();
}

function decimal(value, label, { minimum = 0, maximum = 9999.99, exclusiveMinimum = false } = {}) {
  if ((typeof value !== 'number' && typeof value !== 'string') ||
      (typeof value === 'string' && !value.trim())) {
    throw requestError(400, `${label} must be a valid number`);
  }
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed > maximum || (exclusiveMinimum ? parsed <= minimum : parsed < minimum)) {
    throw requestError(400, `${label} must be ${exclusiveMinimum ? 'greater than' : 'at least'} ${minimum} and no greater than ${maximum}`);
  }
  if (Math.abs(parsed * 100 - Math.round(parsed * 100)) > 1e-8) {
    throw requestError(400, `${label} must have at most two decimal places`);
  }
  return parsed;
}

function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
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
        console.error('Assessment transaction rollback failed:', rollbackError);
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
      error.code === 'ER_TRUNCATED_WRONG_VALUE' || error.code === 'ER_WARN_DATA_OUT_OF_RANGE') {
    return res.status(400).json({ message: 'The supplied values violate the database constraints', code: 'INVALID_INPUT' });
  }
  console.error(`${operation} ${entity.toLowerCase()} error:`, error);
  return res.status(500).json({ message: `Unable to ${operation.toLowerCase()} ${entity.toLowerCase()}` });
}

async function requireSection(connection, courseId, semesterId) {
  const [rows] = await connection.execute(
    'SELECT course_id FROM sections WHERE course_id = ? AND semester_id = ? LIMIT 1',
    [courseId, semesterId]
  );
  if (!rows.length) throw requestError(400, 'A section for the selected course and semester is required', 'INVALID_SECTION');
}

async function requireGenerationReferences(connection, semesterId, studentId) {
  const [semesters] = await connection.execute(
    'SELECT semester_id FROM semesters WHERE semester_id = ? LIMIT 1',
    [semesterId]
  );
  if (!semesters.length) throw requestError(400, 'Selected semester does not exist', 'INVALID_REFERENCE');
  if (studentId) {
    const [students] = await connection.execute(
      'SELECT student_id FROM students WHERE student_id = ? LIMIT 1',
      [studentId]
    );
    if (!students.length) throw requestError(400, 'Selected student does not exist', 'INVALID_REFERENCE');
  }
}

const examSelect = `
  SELECT e.course_id, e.semester_id, e.exam_type, e.total_marks,
         DATE_FORMAT(e.exam_date, '%Y-%m-%d') AS exam_date,
         c.code AS course_code, c.title AS course_title, s.name AS semester_name
  FROM exams e
  JOIN courses c ON c.course_id = e.course_id
  JOIN semesters s ON s.semester_id = e.semester_id`;

function normalizeExam(body, partial = false) {
  const allowed = ['course_id', 'semester_id', 'exam_type', 'total_marks', 'exam_date'];
  const required = partial ? [] : allowed;
  requireBody(body, allowed, required);
  if (partial && !allowed.some((field) => Object.prototype.hasOwnProperty.call(body, field))) {
    throw requestError(400, 'At least one permitted field is required');
  }
  const values = {};
  for (const field of ['course_id', 'semester_id']) {
    if (Object.prototype.hasOwnProperty.call(body, field)) {
      values[field] = parseId(body[field], field === 'course_id' ? 'Course ID' : 'Semester ID');
    }
  }
  if (Object.prototype.hasOwnProperty.call(body, 'exam_type')) values.exam_type = requiredText(body.exam_type, 'Exam type', 30);
  if (Object.prototype.hasOwnProperty.call(body, 'total_marks')) {
    values.total_marks = decimal(body.total_marks, 'Total marks', { minimum: 0, exclusiveMinimum: true });
  }
  if (Object.prototype.hasOwnProperty.call(body, 'exam_date')) {
    if (!validDate(body.exam_date)) throw requestError(400, 'Exam date must be a valid YYYY-MM-DD date');
    values.exam_date = body.exam_date;
  }
  return values;
}

router.get('/exams', async (req, res) => {
  try {
    const clauses = [];
    const values = [];
    for (const [field, column, label] of [
      ['course_id', 'e.course_id', 'Course ID'],
      ['semester_id', 'e.semester_id', 'Semester ID']
    ]) {
      const id = optionalQueryId(req.query[field], label);
      if (id) {
        clauses.push(`${column} = ?`);
        values.push(id);
      }
    }
    const typeSearch = req.query.search ?? req.query.exam_type;
    if (typeSearch !== undefined && String(typeSearch).trim()) {
      const term = String(typeSearch).trim();
      if (term.length > 30) throw requestError(400, 'Exam type search must be at most 30 characters');
      clauses.push('e.exam_type LIKE ?');
      values.push(`%${term}%`);
    }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const [rows] = await pool.execute(
      `${examSelect} ${where} ORDER BY s.start_date DESC, c.code, e.exam_date, e.exam_type`,
      values
    );
    res.json(rows);
  } catch (error) {
    sendError(res, error, 'Get', 'Exam');
  }
});

router.get('/exams/:course_id/:semester_id/:exam_type', async (req, res) => {
  try {
    const courseId = parseId(req.params.course_id, 'Course ID');
    const semesterId = parseId(req.params.semester_id, 'Semester ID');
    const examType = requiredText(req.params.exam_type, 'Exam type', 30);
    const [rows] = await pool.execute(
      `${examSelect} WHERE e.course_id = ? AND e.semester_id = ? AND e.exam_type = ?`,
      [courseId, semesterId, examType]
    );
    if (!rows.length) return res.status(404).json({ message: 'Exam not found' });
    res.json(rows[0]);
  } catch (error) {
    sendError(res, error, 'Get', 'Exam');
  }
});

router.post('/exams', async (req, res) => {
  try {
    const values = normalizeExam(req.body);
    await transaction(async (connection) => {
      await requireSection(connection, values.course_id, values.semester_id);
      await connection.execute(
        'INSERT INTO exams (course_id, semester_id, exam_type, total_marks, exam_date) VALUES (?, ?, ?, ?, ?)',
        [values.course_id, values.semester_id, values.exam_type, values.total_marks, values.exam_date]
      );
    });
    const [rows] = await pool.execute(
      `${examSelect} WHERE e.course_id = ? AND e.semester_id = ? AND e.exam_type = ?`,
      [values.course_id, values.semester_id, values.exam_type]
    );
    res.status(201).json({ message: 'Exam created', record: rows[0] });
  } catch (error) {
    sendError(res, error, 'Create', 'Exam');
  }
});

router.put('/exams/:course_id/:semester_id/:exam_type', async (req, res) => {
  try {
    const key = {
      course_id: parseId(req.params.course_id, 'Course ID'),
      semester_id: parseId(req.params.semester_id, 'Semester ID'),
      exam_type: requiredText(req.params.exam_type, 'Exam type', 30)
    };
    const body = requireBody(req.body, ['total_marks', 'exam_date']);
    const updates = {};
    if (Object.prototype.hasOwnProperty.call(body, 'total_marks')) {
      updates.total_marks = decimal(body.total_marks, 'Total marks', { minimum: 0, exclusiveMinimum: true });
    }
    if (Object.prototype.hasOwnProperty.call(body, 'exam_date')) {
      if (!validDate(body.exam_date)) throw requestError(400, 'Exam date must be a valid YYYY-MM-DD date');
      updates.exam_date = body.exam_date;
    }
    if (!Object.keys(updates).length) throw requestError(400, 'At least one permitted field is required');
    await transaction(async (connection) => {
      const [existing] = await connection.execute(
        'SELECT course_id FROM exams WHERE course_id = ? AND semester_id = ? AND exam_type = ? FOR UPDATE',
        [key.course_id, key.semester_id, key.exam_type]
      );
      if (!existing.length) throw requestError(404, 'Exam not found', 'NOT_FOUND');
      if (updates.total_marks !== undefined) {
        const [overmarks] = await connection.execute(
          'SELECT COUNT(*) AS count FROM marks WHERE course_id = ? AND semester_id = ? AND exam_type = ? AND obtained_marks > ?',
          [key.course_id, key.semester_id, key.exam_type, updates.total_marks]
        );
        if (Number(overmarks[0].count) > 0) {
          throw requestError(409, 'Total marks cannot be lower than marks already awarded for this exam', 'EXISTING_MARKS_EXCEED_TOTAL');
        }
      }
      const fields = Object.keys(updates);
      await connection.execute(
        `UPDATE exams SET ${fields.map((field) => `${field} = ?`).join(', ')} WHERE course_id = ? AND semester_id = ? AND exam_type = ?`,
        [...fields.map((field) => updates[field]), key.course_id, key.semester_id, key.exam_type]
      );
    });
    const [rows] = await pool.execute(
      `${examSelect} WHERE e.course_id = ? AND e.semester_id = ? AND e.exam_type = ?`,
      [key.course_id, key.semester_id, key.exam_type]
    );
    res.json({ message: 'Exam updated', record: rows[0] });
  } catch (error) {
    sendError(res, error, 'Update', 'Exam');
  }
});

router.delete('/exams/:course_id/:semester_id/:exam_type', async (req, res) => {
  try {
    const key = {
      course_id: parseId(req.params.course_id, 'Course ID'),
      semester_id: parseId(req.params.semester_id, 'Semester ID'),
      exam_type: requiredText(req.params.exam_type, 'Exam type', 30)
    };
    const dependencies = await transaction(async (connection) => {
      const [exams] = await connection.execute(
        'SELECT course_id FROM exams WHERE course_id = ? AND semester_id = ? AND exam_type = ? FOR UPDATE',
        [key.course_id, key.semester_id, key.exam_type]
      );
      if (!exams.length) throw requestError(404, 'Exam not found', 'NOT_FOUND');
      const [marks] = await connection.execute(
        'SELECT COUNT(*) AS count FROM marks WHERE course_id = ? AND semester_id = ? AND exam_type = ?',
        [key.course_id, key.semester_id, key.exam_type]
      );
      const [grades] = await connection.execute(
        'SELECT COUNT(*) AS count FROM grades WHERE course_id = ? AND semester_id = ?',
        [key.course_id, key.semester_id]
      );
      const found = [];
      if (Number(marks[0].count) > 0) found.push('marks');
      if (Number(grades[0].count) > 0) found.push('derived grades');
      if (found.length) return found;
      await connection.execute(
        'DELETE FROM exams WHERE course_id = ? AND semester_id = ? AND exam_type = ?',
        [key.course_id, key.semester_id, key.exam_type]
      );
      return [];
    });
    if (dependencies.length) {
      return res.status(409).json({
        message: `Exam deletion is blocked by dependent ${dependencies.join(' and ')}. Existing records were preserved.`,
        dependencies,
        code: 'DEPENDENT_RECORDS'
      });
    }
    res.json({ message: 'Exam deleted' });
  } catch (error) {
    sendError(res, error, 'Delete', 'Exam');
  }
});

const marksSelect = `
  SELECT m.course_id, m.semester_id, m.exam_type, m.student_id, m.obtained_marks,
         e.total_marks, e.exam_date,
         ROUND(m.obtained_marks * 100.0 / NULLIF(e.total_marks, 0), 2) AS percentage,
         c.code AS course_code, c.title AS course_title,
         s.name AS semester_name, st.student_id_no, u.name AS student_name
  FROM marks m
  JOIN exams e ON e.course_id = m.course_id AND e.semester_id = m.semester_id AND e.exam_type = m.exam_type
  JOIN courses c ON c.course_id = m.course_id
  JOIN semesters s ON s.semester_id = m.semester_id
  JOIN students st ON st.student_id = m.student_id
  JOIN users u ON u.user_id = st.user_id`;

function markValue(value) {
  return decimal(value, 'Obtained marks', { minimum: 0 });
}

router.get('/marks', async (req, res) => {
  try {
    const clauses = [];
    const values = [];
    for (const [field, column, label] of [
      ['course_id', 'm.course_id', 'Course ID'],
      ['semester_id', 'm.semester_id', 'Semester ID'],
      ['student_id', 'm.student_id', 'Student ID']
    ]) {
      const id = optionalQueryId(req.query[field], label);
      if (id) {
        clauses.push(`${column} = ?`);
        values.push(id);
      }
    }
    if (req.query.exam_type !== undefined && String(req.query.exam_type).trim()) {
      const examType = String(req.query.exam_type).trim();
      if (examType.length > 30) throw requestError(400, 'Exam type filter must be at most 30 characters');
      clauses.push('m.exam_type = ?');
      values.push(examType);
    }
    for (const [field, column, label] of [
      ['student_id_no', 'st.student_id_no', 'Student ID number'],
      ['student_name', 'u.name', 'Student name']
    ]) {
      if (req.query[field] !== undefined && String(req.query[field]).trim()) {
        const search = String(req.query[field]).trim();
        const maxLength = field === 'student_id_no' ? 30 : 100;
        if (search.length > maxLength) throw requestError(400, `${label} filter must be at most ${maxLength} characters`);
        clauses.push(`${column} LIKE ?`);
        values.push(`%${search}%`);
      }
    }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const [rows] = await pool.execute(
      `${marksSelect} ${where} ORDER BY s.start_date DESC, c.code, e.exam_date, st.student_id_no`,
      values
    );
    res.json(rows);
  } catch (error) {
    sendError(res, error, 'Get', 'Mark');
  }
});

router.get('/marks/registered-students', async (req, res) => {
  try {
    const courseId = parseId(req.query.course_id, 'Course ID');
    const semesterId = parseId(req.query.semester_id, 'Semester ID');
    const [rows] = await pool.execute(
      `SELECT st.student_id, st.student_id_no, u.name AS student_name
       FROM course_registration cr
       JOIN students st ON st.student_id = cr.student_id
       JOIN users u ON u.user_id = st.user_id
       WHERE cr.course_id = ? AND cr.semester_id = ?
       ORDER BY st.student_id_no`,
      [courseId, semesterId]
    );
    res.json(rows);
  } catch (error) {
    sendError(res, error, 'Get', 'Registered student');
  }
});

router.get('/marks/:course_id/:semester_id/:exam_type/:student_id', async (req, res) => {
  try {
    const courseId = parseId(req.params.course_id, 'Course ID');
    const semesterId = parseId(req.params.semester_id, 'Semester ID');
    const examType = requiredText(req.params.exam_type, 'Exam type', 30);
    const studentId = parseId(req.params.student_id, 'Student ID');
    const [rows] = await pool.execute(
      `${marksSelect} WHERE m.course_id = ? AND m.semester_id = ? AND m.exam_type = ? AND m.student_id = ?`,
      [courseId, semesterId, examType, studentId]
    );
    if (!rows.length) return res.status(404).json({ message: 'Mark record not found' });
    res.json(rows[0]);
  } catch (error) {
    sendError(res, error, 'Get', 'Mark');
  }
});

router.get('/marks/:course_id/:semester_id/:exam_type', async (req, res) => {
  try {
    const courseId = parseId(req.params.course_id, 'Course ID');
    const semesterId = parseId(req.params.semester_id, 'Semester ID');
    const examType = requiredText(req.params.exam_type, 'Exam type', 30);
    const [rows] = await pool.execute(
      `${marksSelect} WHERE m.course_id = ? AND m.semester_id = ? AND m.exam_type = ? ORDER BY st.student_id_no`,
      [courseId, semesterId, examType]
    );
    res.json(rows);
  } catch (error) {
    sendError(res, error, 'Get', 'Mark');
  }
});

async function getExamTotal(connection, courseId, semesterId, examType, lock = false) {
  const [rows] = await connection.execute(
    `SELECT total_marks FROM exams
     WHERE course_id = ? AND semester_id = ? AND exam_type = ?${lock ? ' FOR UPDATE' : ''}`,
    [courseId, semesterId, examType]
  );
  if (!rows.length) throw requestError(400, 'Selected exam does not exist', 'INVALID_EXAM');
  return Number(rows[0].total_marks);
}

async function requireRegistration(connection, studentId, courseId, semesterId, lock = false) {
  const [rows] = await connection.execute(
    `SELECT student_id FROM course_registration
     WHERE student_id = ? AND course_id = ? AND semester_id = ?${lock ? ' FOR UPDATE' : ''}`,
    [studentId, courseId, semesterId]
  );
  if (!rows.length) throw requestError(400, 'Student is not registered for this course and semester', 'STUDENT_NOT_REGISTERED');
}

router.post('/marks', async (req, res) => {
  try {
    const allowed = ['course_id', 'semester_id', 'exam_type', 'student_id', 'obtained_marks'];
    const body = requireBody(req.body, allowed, allowed);
    const values = {
      course_id: parseId(body.course_id, 'Course ID'),
      semester_id: parseId(body.semester_id, 'Semester ID'),
      exam_type: requiredText(body.exam_type, 'Exam type', 30),
      student_id: parseId(body.student_id, 'Student ID'),
      obtained_marks: markValue(body.obtained_marks)
    };
    await transaction(async (connection) => {
      const totalMarks = await getExamTotal(connection, values.course_id, values.semester_id, values.exam_type, true);
      if (values.obtained_marks > totalMarks) {
        throw requestError(400, 'Obtained marks cannot exceed total marks for the exam', 'MARKS_EXCEED_TOTAL');
      }
      await requireRegistration(connection, values.student_id, values.course_id, values.semester_id, true);
      await connection.execute(
        'INSERT INTO marks (course_id, semester_id, exam_type, student_id, obtained_marks) VALUES (?, ?, ?, ?, ?)',
        [values.course_id, values.semester_id, values.exam_type, values.student_id, values.obtained_marks]
      );
    });
    const [rows] = await pool.execute(
      `${marksSelect} WHERE m.course_id = ? AND m.semester_id = ? AND m.exam_type = ? AND m.student_id = ?`,
      [values.course_id, values.semester_id, values.exam_type, values.student_id]
    );
    res.status(201).json({ message: 'Mark recorded', record: rows[0] });
  } catch (error) {
    sendError(res, error, 'Create', 'Mark');
  }
});

router.put('/marks/:course_id/:semester_id/:exam_type/:student_id', async (req, res) => {
  try {
    const key = {
      course_id: parseId(req.params.course_id, 'Course ID'),
      semester_id: parseId(req.params.semester_id, 'Semester ID'),
      exam_type: requiredText(req.params.exam_type, 'Exam type', 30),
      student_id: parseId(req.params.student_id, 'Student ID')
    };
    const body = requireBody(req.body, ['obtained_marks'], ['obtained_marks']);
    const obtainedMarks = markValue(body.obtained_marks);
    await transaction(async (connection) => {
      const totalMarks = await getExamTotal(connection, key.course_id, key.semester_id, key.exam_type, true);
      if (obtainedMarks > totalMarks) {
        throw requestError(400, 'Obtained marks cannot exceed total marks for the exam', 'MARKS_EXCEED_TOTAL');
      }
      await requireRegistration(connection, key.student_id, key.course_id, key.semester_id, true);
      const [existing] = await connection.execute(
        'SELECT student_id FROM marks WHERE course_id = ? AND semester_id = ? AND exam_type = ? AND student_id = ? FOR UPDATE',
        [key.course_id, key.semester_id, key.exam_type, key.student_id]
      );
      if (!existing.length) throw requestError(404, 'Mark record not found', 'NOT_FOUND');
      await connection.execute(
        'UPDATE marks SET obtained_marks = ? WHERE course_id = ? AND semester_id = ? AND exam_type = ? AND student_id = ?',
        [obtainedMarks, key.course_id, key.semester_id, key.exam_type, key.student_id]
      );
    });
    const [rows] = await pool.execute(
      `${marksSelect} WHERE m.course_id = ? AND m.semester_id = ? AND m.exam_type = ? AND m.student_id = ?`,
      [key.course_id, key.semester_id, key.exam_type, key.student_id]
    );
    res.json({ message: 'Mark updated', record: rows[0] });
  } catch (error) {
    sendError(res, error, 'Update', 'Mark');
  }
});

router.delete('/marks/:course_id/:semester_id/:exam_type/:student_id', async (req, res) => {
  try {
    const key = {
      course_id: parseId(req.params.course_id, 'Course ID'),
      semester_id: parseId(req.params.semester_id, 'Semester ID'),
      exam_type: requiredText(req.params.exam_type, 'Exam type', 30),
      student_id: parseId(req.params.student_id, 'Student ID')
    };
    const dependencies = await transaction(async (connection) => {
      const [marks] = await connection.execute(
        'SELECT student_id FROM marks WHERE course_id = ? AND semester_id = ? AND exam_type = ? AND student_id = ? FOR UPDATE',
        [key.course_id, key.semester_id, key.exam_type, key.student_id]
      );
      if (!marks.length) throw requestError(404, 'Mark record not found', 'NOT_FOUND');
      const [grades] = await connection.execute(
        'SELECT student_id FROM grades WHERE student_id = ? AND course_id = ? AND semester_id = ?',
        [key.student_id, key.course_id, key.semester_id]
      );
      const [transcripts] = await connection.execute(
        'SELECT student_id FROM transcripts WHERE student_id = ? AND semester_id = ?',
        [key.student_id, key.semester_id]
      );
      const found = [];
      if (grades.length) found.push('derived grade');
      if (transcripts.length) found.push('transcript');
      if (found.length) return found;
      await connection.execute(
        'DELETE FROM marks WHERE course_id = ? AND semester_id = ? AND exam_type = ? AND student_id = ?',
        [key.course_id, key.semester_id, key.exam_type, key.student_id]
      );
      return [];
    });
    if (dependencies.length) {
      return res.status(409).json({
        message: `Mark deletion is blocked while a ${dependencies.join(' and ')} exists. Recalculate derived results first.`,
        dependencies,
        code: 'DERIVED_RESULTS_EXIST'
      });
    }
    res.json({ message: 'Mark deleted' });
  } catch (error) {
    sendError(res, error, 'Delete', 'Mark');
  }
});

const gradeScale = [
  { minimum: 80, grade_letter: 'A+', grade_point: 4.00 },
  { minimum: 75, grade_letter: 'A', grade_point: 3.75 },
  { minimum: 70, grade_letter: 'A-', grade_point: 3.50 },
  { minimum: 65, grade_letter: 'B+', grade_point: 3.25 },
  { minimum: 60, grade_letter: 'B', grade_point: 3.00 },
  { minimum: 55, grade_letter: 'B-', grade_point: 2.75 },
  { minimum: 50, grade_letter: 'C+', grade_point: 2.50 },
  { minimum: 45, grade_letter: 'C', grade_point: 2.25 },
  { minimum: 40, grade_letter: 'D', grade_point: 2.00 },
  { minimum: 0, grade_letter: 'F', grade_point: 0.00 }
];

function gradeForPercentage(percentage) {
  return gradeScale.find((grade) => percentage >= grade.minimum);
}

const gradeSelect = `
  SELECT g.student_id, g.course_id, g.semester_id, g.grade_letter, g.grade_point,
         st.student_id_no, u.name AS student_name, c.code AS course_code, c.title AS course_title,
         s.name AS semester_name, totals.obtained_marks, totals.total_marks,
         ROUND(totals.obtained_marks * 100.0 / NULLIF(totals.total_marks, 0), 2) AS percentage
  FROM grades g
  JOIN course_registration cr
    ON cr.student_id = g.student_id AND cr.course_id = g.course_id AND cr.semester_id = g.semester_id
  JOIN students st ON st.student_id = g.student_id
  JOIN users u ON u.user_id = st.user_id
  JOIN courses c ON c.course_id = g.course_id
  JOIN semesters s ON s.semester_id = g.semester_id
  LEFT JOIN (
    SELECT m.student_id, m.course_id, m.semester_id,
           SUM(m.obtained_marks) AS obtained_marks, SUM(e.total_marks) AS total_marks
    FROM marks m
    JOIN exams e ON e.course_id = m.course_id AND e.semester_id = m.semester_id AND e.exam_type = m.exam_type
    GROUP BY m.student_id, m.course_id, m.semester_id
  ) totals ON totals.student_id = g.student_id AND totals.course_id = g.course_id AND totals.semester_id = g.semester_id`;

router.get('/grades', async (req, res) => {
  try {
    const clauses = [];
    const values = [];
    for (const [field, column, label] of [
      ['student_id', 'g.student_id', 'Student ID'],
      ['course_id', 'g.course_id', 'Course ID'],
      ['semester_id', 'g.semester_id', 'Semester ID']
    ]) {
      const id = optionalQueryId(req.query[field], label);
      if (id) {
        clauses.push(`${column} = ?`);
        values.push(id);
      }
    }
    if (req.query.student_id_no !== undefined && String(req.query.student_id_no).trim()) {
      const studentNumber = String(req.query.student_id_no).trim();
      if (studentNumber.length > 30) throw requestError(400, 'Student ID number filter must be at most 30 characters');
      clauses.push('st.student_id_no LIKE ?');
      values.push(`%${studentNumber}%`);
    }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const [rows] = await pool.execute(
      `${gradeSelect} ${where} ORDER BY s.start_date DESC, st.student_id_no, c.code`,
      values
    );
    res.json(rows);
  } catch (error) {
    sendError(res, error, 'Get', 'Grade');
  }
});

router.get('/grades/:student_id/:course_id/:semester_id', async (req, res) => {
  try {
    const studentId = parseId(req.params.student_id, 'Student ID');
    const courseId = parseId(req.params.course_id, 'Course ID');
    const semesterId = parseId(req.params.semester_id, 'Semester ID');
    const [rows] = await pool.execute(
      `${gradeSelect} WHERE g.student_id = ? AND g.course_id = ? AND g.semester_id = ?`,
      [studentId, courseId, semesterId]
    );
    if (!rows.length) return res.status(404).json({ message: 'Grade not found' });
    res.json(rows[0]);
  } catch (error) {
    sendError(res, error, 'Get', 'Grade');
  }
});

router.post('/grades/recalculate', async (req, res) => {
  try {
    const body = requireBody(req.body, ['semester_id', 'student_id'], ['semester_id']);
    const semesterId = parseId(body.semester_id, 'Semester ID');
    const studentId = body.student_id === undefined ? null : parseId(body.student_id, 'Student ID');
    const result = await transaction(async (connection) => {
      await requireGenerationReferences(connection, semesterId, studentId);
      const params = [semesterId];
      const studentClause = studentId ? ' AND cr.student_id = ?' : '';
      if (studentId) params.push(studentId);
      const [rows] = await connection.execute(
        `SELECT cr.student_id, cr.course_id, cr.semester_id,
                COUNT(e.exam_type) AS expected_exams,
                COUNT(m.exam_type) AS recorded_marks,
                COALESCE(SUM(e.total_marks), 0) AS total_marks,
                COALESCE(SUM(m.obtained_marks), 0) AS obtained_marks
         FROM course_registration cr
         LEFT JOIN exams e ON e.course_id = cr.course_id AND e.semester_id = cr.semester_id
         LEFT JOIN marks m
           ON m.course_id = e.course_id AND m.semester_id = e.semester_id
          AND m.exam_type = e.exam_type AND m.student_id = cr.student_id
         WHERE cr.semester_id = ?${studentClause}
         GROUP BY cr.student_id, cr.course_id, cr.semester_id
         ORDER BY cr.student_id, cr.course_id`,
        params
      );
      let updated = 0;
      const incomplete = [];
      for (const row of rows) {
        const expected = Number(row.expected_exams);
        const recorded = Number(row.recorded_marks);
        const totalMarks = Number(row.total_marks);
        if (expected === 0 || recorded !== expected || totalMarks <= 0) {
          incomplete.push({
            student_id: row.student_id,
            course_id: row.course_id,
            expected_exams: expected,
            recorded_marks: recorded,
            reason: expected === 0 ? 'no_exams_defined' : 'exam_marks_incomplete'
          });
          continue;
        }
        const percentage = (Number(row.obtained_marks) / totalMarks) * 100;
        const grade = gradeForPercentage(percentage);
        await connection.execute(
          `INSERT INTO grades (student_id, course_id, semester_id, grade_letter, grade_point)
           VALUES (?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE grade_letter = VALUES(grade_letter), grade_point = VALUES(grade_point)`,
          [row.student_id, row.course_id, row.semester_id, grade.grade_letter, grade.grade_point]
        );
        updated += 1;
      }
      return { processed: rows.length, updated, incomplete };
    });
    res.json({ message: 'Grade recalculation completed', ...result });
  } catch (error) {
    sendError(res, error, 'Recalculate', 'Grade');
  }
});

const transcriptSelect = `
  SELECT t.student_id, t.semester_id, t.gpa, t.cgpa,
         DATE_FORMAT(t.generated_at, '%Y-%m-%d %H:%i:%s') AS generated_at,
         st.student_id_no, u.name AS student_name, s.name AS semester_name
  FROM transcripts t
  JOIN students st ON st.student_id = t.student_id
  JOIN users u ON u.user_id = st.user_id
  JOIN semesters s ON s.semester_id = t.semester_id`;

router.get('/transcripts', async (req, res) => {
  try {
    const clauses = [];
    const values = [];
    for (const [field, column, label] of [
      ['student_id', 't.student_id', 'Student ID'],
      ['semester_id', 't.semester_id', 'Semester ID']
    ]) {
      const id = optionalQueryId(req.query[field], label);
      if (id) {
        clauses.push(`${column} = ?`);
        values.push(id);
      }
    }
    if (req.query.student_id_no !== undefined && String(req.query.student_id_no).trim()) {
      const studentNumber = String(req.query.student_id_no).trim();
      if (studentNumber.length > 30) throw requestError(400, 'Student ID number filter must be at most 30 characters');
      clauses.push('st.student_id_no LIKE ?');
      values.push(`%${studentNumber}%`);
    }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const [rows] = await pool.execute(
      `${transcriptSelect} ${where} ORDER BY s.start_date DESC, st.student_id_no`,
      values
    );
    res.json(rows);
  } catch (error) {
    sendError(res, error, 'Get', 'Transcript');
  }
});

router.get('/transcripts/:student_id/:semester_id', async (req, res) => {
  try {
    const studentId = parseId(req.params.student_id, 'Student ID');
    const semesterId = parseId(req.params.semester_id, 'Semester ID');
    const [rows] = await pool.execute(
      `${transcriptSelect} WHERE t.student_id = ? AND t.semester_id = ?`,
      [studentId, semesterId]
    );
    if (!rows.length) return res.status(404).json({ message: 'Transcript not found' });
    res.json(rows[0]);
  } catch (error) {
    sendError(res, error, 'Get', 'Transcript');
  }
});

router.post('/transcripts/generate', async (req, res) => {
  try {
    const body = requireBody(req.body, ['semester_id', 'student_id'], ['semester_id']);
    const semesterId = parseId(body.semester_id, 'Semester ID');
    const studentId = body.student_id === undefined ? null : parseId(body.student_id, 'Student ID');
    const result = await transaction(async (connection) => {
      await requireGenerationReferences(connection, semesterId, studentId);
      const params = [semesterId];
      const studentClause = studentId ? ' AND cr.student_id = ?' : '';
      if (studentId) params.push(studentId);
      const [rows] = await connection.execute(
        `SELECT cr.student_id, cr.semester_id,
                COUNT(DISTINCT cr.course_id) AS registered_courses,
                COUNT(DISTINCT g.course_id) AS graded_courses,
                ROUND(AVG(g.grade_point), 2) AS semester_gpa
         FROM course_registration cr
         LEFT JOIN grades g
           ON g.student_id = cr.student_id AND g.course_id = cr.course_id AND g.semester_id = cr.semester_id
         WHERE cr.semester_id = ?${studentClause}
         GROUP BY cr.student_id, cr.semester_id
         ORDER BY cr.student_id`,
        params
      );
      let refreshed = 0;
      const incomplete = [];
      for (const row of rows) {
        const registered = Number(row.registered_courses);
        const graded = Number(row.graded_courses);
        if (registered === 0 || graded !== registered || row.semester_gpa === null) {
          incomplete.push({
            student_id: row.student_id,
            registered_courses: registered,
            graded_courses: graded,
            reason: 'grade_data_incomplete'
          });
          continue;
        }
        const gpa = Number(row.semester_gpa);
        await connection.execute(
          `INSERT INTO transcripts (student_id, semester_id, gpa, cgpa, generated_at)
           VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
           ON DUPLICATE KEY UPDATE
             gpa = VALUES(gpa), cgpa = VALUES(cgpa), generated_at = CURRENT_TIMESTAMP`,
          [row.student_id, row.semester_id, gpa, gpa]
        );
        refreshed += 1;
      }
      return { eligible_students: rows.length, refreshed, incomplete };
    });
    res.json({
      message: 'Transcript generation completed',
      formula: 'Both GPA and CGPA match the existing seed.sql formula: semester AVG(grade_point), rounded to two decimals.',
      ...result
    });
  } catch (error) {
    sendError(res, error, 'Generate', 'Transcript');
  }
});

module.exports = router;
module.exports.gradeForPercentage = gradeForPercentage;
