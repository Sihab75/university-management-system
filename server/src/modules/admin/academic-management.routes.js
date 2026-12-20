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
  if (!/^[1-9]\d*$/.test(String(value)) || !Number.isSafeInteger(Number(value))) {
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

function positiveNumber(value, label, maxValue = Number.MAX_SAFE_INTEGER) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0 || parsed > maxValue) {
    throw requestError(400, `${label} must be a positive number`);
  }
  return parsed;
}

function positiveInteger(value, label) {
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed <= 0 || parsed > 4294967295) {
    throw requestError(400, `${label} must be a positive whole number`);
  }
  return parsed;
}

function normalizedTime(value, label) {
  if (typeof value !== 'string' || !/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(value)) {
    throw requestError(400, `${label} must be a valid time in HH:MM or HH:MM:SS format`);
  }
  return value.length === 5 ? `${value}:00` : value;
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
        console.error('Academic management transaction rollback failed:', rollbackError);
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
    return res.status(409).json({ message: `${entity} already exists with these values`, code: 'DUPLICATE_RECORD' });
  }
  if (error.code === 'ER_NO_REFERENCED_ROW_2') {
    return res.status(400).json({ message: 'A selected related record does not exist', code: 'INVALID_REFERENCE' });
  }
  if (error.code === 'ER_ROW_IS_REFERENCED_2' || error.code === 'ER_ROW_IS_REFERENCED') {
    return res.status(409).json({
      message: `${entity} has dependent records; deletion is blocked and existing data was preserved.`,
      code: 'DEPENDENT_RECORDS'
    });
  }
  if (error.code === 'ER_CHECK_CONSTRAINT_VIOLATED' || error.code === 'ER_DATA_OUT_OF_RANGE' ||
      error.code === 'ER_TRUNCATED_WRONG_VALUE' || error.code === 'ER_WARN_DATA_OUT_OF_RANGE') {
    return res.status(400).json({ message: 'The supplied values violate the database constraints', code: 'INVALID_INPUT' });
  }
  console.error(`${operation} ${entity.toLowerCase()} error:`, error);
  return res.status(500).json({ message: `Unable to ${operation.toLowerCase()} ${entity.toLowerCase()}` });
}

async function requireRecord(connection, table, column, id, label) {
  const [rows] = await connection.execute(`SELECT ${column} FROM ${table} WHERE ${column} = ? LIMIT 1`, [id]);
  if (!rows.length) throw requestError(400, `Selected ${label.toLowerCase()} does not exist`, 'INVALID_REFERENCE');
}

async function requireSection(connection, courseId, semesterId) {
  const [rows] = await connection.execute(
    'SELECT course_id FROM sections WHERE course_id = ? AND semester_id = ? LIMIT 1',
    [courseId, semesterId]
  );
  if (!rows.length) throw requestError(400, 'A section for the selected course and semester is required', 'INVALID_SECTION');
}

const courseSelect = `
  SELECT c.course_id, c.dept_id, c.code, c.title, c.credit,
         d.name AS department_name, d.name AS department, d.code AS department_code,
         f.faculty_id, f.name AS faculty_name, ca.campus_id, ca.name AS campus_name
  FROM courses c
  LEFT JOIN departments d ON d.dept_id = c.dept_id
  LEFT JOIN faculties f ON f.faculty_id = d.faculty_id
  LEFT JOIN campuses ca ON ca.campus_id = f.campus_id`;

function normalizeCourse(body, partial) {
  const allowed = ['dept_id', 'code', 'title', 'credit'];
  requireBody(body, allowed, partial ? [] : allowed);
  const present = allowed.filter((field) => Object.prototype.hasOwnProperty.call(body, field));
  if (partial && !present.length) throw requestError(400, 'At least one permitted field is required');
  const values = {};
  if (Object.prototype.hasOwnProperty.call(body, 'dept_id')) values.dept_id = parseId(body.dept_id, 'Department ID');
  if (Object.prototype.hasOwnProperty.call(body, 'code')) values.code = requiredText(body.code, 'Course code', 20);
  if (Object.prototype.hasOwnProperty.call(body, 'title')) values.title = requiredText(body.title, 'Title', 100);
  if (Object.prototype.hasOwnProperty.call(body, 'credit')) {
    values.credit = positiveNumber(body.credit, 'Credit', 99.9);
    if (Math.abs(values.credit * 10 - Math.round(values.credit * 10)) > 1e-8) {
      throw requestError(400, 'Credit must have at most one decimal place');
    }
  }
  return values;
}

router.get('/courses', async (req, res) => {
  try {
    const clauses = [];
    const values = [];
    if (req.query.search !== undefined && String(req.query.search).trim()) {
      const search = String(req.query.search).trim();
      if (search.length > 100) throw requestError(400, 'Search must be at most 100 characters');
      clauses.push('(c.code LIKE ? OR c.title LIKE ?)');
      values.push(`%${search}%`, `%${search}%`);
    }
    const departmentId = optionalQueryId(req.query.dept_id, 'Department ID');
    if (departmentId) {
      clauses.push('c.dept_id = ?');
      values.push(departmentId);
    }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const [rows] = await pool.execute(`${courseSelect} ${where} ORDER BY c.code`, values);
    res.json(rows);
  } catch (error) {
    sendError(res, error, 'Get', 'Course');
  }
});

router.get('/courses/:id', async (req, res) => {
  try {
    const id = parseId(req.params.id, 'Course ID');
    const [rows] = await pool.execute(`${courseSelect} WHERE c.course_id = ?`, [id]);
    if (!rows.length) return res.status(404).json({ message: 'Course not found' });
    res.json(rows[0]);
  } catch (error) {
    sendError(res, error, 'Get', 'Course');
  }
});

router.post('/courses', async (req, res) => {
  try {
    const values = normalizeCourse(req.body, false);
    await requireRecord(pool, 'departments', 'dept_id', values.dept_id, 'Department');
    const [result] = await pool.execute(
      'INSERT INTO courses (dept_id, code, title, credit) VALUES (?, ?, ?, ?)',
      [values.dept_id, values.code, values.title, values.credit]
    );
    const [rows] = await pool.execute(`${courseSelect} WHERE c.course_id = ?`, [result.insertId]);
    res.status(201).json({ message: 'Course created', record: rows[0] });
  } catch (error) {
    sendError(res, error, 'Create', 'Course');
  }
});

router.put('/courses/:id', async (req, res) => {
  try {
    const id = parseId(req.params.id, 'Course ID');
    const values = normalizeCourse(req.body, true);
    const fields = Object.keys(values);
    const [existing] = await pool.execute('SELECT course_id FROM courses WHERE course_id = ?', [id]);
    if (!existing.length) return res.status(404).json({ message: 'Course not found' });
    if (values.dept_id !== undefined) await requireRecord(pool, 'departments', 'dept_id', values.dept_id, 'Department');
    await pool.execute(
      `UPDATE courses SET ${fields.map((field) => `${field} = ?`).join(', ')} WHERE course_id = ?`,
      [...fields.map((field) => values[field]), id]
    );
    const [rows] = await pool.execute(`${courseSelect} WHERE c.course_id = ?`, [id]);
    res.json({ message: 'Course updated', record: rows[0] });
  } catch (error) {
    sendError(res, error, 'Update', 'Course');
  }
});

router.delete('/courses/:id', async (req, res) => {
  try {
    const id = parseId(req.params.id, 'Course ID');
    const dependencies = await transaction(async (connection) => {
      const [rows] = await connection.execute('SELECT course_id FROM courses WHERE course_id = ? FOR UPDATE', [id]);
      if (!rows.length) throw requestError(404, 'Course not found', 'NOT_FOUND');
      const checks = [
        ['curriculum mappings', 'SELECT COUNT(*) AS count FROM curricula WHERE course_id = ?'],
        ['sections and their dependent schedules', 'SELECT COUNT(*) AS count FROM sections WHERE course_id = ?'],
        ['course registrations', 'SELECT COUNT(*) AS count FROM course_registration WHERE course_id = ?'],
        ['exams', 'SELECT COUNT(*) AS count FROM exams WHERE course_id = ?'],
        ['marks', 'SELECT COUNT(*) AS count FROM marks WHERE course_id = ?'],
        ['grades', 'SELECT COUNT(*) AS count FROM grades WHERE course_id = ?']
      ];
      const found = [];
      for (const [label, sql] of checks) {
        const [counts] = await connection.execute(sql, [id]);
        if (Number(counts[0].count) > 0) found.push(label);
      }
      if (found.length) return found;
      await connection.execute('DELETE FROM courses WHERE course_id = ?', [id]);
      return [];
    });
    if (dependencies.length) {
      return res.status(409).json({
        message: `Course deletion is blocked by existing ${dependencies.join(', ')}. Existing records were preserved.`,
        dependencies,
        code: 'DEPENDENT_RECORDS'
      });
    }
    res.json({ message: 'Course deleted' });
  } catch (error) {
    sendError(res, error, 'Delete', 'Course');
  }
});

const curriculumSelect = `
  SELECT cu.program_id, cu.course_id, cu.semester_id,
         p.name AS program_name, p.dept_id AS program_dept_id,
         pd.name AS program_department_name, pf.name AS program_faculty_name,
         s.name AS semester_name, s.start_date, s.end_date,
         c.code AS course_code, c.title AS course_title, c.credit,
         cd.name AS course_department_name
  FROM curricula cu
  JOIN programs p ON p.program_id = cu.program_id
  JOIN semesters s ON s.semester_id = cu.semester_id
  JOIN courses c ON c.course_id = cu.course_id
  LEFT JOIN departments pd ON pd.dept_id = p.dept_id
  LEFT JOIN faculties pf ON pf.faculty_id = pd.faculty_id
  LEFT JOIN departments cd ON cd.dept_id = c.dept_id`;

async function validateCurriculumReferences(connection, programId, courseId, semesterId) {
  await requireRecord(connection, 'programs', 'program_id', programId, 'Program');
  await requireRecord(connection, 'courses', 'course_id', courseId, 'Course');
  const [semesters] = await connection.execute(
    'SELECT program_id FROM semesters WHERE semester_id = ? LIMIT 1',
    [semesterId]
  );
  if (!semesters.length) throw requestError(400, 'Selected semester does not exist', 'INVALID_REFERENCE');
  if (Number(semesters[0].program_id) !== programId) {
    throw requestError(400, 'The selected semester does not belong to the selected program', 'INVALID_PROGRAM_SEMESTER');
  }
}

router.get('/curricula', async (req, res) => {
  try {
    const clauses = [];
    const values = [];
    for (const [queryKey, column, label] of [
      ['program_id', 'cu.program_id', 'Program ID'],
      ['semester_id', 'cu.semester_id', 'Semester ID'],
      ['course_id', 'cu.course_id', 'Course ID']
    ]) {
      const id = optionalQueryId(req.query[queryKey], label);
      if (id) {
        clauses.push(`${column} = ?`);
        values.push(id);
      }
    }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const [rows] = await pool.execute(
      `${curriculumSelect} ${where} ORDER BY p.name, s.start_date, s.name, c.code`,
      values
    );
    res.json(rows);
  } catch (error) {
    sendError(res, error, 'Get', 'Curriculum');
  }
});

router.get('/curricula/:program_id/:course_id/:semester_id', async (req, res) => {
  try {
    const programId = parseId(req.params.program_id, 'Program ID');
    const courseId = parseId(req.params.course_id, 'Course ID');
    const semesterId = parseId(req.params.semester_id, 'Semester ID');
    const [rows] = await pool.execute(
      `${curriculumSelect} WHERE cu.program_id = ? AND cu.course_id = ? AND cu.semester_id = ?`,
      [programId, courseId, semesterId]
    );
    if (!rows.length) return res.status(404).json({ message: 'Curriculum mapping not found' });
    res.json(rows[0]);
  } catch (error) {
    sendError(res, error, 'Get', 'Curriculum mapping');
  }
});

router.post('/curricula', async (req, res) => {
  try {
    const body = requireBody(req.body, ['program_id', 'course_id', 'semester_id'], ['program_id', 'course_id', 'semester_id']);
    const ids = {
      programId: parseId(body.program_id, 'Program ID'),
      courseId: parseId(body.course_id, 'Course ID'),
      semesterId: parseId(body.semester_id, 'Semester ID')
    };
    await transaction(async (connection) => {
      await validateCurriculumReferences(connection, ids.programId, ids.courseId, ids.semesterId);
      await connection.execute(
        'INSERT INTO curricula (program_id, course_id, semester_id) VALUES (?, ?, ?)',
        [ids.programId, ids.courseId, ids.semesterId]
      );
    });
    const [rows] = await pool.execute(
      `${curriculumSelect} WHERE cu.program_id = ? AND cu.course_id = ? AND cu.semester_id = ?`,
      [ids.programId, ids.courseId, ids.semesterId]
    );
    res.status(201).json({ message: 'Course added to curriculum', record: rows[0] });
  } catch (error) {
    sendError(res, error, 'Create', 'Curriculum mapping');
  }
});

router.delete('/curricula/:program_id/:course_id/:semester_id', async (req, res) => {
  try {
    const programId = parseId(req.params.program_id, 'Program ID');
    const courseId = parseId(req.params.course_id, 'Course ID');
    const semesterId = parseId(req.params.semester_id, 'Semester ID');
    const dependencies = await transaction(async (connection) => {
      const [rows] = await connection.execute(
        'SELECT program_id FROM curricula WHERE program_id = ? AND course_id = ? AND semester_id = ? FOR UPDATE',
        [programId, courseId, semesterId]
      );
      if (!rows.length) throw requestError(404, 'Curriculum mapping not found', 'NOT_FOUND');
      const checks = [
        ['sections', 'SELECT COUNT(*) AS count FROM sections WHERE course_id = ? AND semester_id = ?'],
        ['course registrations', 'SELECT COUNT(*) AS count FROM course_registration WHERE course_id = ? AND semester_id = ?'],
        ['grades', 'SELECT COUNT(*) AS count FROM grades WHERE course_id = ? AND semester_id = ?']
      ];
      const found = [];
      for (const [label, sql] of checks) {
        const [counts] = await connection.execute(sql, [courseId, semesterId]);
        if (Number(counts[0].count) > 0) found.push(label);
      }
      if (found.length) return found;
      await connection.execute(
        'DELETE FROM curricula WHERE program_id = ? AND course_id = ? AND semester_id = ?',
        [programId, courseId, semesterId]
      );
      return [];
    });
    if (dependencies.length) {
      return res.status(409).json({
        message: `Curriculum mapping cannot be removed while it has associated ${dependencies.join(', ')}.`,
        dependencies,
        code: 'DEPENDENT_RECORDS'
      });
    }
    res.json({ message: 'Curriculum mapping removed' });
  } catch (error) {
    sendError(res, error, 'Delete', 'Curriculum mapping');
  }
});

const sectionSelect = `
  SELECT sec.course_id, sec.semester_id, sec.capacity,
         c.code AS course_code, c.title AS course_title, c.credit,
         s.name AS semester_name, s.program_id, p.name AS program_name,
         d.name AS department_name
  FROM sections sec
  JOIN courses c ON c.course_id = sec.course_id
  JOIN semesters s ON s.semester_id = sec.semester_id
  LEFT JOIN programs p ON p.program_id = s.program_id
  LEFT JOIN departments d ON d.dept_id = p.dept_id`;

router.get('/sections', async (req, res) => {
  try {
    const clauses = [];
    const values = [];
    for (const [queryKey, column, label] of [
      ['course_id', 'sec.course_id', 'Course ID'],
      ['semester_id', 'sec.semester_id', 'Semester ID']
    ]) {
      const id = optionalQueryId(req.query[queryKey], label);
      if (id) {
        clauses.push(`${column} = ?`);
        values.push(id);
      }
    }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const [rows] = await pool.execute(
      `${sectionSelect} ${where} ORDER BY s.start_date DESC, c.code`,
      values
    );
    res.json(rows);
  } catch (error) {
    sendError(res, error, 'Get', 'Section');
  }
});

router.get('/sections/:course_id/:semester_id', async (req, res) => {
  try {
    const courseId = parseId(req.params.course_id, 'Course ID');
    const semesterId = parseId(req.params.semester_id, 'Semester ID');
    const [rows] = await pool.execute(
      `${sectionSelect} WHERE sec.course_id = ? AND sec.semester_id = ?`,
      [courseId, semesterId]
    );
    if (!rows.length) return res.status(404).json({ message: 'Section not found' });
    res.json(rows[0]);
  } catch (error) {
    sendError(res, error, 'Get', 'Section');
  }
});

router.post('/sections', async (req, res) => {
  try {
    const body = requireBody(req.body, ['course_id', 'semester_id', 'capacity'], ['course_id', 'semester_id', 'capacity']);
    const courseId = parseId(body.course_id, 'Course ID');
    const semesterId = parseId(body.semester_id, 'Semester ID');
    const capacity = positiveInteger(body.capacity, 'Capacity');
    await requireRecord(pool, 'courses', 'course_id', courseId, 'Course');
    await requireRecord(pool, 'semesters', 'semester_id', semesterId, 'Semester');
    await pool.execute(
      'INSERT INTO sections (course_id, semester_id, capacity) VALUES (?, ?, ?)',
      [courseId, semesterId, capacity]
    );
    const [rows] = await pool.execute(`${sectionSelect} WHERE sec.course_id = ? AND sec.semester_id = ?`, [courseId, semesterId]);
    res.status(201).json({ message: 'Section created', record: rows[0] });
  } catch (error) {
    sendError(res, error, 'Create', 'Section');
  }
});

router.put('/sections/:course_id/:semester_id', async (req, res) => {
  try {
    const courseId = parseId(req.params.course_id, 'Course ID');
    const semesterId = parseId(req.params.semester_id, 'Semester ID');
    const body = requireBody(req.body, ['capacity'], ['capacity']);
    const capacity = positiveInteger(body.capacity, 'Capacity');
    const [result] = await pool.execute(
      'UPDATE sections SET capacity = ? WHERE course_id = ? AND semester_id = ?',
      [capacity, courseId, semesterId]
    );
    if (!result.affectedRows) {
      const [existing] = await pool.execute(
        'SELECT course_id FROM sections WHERE course_id = ? AND semester_id = ?',
        [courseId, semesterId]
      );
      if (!existing.length) return res.status(404).json({ message: 'Section not found' });
    }
    const [rows] = await pool.execute(`${sectionSelect} WHERE sec.course_id = ? AND sec.semester_id = ?`, [courseId, semesterId]);
    res.json({ message: 'Section capacity updated', record: rows[0] });
  } catch (error) {
    sendError(res, error, 'Update', 'Section');
  }
});

router.delete('/sections/:course_id/:semester_id', async (req, res) => {
  try {
    const courseId = parseId(req.params.course_id, 'Course ID');
    const semesterId = parseId(req.params.semester_id, 'Semester ID');
    const dependencies = await transaction(async (connection) => {
      const [rows] = await connection.execute(
        'SELECT course_id FROM sections WHERE course_id = ? AND semester_id = ? FOR UPDATE',
        [courseId, semesterId]
      );
      if (!rows.length) throw requestError(404, 'Section not found', 'NOT_FOUND');
      const checks = [
        ['class schedules', 'SELECT COUNT(*) AS count FROM class_schedules WHERE course_id = ? AND semester_id = ?'],
        ['course registrations', 'SELECT COUNT(*) AS count FROM course_registration WHERE course_id = ? AND semester_id = ?'],
        ['attendance records', 'SELECT COUNT(*) AS count FROM attendance_logs WHERE course_id = ? AND semester_id = ?'],
        ['exams', 'SELECT COUNT(*) AS count FROM exams WHERE course_id = ? AND semester_id = ?'],
        ['grades', 'SELECT COUNT(*) AS count FROM grades WHERE course_id = ? AND semester_id = ?']
      ];
      const found = [];
      for (const [label, sql] of checks) {
        const [counts] = await connection.execute(sql, [courseId, semesterId]);
        if (Number(counts[0].count) > 0) found.push(label);
      }
      if (found.length) return found;
      await connection.execute('DELETE FROM sections WHERE course_id = ? AND semester_id = ?', [courseId, semesterId]);
      return [];
    });
    if (dependencies.length) {
      return res.status(409).json({
        message: `Section deletion is blocked by existing ${dependencies.join(', ')}. Existing records were preserved.`,
        dependencies,
        code: 'DEPENDENT_RECORDS'
      });
    }
    res.json({ message: 'Section deleted' });
  } catch (error) {
    sendError(res, error, 'Delete', 'Section');
  }
});

const scheduleSelect = `
  SELECT cs.course_id, cs.semester_id, cs.start_time, cs.room_id, cs.end_time,
         c.code AS course_code, c.title AS course_title, c.credit,
         s.name AS semester_name, s.program_id, p.name AS program_name,
         r.room_no, r.capacity AS room_capacity
  FROM class_schedules cs
  JOIN courses c ON c.course_id = cs.course_id
  JOIN semesters s ON s.semester_id = cs.semester_id
  JOIN rooms r ON r.room_id = cs.room_id
  LEFT JOIN programs p ON p.program_id = s.program_id`;

function normalizeSchedule(body, partial = false) {
  const allowed = ['course_id', 'semester_id', 'room_id', 'start_time', 'end_time'];
  requireBody(body, allowed, partial ? [] : allowed);
  if (partial && !allowed.some((field) => Object.prototype.hasOwnProperty.call(body, field))) {
    throw requestError(400, 'At least one permitted field is required');
  }
  const values = {};
  for (const field of ['course_id', 'semester_id', 'room_id']) {
    if (Object.prototype.hasOwnProperty.call(body, field)) values[field] = parseId(body[field], `${field.replace('_id', '')} ID`);
  }
  for (const field of ['start_time', 'end_time']) {
    if (Object.prototype.hasOwnProperty.call(body, field)) values[field] = normalizedTime(body[field], field.replace('_', ' '));
  }
  return values;
}

function ensureTimeRange(startTime, endTime) {
  if (endTime <= startTime) throw requestError(400, 'End time must be later than start time', 'INVALID_TIME_RANGE');
}

async function validateScheduleReferences(connection, values) {
  if (values.course_id !== undefined && values.semester_id !== undefined) {
    await requireSection(connection, values.course_id, values.semester_id);
  }
  if (values.room_id !== undefined) await requireRecord(connection, 'rooms', 'room_id', values.room_id, 'Room');
}

router.get('/schedules', async (req, res) => {
  try {
    const clauses = [];
    const values = [];
    for (const [queryKey, column, label] of [
      ['semester_id', 'cs.semester_id', 'Semester ID'],
      ['course_id', 'cs.course_id', 'Course ID'],
      ['room_id', 'cs.room_id', 'Room ID']
    ]) {
      const id = optionalQueryId(req.query[queryKey], label);
      if (id) {
        clauses.push(`${column} = ?`);
        values.push(id);
      }
    }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const [rows] = await pool.execute(
      `${scheduleSelect} ${where} ORDER BY s.start_date DESC, cs.start_time, c.code`,
      values
    );
    res.json(rows);
  } catch (error) {
    sendError(res, error, 'Get', 'Class schedule');
  }
});

router.get('/schedules/:course_id/:semester_id/:start_time/:room_id', async (req, res) => {
  try {
    const courseId = parseId(req.params.course_id, 'Course ID');
    const semesterId = parseId(req.params.semester_id, 'Semester ID');
    const startTime = normalizedTime(req.params.start_time, 'start time');
    const roomId = parseId(req.params.room_id, 'Room ID');
    const [rows] = await pool.execute(
      `${scheduleSelect} WHERE cs.course_id = ? AND cs.semester_id = ? AND cs.start_time = ? AND cs.room_id = ?`,
      [courseId, semesterId, startTime, roomId]
    );
    if (!rows.length) return res.status(404).json({ message: 'Class schedule not found' });
    res.json(rows[0]);
  } catch (error) {
    sendError(res, error, 'Get', 'Class schedule');
  }
});

router.post('/schedules', async (req, res) => {
  try {
    const values = normalizeSchedule(req.body);
    ensureTimeRange(values.start_time, values.end_time);
    await transaction(async (connection) => {
      await validateScheduleReferences(connection, values);
      await connection.execute(
        'INSERT INTO class_schedules (course_id, semester_id, room_id, start_time, end_time) VALUES (?, ?, ?, ?, ?)',
        [values.course_id, values.semester_id, values.room_id, values.start_time, values.end_time]
      );
    });
    const [rows] = await pool.execute(
      `${scheduleSelect} WHERE cs.course_id = ? AND cs.semester_id = ? AND cs.start_time = ? AND cs.room_id = ?`,
      [values.course_id, values.semester_id, values.start_time, values.room_id]
    );
    res.status(201).json({ message: 'Class schedule created', record: rows[0] });
  } catch (error) {
    sendError(res, error, 'Create', 'Class schedule');
  }
});

router.put('/schedules/:course_id/:semester_id/:start_time/:room_id', async (req, res) => {
  try {
    const original = {
      course_id: parseId(req.params.course_id, 'Course ID'),
      semester_id: parseId(req.params.semester_id, 'Semester ID'),
      start_time: normalizedTime(req.params.start_time, 'start time'),
      room_id: parseId(req.params.room_id, 'Room ID')
    };
    const updates = normalizeSchedule(req.body, true);
    const next = { ...original, ...updates };
    const result = await transaction(async (connection) => {
      const [rows] = await connection.execute(
        'SELECT end_time FROM class_schedules WHERE course_id = ? AND semester_id = ? AND start_time = ? AND room_id = ? FOR UPDATE',
        [original.course_id, original.semester_id, original.start_time, original.room_id]
      );
      if (!rows.length) throw requestError(404, 'Class schedule not found', 'NOT_FOUND');
      next.end_time = updates.end_time || normalizedTime(String(rows[0].end_time), 'end time');
      ensureTimeRange(next.start_time, next.end_time);
      await validateScheduleReferences(connection, next);
      await connection.execute(
        `UPDATE class_schedules
         SET course_id = ?, semester_id = ?, start_time = ?, room_id = ?, end_time = ?
         WHERE course_id = ? AND semester_id = ? AND start_time = ? AND room_id = ?`,
        [
          next.course_id, next.semester_id, next.start_time, next.room_id, next.end_time,
          original.course_id, original.semester_id, original.start_time, original.room_id
        ]
      );
      return next;
    });
    const [rows] = await pool.execute(
      `${scheduleSelect} WHERE cs.course_id = ? AND cs.semester_id = ? AND cs.start_time = ? AND cs.room_id = ?`,
      [result.course_id, result.semester_id, result.start_time, result.room_id]
    );
    res.json({ message: 'Class schedule updated', record: rows[0] });
  } catch (error) {
    sendError(res, error, 'Update', 'Class schedule');
  }
});

router.delete('/schedules/:course_id/:semester_id/:start_time/:room_id', async (req, res) => {
  try {
    const key = [
      parseId(req.params.course_id, 'Course ID'),
      parseId(req.params.semester_id, 'Semester ID'),
      normalizedTime(req.params.start_time, 'start time'),
      parseId(req.params.room_id, 'Room ID')
    ];
    const [result] = await pool.execute(
      'DELETE FROM class_schedules WHERE course_id = ? AND semester_id = ? AND start_time = ? AND room_id = ?',
      key
    );
    if (!result.affectedRows) return res.status(404).json({ message: 'Class schedule not found' });
    res.json({ message: 'Class schedule deleted' });
  } catch (error) {
    sendError(res, error, 'Delete', 'Class schedule');
  }
});

router.get('/section-assignment-options', async (_req, res) => {
  try {
    const [[sections], [teachers]] = await Promise.all([
      pool.query(`
        SELECT sec.course_id, sec.semester_id, sec.capacity,
               c.code AS course_code, c.title AS course_title,
               c.dept_id AS course_dept_id, sem.name AS semester_name,
               d.name AS department_name
        FROM sections sec
        JOIN courses c ON c.course_id=sec.course_id
        JOIN semesters sem ON sem.semester_id=sec.semester_id
        LEFT JOIN departments d ON d.dept_id=c.dept_id
        ORDER BY sem.start_date DESC,c.code`),
      pool.query(`
        SELECT t.teacher_id,t.dept_id,t.designation,u.name,u.email,
               d.name AS department_name
        FROM teachers t
        JOIN users u ON u.user_id=t.user_id
        LEFT JOIN departments d ON d.dept_id=t.dept_id
        WHERE u.status='active'
        ORDER BY d.name,u.name`)
    ]);
    res.json({ sections, teachers });
  } catch (error) {
    sendError(res, error, 'Get', 'Section assignment options');
  }
});

router.get('/section-assignments', async (_req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT sta.course_id,sta.semester_id,sta.teacher_id,
             c.code AS course_code,c.title AS course_title,
             sem.name AS semester_name,t.dept_id,
             d.name AS department_name,u.name AS teacher_name,u.email AS teacher_email
      FROM section_teacher_assignments sta
      JOIN sections sec ON sec.course_id=sta.course_id AND sec.semester_id=sta.semester_id
      JOIN courses c ON c.course_id=sta.course_id
      JOIN semesters sem ON sem.semester_id=sta.semester_id
      JOIN teachers t ON t.teacher_id=sta.teacher_id
      JOIN users u ON u.user_id=t.user_id
      LEFT JOIN departments d ON d.dept_id=t.dept_id
      ORDER BY sem.start_date DESC,c.code`);
    res.json(rows);
  } catch (error) {
    sendError(res, error, 'Get', 'Section assignment');
  }
});

router.post('/section-assignments', async (req, res) => {
  try {
    const body = requireBody(req.body, ['course_id','semester_id','teacher_id'], ['course_id','semester_id','teacher_id']);
    const courseId = parseId(body.course_id, 'Course ID');
    const semesterId = parseId(body.semester_id, 'Semester ID');
    const teacherId = parseId(body.teacher_id, 'Teacher ID');
    await transaction(async (connection) => {
      const [sections] = await connection.execute(
        `SELECT c.dept_id AS course_dept_id FROM sections sec
         JOIN courses c ON c.course_id=sec.course_id
         WHERE sec.course_id=? AND sec.semester_id=? LIMIT 1 FOR UPDATE`,
        [courseId, semesterId]
      );
      if (!sections.length) throw requestError(404, 'Section not found', 'SECTION_NOT_FOUND');
      const [teachers] = await connection.execute(
        `SELECT t.teacher_id,t.user_id,t.dept_id,u.status
         FROM teachers t JOIN users u ON u.user_id=t.user_id
         WHERE t.teacher_id=? LIMIT 1 FOR UPDATE`,
        [teacherId]
      );
      if (!teachers.length) throw requestError(404, 'Teacher not found', 'TEACHER_NOT_FOUND');
      if (teachers[0].status !== 'active') throw requestError(409, 'Teacher account is inactive', 'INACTIVE_TEACHER');
      if (Number(teachers[0].dept_id) !== Number(sections[0].course_dept_id)) {
        throw requestError(409, 'Teacher department must match the course department', 'DEPARTMENT_MISMATCH');
      }
      const [existing] = await connection.execute(
        'SELECT teacher_id FROM section_teacher_assignments WHERE course_id=? AND semester_id=? LIMIT 1 FOR UPDATE',
        [courseId, semesterId]
      );
      if (existing.length) {
        if (Number(existing[0].teacher_id) !== teacherId) {
          throw requestError(409, 'This section is already assigned to another Teacher', 'SECTION_ALREADY_ASSIGNED');
        }
        return;
      }
      await connection.execute(
        'INSERT INTO section_teacher_assignments (course_id,semester_id,teacher_id,user_id) VALUES (?,?,?,?)',
        [courseId, semesterId, teacherId, teachers[0].user_id]
      );
    });
    res.status(201).json({ message: 'Teacher assigned successfully' });
  } catch (error) {
    sendError(res, error, 'Assign', 'Teacher');
  }
});

router.put('/section-assignments/:course_id/:semester_id', async (req, res) => {
  try {
    const courseId = parseId(req.params.course_id, 'Course ID');
    const semesterId = parseId(req.params.semester_id, 'Semester ID');
    const body = requireBody(req.body, ['teacher_id'], ['teacher_id']);
    const teacherId = parseId(body.teacher_id, 'Teacher ID');
    await transaction(async (connection) => {
      const [sections] = await connection.execute(
        `SELECT c.dept_id FROM sections sec JOIN courses c ON c.course_id=sec.course_id
         WHERE sec.course_id=? AND sec.semester_id=? LIMIT 1`,
        [courseId, semesterId]
      );
      if (!sections.length) throw requestError(404, 'Section not found', 'SECTION_NOT_FOUND');
      const [teachers] = await connection.execute(
        `SELECT t.user_id,t.dept_id,u.status FROM teachers t JOIN users u ON u.user_id=t.user_id
         WHERE t.teacher_id=? LIMIT 1 FOR UPDATE`,
        [teacherId]
      );
      if (!teachers.length) throw requestError(404, 'Teacher not found', 'TEACHER_NOT_FOUND');
      if (teachers[0].status !== 'active') throw requestError(409, 'Teacher account is inactive', 'INACTIVE_TEACHER');
      if (Number(teachers[0].dept_id) !== Number(sections[0].dept_id)) {
        throw requestError(409, 'Teacher department must match the course department', 'DEPARTMENT_MISMATCH');
      }
      const [result] = await connection.execute(
        'UPDATE section_teacher_assignments SET teacher_id=?,user_id=? WHERE course_id=? AND semester_id=?',
        [teacherId, teachers[0].user_id, courseId, semesterId]
      );
      if (!result.affectedRows) throw requestError(404, 'Section assignment not found', 'ASSIGNMENT_NOT_FOUND');
    });
    res.json({ message: 'Teacher assignment updated' });
  } catch (error) {
    sendError(res, error, 'Update', 'Teacher assignment');
  }
});

router.delete('/section-assignments/:course_id/:semester_id', async (req, res) => {
  try {
    const courseId = parseId(req.params.course_id, 'Course ID');
    const semesterId = parseId(req.params.semester_id, 'Semester ID');
    const [result] = await pool.execute(
      'DELETE FROM section_teacher_assignments WHERE course_id=? AND semester_id=?',
      [courseId, semesterId]
    );
    if (!result.affectedRows) return res.status(404).json({ message: 'Section assignment not found', code: 'ASSIGNMENT_NOT_FOUND' });
    res.json({ message: 'Teacher assignment removed' });
  } catch (error) {
    sendError(res, error, 'Remove', 'Teacher assignment');
  }
});

router.post('/offerings', async (req, res) => {
  try {
    const body = requireBody(
      req.body,
      ['program_id','semester_id','course_id','capacity','teacher_id'],
      ['program_id','semester_id','course_id','capacity','teacher_id']
    );
    const programId = parseId(body.program_id, 'Program ID');
    const semesterId = parseId(body.semester_id, 'Semester ID');
    const courseId = parseId(body.course_id, 'Course ID');
    const capacity = positiveInteger(body.capacity, 'Capacity');
    const teacherId = parseId(body.teacher_id, 'Teacher ID');

    await transaction(async (connection) => {
      await validateCurriculumReferences(connection, programId, courseId, semesterId);

      const [sections] = await connection.execute(
        `SELECT sec.capacity,c.dept_id AS course_dept_id
         FROM sections sec JOIN courses c ON c.course_id=sec.course_id
         WHERE sec.course_id=? AND sec.semester_id=? LIMIT 1 FOR UPDATE`,
        [courseId, semesterId]
      );
      if (!sections.length) {
        throw requestError(404, 'Selected Course and Semester do not identify an existing Section', 'SECTION_NOT_FOUND');
      }

      const [teachers] = await connection.execute(
        `SELECT t.teacher_id,t.user_id,t.dept_id,u.status
         FROM teachers t JOIN users u ON u.user_id=t.user_id
         WHERE t.teacher_id=? LIMIT 1 FOR UPDATE`,
        [teacherId]
      );
      if (!teachers.length) throw requestError(404, 'Teacher not found', 'TEACHER_NOT_FOUND');
      if (teachers[0].status !== 'active') throw requestError(409, 'Teacher account is inactive', 'INACTIVE_TEACHER');
      if (Number(teachers[0].dept_id) !== Number(sections[0].course_dept_id)) {
        throw requestError(409, 'Teacher department must match the course department', 'DEPARTMENT_MISMATCH');
      }

      const [registered] = await connection.execute(
        `SELECT COUNT(*) AS count FROM course_registration
         WHERE course_id=? AND semester_id=? AND LOWER(status)='registered'`,
        [courseId, semesterId]
      );
      if (capacity < Number(registered[0].count)) {
        throw requestError(409, 'Section capacity cannot be lower than the registered student count', 'CAPACITY_BELOW_REGISTRATIONS');
      }

      const [existingAssignment] = await connection.execute(
        'SELECT teacher_id FROM section_teacher_assignments WHERE course_id=? AND semester_id=? LIMIT 1 FOR UPDATE',
        [courseId, semesterId]
      );
      if (existingAssignment.length && Number(existingAssignment[0].teacher_id) !== teacherId) {
        throw requestError(409, 'This section is already assigned to another Teacher', 'SECTION_ALREADY_ASSIGNED');
      }

      const [existingCurriculum] = await connection.execute(
        'SELECT 1 FROM curricula WHERE program_id=? AND course_id=? AND semester_id=? LIMIT 1',
        [programId, courseId, semesterId]
      );
      if (!existingCurriculum.length) {
        await connection.execute(
          'INSERT INTO curricula (program_id,course_id,semester_id) VALUES (?,?,?)',
          [programId, courseId, semesterId]
        );
      }
      await connection.execute(
        'UPDATE sections SET capacity=? WHERE course_id=? AND semester_id=?',
        [capacity, courseId, semesterId]
      );
      if (!existingAssignment.length) {
        await connection.execute(
          'INSERT INTO section_teacher_assignments (course_id,semester_id,teacher_id,user_id) VALUES (?,?,?,?)',
          [courseId, semesterId, teacherId, teachers[0].user_id]
        );
      }
    });

    const [rows] = await pool.execute(
      `SELECT cu.program_id,cu.course_id,cu.semester_id,
              p.name AS program_name,c.code AS course_code,c.title AS course_title,
              c.credit,s.name AS semester_name,sec.capacity,
              sta.teacher_id,tu.name AS teacher_name,tu.email AS teacher_email,
              td.name AS teacher_department_name
       FROM curricula cu
       JOIN programs p ON p.program_id=cu.program_id
       JOIN courses c ON c.course_id=cu.course_id
       JOIN semesters s ON s.semester_id=cu.semester_id
       JOIN sections sec ON sec.course_id=cu.course_id AND sec.semester_id=cu.semester_id
       LEFT JOIN section_teacher_assignments sta ON sta.course_id=cu.course_id AND sta.semester_id=cu.semester_id
       LEFT JOIN teachers tt ON tt.teacher_id=sta.teacher_id
       LEFT JOIN users tu ON tu.user_id=tt.user_id
       LEFT JOIN departments td ON td.dept_id=tt.dept_id
       WHERE cu.program_id=? AND cu.course_id=? AND cu.semester_id=?`,
      [programId, courseId, semesterId]
    );
    res.status(201).json({ message: 'Course offering and Teacher assignment created', record: rows[0] });
  } catch (error) {
    sendError(res, error, 'Create', 'Course offering');
  }
});

router.get('/offerings', async (req, res) => {
  try {
    const programId = req.query.program_id ? parseId(req.query.program_id, 'Program ID') : null;
    const semesterId = req.query.semester_id ? parseId(req.query.semester_id, 'Semester ID') : null;
    const clauses = [];
    const values = [];
    if (programId) {
      clauses.push('cu.program_id = ?');
      values.push(programId);
    }
    if (semesterId) {
      clauses.push('cu.semester_id = ?');
      values.push(semesterId);
    }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const [rows] = await pool.execute(
      `SELECT cu.program_id, cu.course_id, cu.semester_id,
              p.name AS program_name, c.code AS course_code, c.title AS course_title,
              c.credit, s.name AS semester_name,
              sec.capacity,
              sta.teacher_id,tu.name AS teacher_name,tu.email AS teacher_email,
              td.name AS teacher_department_name,
              (SELECT COUNT(*) FROM course_registration cr
               WHERE cr.course_id=cu.course_id AND cr.semester_id=cu.semester_id
                 AND LOWER(cr.status)='registered') AS registered_count
       FROM curricula cu
       JOIN programs p ON p.program_id=cu.program_id
       JOIN courses c ON c.course_id=cu.course_id
       JOIN semesters s ON s.semester_id=cu.semester_id AND s.program_id=cu.program_id
       LEFT JOIN sections sec ON sec.course_id=cu.course_id AND sec.semester_id=cu.semester_id
       LEFT JOIN section_teacher_assignments sta ON sta.course_id=cu.course_id AND sta.semester_id=cu.semester_id
       LEFT JOIN teachers tt ON tt.teacher_id=sta.teacher_id
       LEFT JOIN users tu ON tu.user_id=tt.user_id
       LEFT JOIN departments td ON td.dept_id=tt.dept_id
       ${where}
       ORDER BY p.name, s.start_date DESC, c.code`,
      values
    );
    res.json(rows);
  } catch (error) {
    sendError(res, error, 'Get', 'Course offering');
  }
});

    router.get('/section-assignments', async (_req, res) => {
      try {
        const [rows] = await pool.query(`
          SELECT sta.course_id, sta.semester_id, sta.teacher_id,
                 c.code AS course_code, c.title AS course_title,
                 sem.name AS semester_name, t.dept_id,
                 d.name AS department_name,
                 u.user_id, u.name AS teacher_name, u.email AS teacher_email
          FROM section_teacher_assignments sta
          JOIN sections sec ON sec.course_id = sta.course_id AND sec.semester_id = sta.semester_id
          JOIN courses c ON c.course_id = sta.course_id
          JOIN semesters sem ON sem.semester_id = sta.semester_id
          JOIN teachers t ON t.teacher_id = sta.teacher_id
          JOIN users u ON u.user_id = t.user_id
          LEFT JOIN departments d ON d.dept_id = t.dept_id
          ORDER BY sem.start_date DESC, c.code`);
        res.json(rows);
      } catch (error) {
        sendError(res, error, 'Get', 'Section assignment');
      }
    });

    router.get('/section-assignment-options', async (_req, res) => {
      try {
        const [[sections], [teachers]] = await Promise.all([
          pool.query(`
            SELECT sec.course_id, sec.semester_id, sec.capacity,
                   c.code AS course_code, c.title AS course_title, c.dept_id AS course_dept_id,
                   sem.name AS semester_name,
                   d.name AS department_name
            FROM sections sec
            JOIN courses c ON c.course_id = sec.course_id
            JOIN semesters sem ON sem.semester_id = sec.semester_id
            LEFT JOIN departments d ON d.dept_id = c.dept_id
            ORDER BY sem.start_date DESC, c.code`),
          pool.query(`
            SELECT t.teacher_id, t.dept_id, t.designation,
                   u.name, u.email,
                   d.name AS department_name
            FROM teachers t
            JOIN users u ON u.user_id = t.user_id
            LEFT JOIN departments d ON d.dept_id = t.dept_id
            WHERE u.status = 'active'
            ORDER BY d.name, u.name`)
        ]);
        res.json({ sections, teachers });
      } catch (error) {
        sendError(res, error, 'Get', 'Section assignment options');
      }
    });

    router.post('/section-assignments', async (req, res) => {
      try {
        const body = requireBody(req.body, ['course_id', 'semester_id', 'teacher_id'], ['course_id', 'semester_id', 'teacher_id']);
        const courseId = parseId(body.course_id, 'Course ID');
        const semesterId = parseId(body.semester_id, 'Semester ID');
        const teacherId = parseId(body.teacher_id, 'Teacher ID');
        await transaction(async (connection) => {
          const [sections] = await connection.execute(
            `SELECT sec.course_id, sec.semester_id, c.dept_id AS course_dept_id
             FROM sections sec JOIN courses c ON c.course_id=sec.course_id
             WHERE sec.course_id=? AND sec.semester_id=? LIMIT 1 FOR UPDATE`,
            [courseId, semesterId]
          );
          if (!sections.length) throw requestError(404, 'Section not found', 'SECTION_NOT_FOUND');
          const [teachers] = await connection.execute(
            `SELECT t.teacher_id,t.user_id,t.dept_id,u.status
             FROM teachers t JOIN users u ON u.user_id=t.user_id
             WHERE t.teacher_id=? LIMIT 1 FOR UPDATE`,
            [teacherId]
          );
          if (!teachers.length) throw requestError(404, 'Teacher not found', 'TEACHER_NOT_FOUND');
          if (teachers[0].status !== 'active') throw requestError(409, 'Teacher account is inactive', 'INACTIVE_TEACHER');
          if (Number(teachers[0].dept_id) !== Number(sections[0].course_dept_id)) {
            throw requestError(409, 'The teacher department must match the course department', 'DEPARTMENT_MISMATCH');
          }
          await connection.execute(
            `INSERT INTO section_teacher_assignments
             (course_id,semester_id,teacher_id,user_id)
             VALUES (?,?,?,?)`,
            [courseId, semesterId, teacherId, teachers[0].user_id]
          );
        });
        const [rows] = await pool.execute(`
          SELECT sta.course_id,sta.semester_id,sta.teacher_id,
                 c.code AS course_code,c.title AS course_title,
                 sem.name AS semester_name,u.name AS teacher_name,u.email AS teacher_email
          FROM section_teacher_assignments sta
          JOIN courses c ON c.course_id=sta.course_id
          JOIN semesters sem ON sem.semester_id=sta.semester_id
          JOIN teachers t ON t.teacher_id=sta.teacher_id
          JOIN users u ON u.user_id=t.user_id
          WHERE sta.course_id=? AND sta.semester_id=?`, [courseId, semesterId]);
        res.status(201).json({ message: 'Teacher assigned successfully', record: rows[0] });
      } catch (error) {
        sendError(res, error, 'Assign', 'Teacher');
      }
    });

    router.put('/section-assignments/:course_id/:semester_id', async (req, res) => {
      try {
        const courseId = parseId(req.params.course_id, 'Course ID');
        const semesterId = parseId(req.params.semester_id, 'Semester ID');
        const body = requireBody(req.body, ['teacher_id'], ['teacher_id']);
        const teacherId = parseId(body.teacher_id, 'Teacher ID');
        await transaction(async (connection) => {
          const [teachers] = await connection.execute(
            `SELECT t.teacher_id,t.user_id,t.dept_id,u.status
             FROM teachers t JOIN users u ON u.user_id=t.user_id
             WHERE t.teacher_id=? LIMIT 1 FOR UPDATE`,
            [teacherId]
          );
          if (!teachers.length) throw requestError(404, 'Teacher not found', 'TEACHER_NOT_FOUND');
          if (teachers[0].status !== 'active') throw requestError(409, 'Teacher account is inactive', 'INACTIVE_TEACHER');
          const [sections] = await connection.execute(
            `SELECT c.dept_id FROM sections sec JOIN courses c ON c.course_id=sec.course_id
             WHERE sec.course_id=? AND sec.semester_id=? LIMIT 1`,
            [courseId, semesterId]
          );
          if (!sections.length) throw requestError(404, 'Section not found', 'SECTION_NOT_FOUND');
          if (Number(teachers[0].dept_id) !== Number(sections[0].dept_id)) {
            throw requestError(409, 'The teacher department must match the course department', 'DEPARTMENT_MISMATCH');
          }
          const [result] = await connection.execute(
            'UPDATE section_teacher_assignments SET teacher_id=?,user_id=? WHERE course_id=? AND semester_id=?',
            [teacherId, teachers[0].user_id, courseId, semesterId]
          );
          if (!result.affectedRows) throw requestError(404, 'Section assignment not found', 'ASSIGNMENT_NOT_FOUND');
        });
        res.json({ message: 'Teacher assignment updated' });
      } catch (error) {
        sendError(res, error, 'Update', 'Teacher assignment');
      }
    });

    router.delete('/section-assignments/:course_id/:semester_id', async (req, res) => {
      try {
        const courseId = parseId(req.params.course_id, 'Course ID');
        const semesterId = parseId(req.params.semester_id, 'Semester ID');
        const [result] = await pool.execute(
          'DELETE FROM section_teacher_assignments WHERE course_id=? AND semester_id=?',
          [courseId, semesterId]
        );
        if (!result.affectedRows) return res.status(404).json({ message: 'Section assignment not found', code: 'ASSIGNMENT_NOT_FOUND' });
        res.json({ message: 'Teacher assignment removed' });
      } catch (error) {
        sendError(res, error, 'Remove', 'Teacher assignment');
      }
    });

    router.delete('/offerings/:program_id/:course_id/:semester_id', async (req, res) => {
      try {
        const programId = parseId(req.params.program_id, 'Program ID');
        const courseId = parseId(req.params.course_id, 'Course ID');
        const semesterId = parseId(req.params.semester_id, 'Semester ID');
        const result = await transaction(async (connection) => {
          const [curriculum] = await connection.execute(
            'SELECT 1 FROM curricula WHERE program_id=? AND course_id=? AND semester_id=? LIMIT 1',
            [programId, courseId, semesterId]
          );
          if (!curriculum.length) throw requestError(404, 'Course offering not found', 'NOT_FOUND');
          const [dependencies] = await connection.execute(
            `SELECT
               (SELECT COUNT(*) FROM course_registration WHERE course_id=? AND semester_id=?) AS registrations,
               (SELECT COUNT(*) FROM class_schedules WHERE course_id=? AND semester_id=?) AS schedules,
               (SELECT COUNT(*) FROM attendance_logs WHERE course_id=? AND semester_id=?) AS attendance,
               (SELECT COUNT(*) FROM exams WHERE course_id=? AND semester_id=?) AS exams,
               (SELECT COUNT(*) FROM marks WHERE course_id=? AND semester_id=?) AS marks,
               (SELECT COUNT(*) FROM grades WHERE course_id=? AND semester_id=?) AS grades`,
            [courseId, semesterId, courseId, semesterId, courseId, semesterId, courseId, semesterId, courseId, semesterId, courseId, semesterId]
          );
          const found = [];
          for (const [key, label] of [['registrations','course registrations'],['schedules','class schedules'],['attendance','attendance records'],['exams','exams'],['marks','marks'],['grades','grades']]) {
            if (Number(dependencies[0][key])) found.push(label);
          }
          if (found.length) throw requestError(409, `Course offering cannot be removed while it has ${found.join(', ')}`, 'DEPENDENT_RECORDS');
          const [otherCurricula] = await connection.execute(
            'SELECT COUNT(*) AS count FROM curricula WHERE course_id=? AND semester_id=? AND program_id<>?',
            [courseId, semesterId, programId]
          );
          if (!Number(otherCurricula[0].count)) {
            await connection.execute(
              'DELETE FROM section_teacher_assignments WHERE course_id=? AND semester_id=?',
              [courseId, semesterId]
            );
            await connection.execute(
              'DELETE FROM sections WHERE course_id=? AND semester_id=?',
              [courseId, semesterId]
            );
          }
          await connection.execute(
            'DELETE FROM curricula WHERE program_id=? AND course_id=? AND semester_id=?',
            [programId, courseId, semesterId]
          );
          return true;
        });
        if (!result) return sendNotFound(res, 'Course offering');
        res.json({ message: 'Course offering removed' });
      } catch (error) {
        sendError(res, error, 'Delete', 'Course offering');
      }
    });
module.exports = router;
