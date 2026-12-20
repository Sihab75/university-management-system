const express = require('express');
const { pool } = require('../../config/db');
const { authenticate, authorize } = require('../../middleware/auth');
const asyncHandler = require('../../middleware/async-handler');
const { listLabEquipment } = require('../lab-equipment/lab-equipment.data');
const router = express.Router();
router.use(authenticate, authorize('Teacher'));

const attendanceStatuses = new Set(['Present', 'Absent']);

async function teacherRecord(userId) {
  const [rows] = await pool.query(`SELECT t.teacher_id,t.dept_id,t.designation,t.joining_date,
      d.name AS department,u.name,u.email,u.phone,u.status
    FROM teachers t
    JOIN departments d ON d.dept_id=t.dept_id
    JOIN users u ON u.user_id=t.user_id
    WHERE t.user_id=? LIMIT 1`, [userId]);
  return rows[0];
}

function positiveId(value, label) {
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) {
    const error = new Error(`A valid ${label} is required`);
    error.status = 400;
    error.code = 'INVALID_ID';
    throw error;
  }
  return parsed;
}

function marksId(value, label) {
  if ((typeof value !== 'number' && typeof value !== 'string') ||
      (typeof value === 'string' && !/^[1-9]\d*$/.test(value.trim()))) {
    const error = new Error(`A valid ${label} is required`);
    error.status = 400;
    error.code = 'INVALID_ID';
    throw error;
  }
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed <= 0 || parsed > 4294967295) {
    const error = new Error(`A valid ${label} is required`);
    error.status = 400;
    error.code = 'INVALID_ID';
    throw error;
  }
  return parsed;
}

function marksValue(value, totalMarks) {
  if ((typeof value !== 'number' && typeof value !== 'string') ||
      (typeof value === 'string' && !/^\d+(?:\.\d{1,2})?$/.test(value.trim()))) {
    const error = new Error('Marks must be a non-negative number with at most two decimal places');
    error.status = 400;
    error.code = 'INVALID_MARKS';
    throw error;
  }
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 9999.99 ||
      Math.abs(parsed * 100 - Math.round(parsed * 100)) > 1e-8) {
    const error = new Error('Marks must be between zero and 9999.99 with at most two decimal places');
    error.status = 400;
    error.code = 'INVALID_MARKS';
    throw error;
  }
  if (totalMarks !== undefined && parsed > totalMarks) {
    const error = new Error('Obtained marks cannot exceed total marks for the exam');
    error.status = 400;
    error.code = 'MARKS_EXCEED_TOTAL';
    throw error;
  }
  return parsed;
}

function marksRequestError(status, message, code) {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  return error;
}

function normalizeMarksSubmission(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw marksRequestError(400, 'A JSON object is required', 'INVALID_INPUT');
  }
  const allowed = ['course_id', 'semester_id', 'exam_type', 'records'];
  const unknown = Object.keys(body).filter((key) => !allowed.includes(key));
  if (unknown.length) throw marksRequestError(400, `Fields are not accepted: ${unknown.join(', ')}`, 'INVALID_INPUT');
  const courseId = marksId(body.course_id, 'course');
  const semesterId = marksId(body.semester_id, 'semester');
  if (typeof body.exam_type !== 'string' || !body.exam_type.trim() || body.exam_type.trim().length > 30) {
    throw marksRequestError(400, 'A valid exam type is required', 'INVALID_EXAM');
  }
  if (!Array.isArray(body.records) || body.records.length === 0) {
    throw marksRequestError(400, 'At least one student mark is required', 'EMPTY_MARKS');
  }

  const seen = new Set();
  const records = body.records.map((record) => {
    if (!record || typeof record !== 'object' || Array.isArray(record)) {
      throw marksRequestError(400, 'Each mark record must be an object', 'INVALID_MARK_RECORD');
    }
    const unknownRecordFields = Object.keys(record).filter((key) => !['student_id', 'obtained_marks'].includes(key));
    if (unknownRecordFields.length) {
      throw marksRequestError(400, `Mark fields are not accepted: ${unknownRecordFields.join(', ')}`, 'INVALID_MARK_RECORD');
    }
    const studentId = marksId(record.student_id, 'student');
    if (seen.has(studentId)) {
      throw marksRequestError(400, 'A student may appear only once in a marks submission', 'DUPLICATE_STUDENT');
    }
    seen.add(studentId);
    return { studentId, value: record.obtained_marks };
  });
  return { courseId, semesterId, examType: body.exam_type.trim(), records };
}

async function requireActiveMarksTeacher(executor, userId, lock = false) {
  const [rows] = await executor.execute(`SELECT t.teacher_id,u.status
    FROM teachers t
    JOIN users u ON u.user_id=t.user_id
    WHERE t.user_id=? LIMIT 1${lock ? ' FOR UPDATE' : ''}`, [userId]);
  if (!rows.length) throw marksRequestError(404, 'Teacher profile not found', 'TEACHER_NOT_FOUND');
  if (String(rows[0].status).toLowerCase() !== 'active') {
    throw marksRequestError(403, 'Teacher account is inactive', 'INACTIVE_ACCOUNT');
  }
  return Number(rows[0].teacher_id);
}

async function requireMarksAssignment(executor, teacherId, courseId, semesterId, lock = false) {
  const [rows] = await executor.execute(`SELECT sta.teacher_id
    FROM section_teacher_assignments sta
    JOIN sections sec ON sec.course_id=sta.course_id AND sec.semester_id=sta.semester_id
    WHERE sta.course_id=? AND sta.semester_id=? AND sta.teacher_id=?
    LIMIT 1${lock ? ' FOR UPDATE' : ''}`, [courseId, semesterId, teacherId]);
  if (!rows.length) {
    throw marksRequestError(403, 'Marks are available only for sections assigned to your Teacher profile', 'TEACHER_SECTION_NOT_ASSIGNED');
  }
}

async function requireMarksExam(executor, courseId, semesterId, examType, lock = false) {
  const [rows] = await executor.execute(`SELECT total_marks
    FROM exams WHERE course_id=? AND semester_id=? AND exam_type=?${lock ? ' FOR UPDATE' : ''}`,
  [courseId, semesterId, examType]);
  if (!rows.length) throw marksRequestError(404, 'Exam not found for this course and semester', 'EXAM_NOT_FOUND');
  return Number(rows[0].total_marks);
}

async function requireRegisteredStudent(executor, studentId, courseId, semesterId, lock = false) {
  const [students] = await executor.execute(`SELECT student_id FROM students
    WHERE student_id=? LIMIT 1${lock ? ' FOR UPDATE' : ''}`, [studentId]);
  if (!students.length) throw marksRequestError(404, 'Student not found', 'STUDENT_NOT_FOUND');
  const [rows] = await executor.execute(`SELECT student_id FROM course_registration
    WHERE student_id=? AND course_id=? AND semester_id=? AND LOWER(status)='registered'
    LIMIT 1${lock ? ' FOR UPDATE' : ''}`, [studentId, courseId, semesterId]);
  if (!rows.length) {
    throw marksRequestError(400, 'Student is not registered with Registered status for this course and semester', 'STUDENT_NOT_REGISTERED');
  }
}

function sendMarksError(res, error, operation) {
  if (error.status) return res.status(error.status).json({ message: error.message, code: error.code });
  if (error.code === 'ER_DUP_ENTRY') {
    return res.status(409).json({
      message: 'Marks already exist for one or more students; existing records were not changed',
      code: 'MARKS_ALREADY_SUBMITTED'
    });
  }
  console.error(`${operation} teacher marks error:`, error);
  return res.status(500).json({ message: `Unable to ${operation.toLowerCase()} teacher marks` });
}

function isoDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const error = new Error('Attendance date must use YYYY-MM-DD format');
    error.status = 400;
    error.code = 'INVALID_ATTENDANCE_DATE';
    throw error;
  }
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    const error = new Error('Attendance date is not a valid calendar date');
    error.status = 400;
    error.code = 'INVALID_ATTENDANCE_DATE';
    throw error;
  }
  return value;
}

function attendanceInput(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    const error = new Error('A JSON object is required');
    error.status = 400;
    error.code = 'INVALID_INPUT';
    throw error;
  }
  const courseId = positiveId(body.course_id, 'course');
  const semesterId = positiveId(body.semester_id, 'semester');
  const date = isoDate(body.attendance_date);
  if (!Array.isArray(body.records) || body.records.length === 0) {
    const error = new Error('At least one student attendance record is required');
    error.status = 400;
    error.code = 'EMPTY_ATTENDANCE';
    throw error;
  }
  const seen = new Set();
  const records = body.records.map((record) => {
    if (!record || typeof record !== 'object' || Array.isArray(record)) {
      const error = new Error('Each attendance record must be an object');
      error.status = 400;
      error.code = 'INVALID_ATTENDANCE_RECORD';
      throw error;
    }
    const studentId = positiveId(record.student_id, 'student');
    if (seen.has(studentId)) {
      const error = new Error('A student may appear only once in an attendance submission');
      error.status = 400;
      error.code = 'DUPLICATE_STUDENT';
      throw error;
    }
    if (!attendanceStatuses.has(record.status)) {
      const error = new Error('Attendance status must be Present or Absent');
      error.status = 400;
      error.code = 'INVALID_ATTENDANCE_STATUS';
      throw error;
    }
    seen.add(studentId);
    return { studentId, status: record.status };
  });
  return { courseId, semesterId, date, records };
}

router.get('/lab-equipment', async (_req, res) => {
  try {
    res.json(await listLabEquipment());
  } catch (error) {
    console.error('Get teacher lab equipment error:', error);
    res.status(500).json({ message: 'Unable to load lab equipment inventory' });
  }
});

router.get('/profile', asyncHandler(async (req, res) => {
  const teacher = await teacherRecord(req.user.userId);
  if (!teacher) return res.status(404).json({ message: 'Teacher profile not found' });
  res.json(teacher);
}));

router.get('/sections', asyncHandler(async (req, res) => {
  const teacher = await teacherRecord(req.user.userId);
  if (!teacher) return res.status(404).json({ message: 'Teacher profile not found' });
  const [rows] = await pool.query(`SELECT sec.course_id,sec.semester_id,sec.capacity,c.code,c.title,sem.name AS semester
    FROM section_teacher_assignments sta
    JOIN sections sec ON sec.course_id=sta.course_id AND sec.semester_id=sta.semester_id
    JOIN courses c ON c.course_id=sec.course_id
    JOIN semesters sem ON sem.semester_id=sec.semester_id
    JOIN teachers t ON t.teacher_id=sta.teacher_id
    WHERE t.user_id=? ORDER BY sem.start_date DESC,c.code`, [req.user.userId]);
  res.json(rows);
}));

router.get('/assigned-courses', asyncHandler(async (req, res) => {
  const [rows] = await pool.query(`SELECT DISTINCT c.course_id,c.code,c.title,c.credit,
      d.name AS department_name
    FROM section_teacher_assignments sta
    JOIN teachers t ON t.teacher_id=sta.teacher_id
    JOIN courses c ON c.course_id=sta.course_id
    LEFT JOIN departments d ON d.dept_id=c.dept_id
    WHERE t.user_id=? ORDER BY c.code`, [req.user.userId]);
  res.json(rows);
}));

router.get('/department/courses', asyncHandler(async (req, res) => {
  const teacher = await teacherRecord(req.user.userId);
  if (!teacher) return res.status(404).json({ message: 'Teacher profile not found' });
  const [rows] = await pool.query(`SELECT c.course_id,c.code,c.title,c.credit,d.name AS department
    FROM courses c
    JOIN departments d ON d.dept_id=c.dept_id
    WHERE c.dept_id=?
    ORDER BY c.code`, [teacher.dept_id]);
  res.json(rows);
}));

router.get('/department/schedules', asyncHandler(async (req, res) => {
  const teacher = await teacherRecord(req.user.userId);
  if (!teacher) return res.status(404).json({ message: 'Teacher profile not found' });
  const [rows] = await pool.query(`SELECT c.course_id,sem.semester_id,c.code,c.title,sem.name AS semester,
      cs.start_time,cs.end_time,r.room_no
    FROM class_schedules cs
    JOIN sections sec ON sec.course_id=cs.course_id AND sec.semester_id=cs.semester_id
    JOIN courses c ON c.course_id=sec.course_id
    JOIN semesters sem ON sem.semester_id=sec.semester_id
    JOIN rooms r ON r.room_id=cs.room_id
    WHERE c.dept_id=?
    ORDER BY sem.start_date DESC,cs.start_time,c.code`, [teacher.dept_id]);
  res.json(rows);
}));

router.get('/attendance/options', asyncHandler(async (req, res) => {
  const teacher = await teacherRecord(req.user.userId);
  if (!teacher) return res.status(404).json({ message: 'Teacher profile not found' });
  if (teacher.status !== 'active') return res.status(403).json({ message: 'Teacher account is inactive', code: 'INACTIVE_ACCOUNT' });
  const [rows] = await pool.query(`SELECT c.course_id,c.code,c.title,sem.semester_id,sem.name AS semester,
      (SELECT COUNT(*) FROM course_registration cr
       WHERE cr.course_id=sec.course_id AND cr.semester_id=sec.semester_id
         AND LOWER(cr.status)='registered') AS registered_count
    FROM sections sec
    JOIN courses c ON c.course_id=sec.course_id
    JOIN semesters sem ON sem.semester_id=sec.semester_id
    JOIN section_teacher_assignments sta
      ON sta.course_id=sec.course_id AND sta.semester_id=sec.semester_id
    JOIN teachers t ON t.teacher_id=sta.teacher_id
    WHERE t.user_id=?
      AND EXISTS (
        SELECT 1 FROM course_registration cr
        WHERE cr.course_id=sec.course_id AND cr.semester_id=sec.semester_id
          AND LOWER(cr.status)='registered'
      )
    ORDER BY sem.start_date DESC,c.code`, [req.user.userId]);
  res.json(rows);
}));

router.get('/attendance/roster', asyncHandler(async (req, res) => {
  let courseId;
  let semesterId;
  let date;
  try {
    courseId = positiveId(req.query.course_id, 'course');
    semesterId = positiveId(req.query.semester_id, 'semester');
    date = isoDate(req.query.date);
  } catch (error) {
    return res.status(error.status || 400).json({ message: error.message, code: error.code || 'INVALID_INPUT' });
  }

  const teacher = await teacherRecord(req.user.userId);
  if (!teacher) return res.status(404).json({ message: 'Teacher profile not found' });
  if (teacher.status !== 'active') return res.status(403).json({ message: 'Teacher account is inactive', code: 'INACTIVE_ACCOUNT' });
  const [sections] = await pool.query(`SELECT c.course_id,c.dept_id,c.code,c.title,sem.semester_id,sem.name AS semester
    FROM sections sec
    JOIN courses c ON c.course_id=sec.course_id
    JOIN semesters sem ON sem.semester_id=sec.semester_id
    WHERE sec.course_id=? AND sec.semester_id=?`, [courseId, semesterId]);
  if (!sections.length) return res.status(404).json({ message: 'Course section not found', code: 'SECTION_NOT_FOUND' });
  const [assignments] = await pool.query(`SELECT 1
    FROM section_teacher_assignments sta
    JOIN teachers t ON t.teacher_id=sta.teacher_id
    WHERE sta.course_id=? AND sta.semester_id=? AND t.user_id=? LIMIT 1`,
  [courseId, semesterId, req.user.userId]);
  if (!assignments.length) {
    return res.status(403).json({
      message: 'Attendance is available only for explicitly assigned course sections',
      code: 'TEACHER_SECTION_NOT_ASSIGNED'
    });
  }
  const [students] = await pool.query(`SELECT st.student_id,st.student_id_no,u.name,
      a.status AS attendance_status
    FROM course_registration cr
    JOIN students st ON st.student_id=cr.student_id
    JOIN users u ON u.user_id=st.user_id
    LEFT JOIN attendance_logs a
      ON a.student_id=cr.student_id AND a.course_id=cr.course_id
      AND a.semester_id=cr.semester_id AND a.date=?
    WHERE cr.course_id=? AND cr.semester_id=? AND LOWER(cr.status)='registered'
    ORDER BY st.student_id_no`, [date, courseId, semesterId]);
  res.json({
    course: { course_id: sections[0].course_id, code: sections[0].code, title: sections[0].title },
    semester: { semester_id: sections[0].semester_id, name: sections[0].semester },
    attendance_date: date,
    students
  });
}));

router.post('/attendance', async (req, res) => {
  let input;
  try {
    input = attendanceInput(req.body);
  } catch (error) {
    return res.status(error.status || 400).json({ message: error.message, code: error.code || 'INVALID_INPUT' });
  }

  let connection;
  let transactionStarted = false;
  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();
    transactionStarted = true;

    const [teachers] = await connection.execute(`SELECT t.dept_id,u.status
      FROM teachers t
      JOIN departments d ON d.dept_id=t.dept_id
      JOIN users u ON u.user_id=t.user_id
      WHERE t.user_id=? LIMIT 1 FOR UPDATE`, [req.user.userId]);
    if (!teachers.length) {
      const error = new Error('Teacher profile not found');
      error.status = 404;
      error.code = 'TEACHER_NOT_FOUND';
      throw error;
    }
    if (teachers[0].status !== 'active') {
      const error = new Error('Teacher account is inactive');
      error.status = 403;
      error.code = 'INACTIVE_ACCOUNT';
      throw error;
    }

    const [sections] = await connection.execute(`SELECT c.dept_id
      FROM sections sec
      JOIN courses c ON c.course_id=sec.course_id
      WHERE sec.course_id=? AND sec.semester_id=? LIMIT 1 FOR UPDATE`,
    [input.courseId, input.semesterId]);
    if (!sections.length) {
      const error = new Error('Course section not found');
      error.status = 404;
      error.code = 'SECTION_NOT_FOUND';
      throw error;
    }
    const [assignments] = await connection.execute(`SELECT 1
      FROM section_teacher_assignments sta
      JOIN teachers t ON t.teacher_id=sta.teacher_id
      WHERE sta.course_id=? AND sta.semester_id=? AND t.user_id=? LIMIT 1`,
    [input.courseId, input.semesterId, req.user.userId]);
    if (!assignments.length) {
      const error = new Error('Attendance is available only for explicitly assigned course sections');
      error.status = 403;
      error.code = 'TEACHER_SECTION_NOT_ASSIGNED';
      throw error;
    }

    const [registeredRows] = await connection.execute(`SELECT cr.student_id
      FROM course_registration cr
      WHERE cr.course_id=? AND cr.semester_id=? AND LOWER(cr.status)='registered'
      ORDER BY cr.student_id FOR UPDATE`, [input.courseId, input.semesterId]);
    if (!registeredRows.length) {
      const error = new Error('There are no registered students for this course and semester');
      error.status = 409;
      error.code = 'NO_REGISTERED_STUDENTS';
      throw error;
    }
    const registeredIds = new Set(registeredRows.map((row) => Number(row.student_id)));
    if (input.records.some((record) => !registeredIds.has(record.studentId))) {
      const error = new Error('Every submitted student must be registered for this course and semester');
      error.status = 400;
      error.code = 'STUDENT_NOT_REGISTERED';
      throw error;
    }
    if (input.records.length !== registeredIds.size) {
      const error = new Error('Attendance must be submitted for the complete registered roster');
      error.status = 400;
      error.code = 'INCOMPLETE_ROSTER';
      throw error;
    }

    const rosterPlaceholders = registeredRows.map(() => '?').join(',');
    const rosterStudentIds = registeredRows.map((row) => Number(row.student_id));
    const [existing] = await connection.execute(`SELECT student_id FROM attendance_logs
      WHERE student_id IN (${rosterPlaceholders}) AND course_id=? AND semester_id=? AND date=? FOR UPDATE`,
    [...rosterStudentIds, input.courseId, input.semesterId, input.date]);
    if (existing.length) {
      const error = new Error('Attendance already exists for this course, semester, and date; existing records were not changed');
      error.status = 409;
      error.code = 'ATTENDANCE_ALREADY_RECORDED';
      throw error;
    }

    const values = input.records.flatMap((record) => [
      record.studentId, input.courseId, input.semesterId, input.date, record.status
    ]);
    const valueGroups = input.records.map(() => '(?,?,?,?,?)').join(',');
    await connection.execute(
      `INSERT INTO attendance_logs (student_id,course_id,semester_id,date,status) VALUES ${valueGroups}`,
      values
    );
    await connection.commit();
    transactionStarted = false;

    const summary = input.records.reduce((counts, record) => {
      counts[record.status === 'Present' ? 'present' : 'absent'] += 1;
      return counts;
    }, { total: input.records.length, present: 0, absent: 0 });
    res.status(201).json({
      message: 'Attendance submitted successfully',
      course_id: input.courseId,
      semester_id: input.semesterId,
      attendance_date: input.date,
      summary
    });
  } catch (error) {
    if (transactionStarted && connection) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error('Teacher attendance rollback failed:', rollbackError);
      }
    }
    if (error.status) return res.status(error.status).json({ message: error.message, code: error.code });
    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({
        message: 'Attendance already exists for one or more students on this date; existing records were not changed',
        code: 'ATTENDANCE_ALREADY_RECORDED'
      });
    }
    console.error('Submit teacher attendance error:', error);
    return res.status(500).json({ message: 'Unable to submit attendance' });
  } finally {
    if (connection) connection.release();
  }
});

router.get('/sections/:courseId/:semesterId/students', async (req, res) => {
  try {
    const courseId = positiveId(req.params.courseId, 'course');
    const semesterId = positiveId(req.params.semesterId, 'semester');
    const [assignments] = await pool.query(`SELECT 1
      FROM section_teacher_assignments sta
      JOIN teachers t ON t.teacher_id=sta.teacher_id
      WHERE sta.course_id=? AND sta.semester_id=? AND t.user_id=? LIMIT 1`,
    [courseId, semesterId, req.user.userId]);
    if (!assignments.length) {
      return res.status(403).json({
        message: 'Student roster is available only for explicitly assigned sections',
        code: 'TEACHER_SECTION_NOT_ASSIGNED'
      });
    }
    const [students] = await pool.query(`SELECT st.student_id,st.student_id_no,u.name,u.email,
        cr.status,DATE_FORMAT(cr.reg_date,'%Y-%m-%d') AS reg_date
      FROM course_registration cr
      JOIN students st ON st.student_id=cr.student_id
      JOIN users u ON u.user_id=st.user_id
      WHERE cr.course_id=? AND cr.semester_id=? AND LOWER(cr.status)='registered'
      ORDER BY st.student_id_no`, [courseId, semesterId]);
    res.json(students);
  } catch (error) {
    return res.status(error.status || 400).json({ message: error.message, code: error.code || 'INVALID_INPUT' });
  }
});

router.put('/attendance', async (_req, res) => {
  return res.status(405).json({
    message:'Existing attendance records cannot be overwritten. Use a new attendance date for a new submission.',
    code:'ATTENDANCE_UPDATE_NOT_SUPPORTED'
  });
});

router.get('/marks/sections', async (req, res) => {
  try {
    const teacherId = await requireActiveMarksTeacher(pool, req.user.userId);
    const [rows] = await pool.execute(`SELECT sec.course_id,sec.semester_id,c.code,c.title,
        sem.name AS semester_name
      FROM section_teacher_assignments sta
      JOIN sections sec ON sec.course_id=sta.course_id AND sec.semester_id=sta.semester_id
      JOIN courses c ON c.course_id=sec.course_id
      JOIN semesters sem ON sem.semester_id=sec.semester_id
      WHERE sta.teacher_id=?
      ORDER BY sem.start_date DESC,c.code`, [teacherId]);
    res.json(rows);
  } catch (error) {
    sendMarksError(res, error, 'Get');
  }
});

router.get('/marks/exams', async (req, res) => {
  try {
    const courseId = marksId(req.query.course_id, 'course');
    const semesterId = marksId(req.query.semester_id, 'semester');
    const teacherId = await requireActiveMarksTeacher(pool, req.user.userId);
    await requireMarksAssignment(pool, teacherId, courseId, semesterId);
    const [rows] = await pool.execute(`SELECT exam_type,total_marks,
        DATE_FORMAT(exam_date,'%Y-%m-%d') AS exam_date
      FROM exams WHERE course_id=? AND semester_id=? ORDER BY exam_date,exam_type`,
    [courseId, semesterId]);
    res.json(rows);
  } catch (error) {
    sendMarksError(res, error, 'Get');
  }
});

router.get('/marks/roster', async (req, res) => {
  try {
    const courseId = marksId(req.query.course_id, 'course');
    const semesterId = marksId(req.query.semester_id, 'semester');
    const examType = typeof req.query.exam_type === 'string' ? req.query.exam_type.trim() : '';
    if (!examType || examType.length > 30) {
      throw marksRequestError(400, 'A valid exam type is required', 'INVALID_EXAM');
    }
    const teacherId = await requireActiveMarksTeacher(pool, req.user.userId);
    await requireMarksAssignment(pool, teacherId, courseId, semesterId);
    const totalMarks = await requireMarksExam(pool, courseId, semesterId, examType);
    const [sections] = await pool.execute(`SELECT c.code,c.title,sem.name AS semester_name
      FROM sections sec
      JOIN courses c ON c.course_id=sec.course_id
      JOIN semesters sem ON sem.semester_id=sec.semester_id
      WHERE sec.course_id=? AND sec.semester_id=?`,
    [courseId, semesterId]);
    const [students] = await pool.execute(`SELECT st.student_id,st.student_id_no,
        u.name AS student_name,m.obtained_marks
      FROM course_registration cr
      JOIN students st ON st.student_id=cr.student_id
      JOIN users u ON u.user_id=st.user_id
      LEFT JOIN marks m ON m.course_id=cr.course_id AND m.semester_id=cr.semester_id
        AND m.exam_type=? AND m.student_id=cr.student_id
      WHERE cr.course_id=? AND cr.semester_id=? AND LOWER(cr.status)='registered'
      ORDER BY st.student_id_no`, [examType, courseId, semesterId]);
    res.json({
      course: { course_id: courseId, code: sections[0].code, title: sections[0].title },
      semester: { semester_id: semesterId, name: sections[0].semester_name },
      exam: { exam_type: examType, total_marks: totalMarks },
      students
    });
  } catch (error) {
    sendMarksError(res, error, 'Get');
  }
});

router.get('/marks/summary', async (req, res) => {
  try {
    const courseId = marksId(req.query.course_id, 'course');
    const semesterId = marksId(req.query.semester_id, 'semester');
    const examType = typeof req.query.exam_type === 'string' ? req.query.exam_type.trim() : '';
    if (!examType || examType.length > 30) {
      throw marksRequestError(400, 'A valid exam type is required', 'INVALID_EXAM');
    }
    const teacherId = await requireActiveMarksTeacher(pool, req.user.userId);
    await requireMarksAssignment(pool, teacherId, courseId, semesterId);
    const totalMarks = await requireMarksExam(pool, courseId, semesterId, examType);
    const [rows] = await pool.execute(`SELECT COUNT(DISTINCT cr.student_id) AS total_registered_students,
        COUNT(m.student_id) AS submitted_marks_count,
        AVG(m.obtained_marks) AS average_marks,
        MAX(m.obtained_marks) AS highest_marks
      FROM course_registration cr
      LEFT JOIN marks m ON m.course_id=cr.course_id AND m.semester_id=cr.semester_id
        AND m.exam_type=? AND m.student_id=cr.student_id
      WHERE cr.course_id=? AND cr.semester_id=? AND LOWER(cr.status)='registered'`,
    [examType, courseId, semesterId]);
    const totalRegistered = Number(rows[0].total_registered_students);
    const submitted = Number(rows[0].submitted_marks_count);
    res.json({
      total_registered_students: totalRegistered,
      submitted_marks_count: submitted,
      pending_marks_count: totalRegistered - submitted,
      average_marks: rows[0].average_marks === null ? null : Number(rows[0].average_marks),
      highest_marks: rows[0].highest_marks === null ? null : Number(rows[0].highest_marks),
      total_examination_marks: totalMarks
    });
  } catch (error) {
    sendMarksError(res, error, 'Get');
  }
});

router.post('/marks', async (req, res) => {
  let input;
  try {
    input = normalizeMarksSubmission(req.body);
  } catch (error) {
    return sendMarksError(res, error, 'Submit');
  }

  let connection;
  let transactionStarted = false;
  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();
    transactionStarted = true;
    const teacherId = await requireActiveMarksTeacher(connection, req.user.userId, true);
    await requireMarksAssignment(connection, teacherId, input.courseId, input.semesterId, true);
    const totalMarks = await requireMarksExam(
      connection, input.courseId, input.semesterId, input.examType, true
    );

    for (const record of input.records) {
      record.obtainedMarks = marksValue(record.value, totalMarks);
      await requireRegisteredStudent(
        connection, record.studentId, input.courseId, input.semesterId, true
      );
    }

    const studentIds = input.records.map((record) => record.studentId);
    const placeholders = studentIds.map(() => '?').join(',');
    const [existing] = await connection.execute(`SELECT student_id FROM marks
      WHERE course_id=? AND semester_id=? AND exam_type=?
        AND student_id IN (${placeholders}) FOR UPDATE`,
    [input.courseId, input.semesterId, input.examType, ...studentIds]);
    if (existing.length) {
      throw marksRequestError(409, 'Marks already exist for one or more students; use Update Marks to change existing records', 'MARKS_ALREADY_SUBMITTED');
    }

    const valueGroups = input.records.map(() => '(?,?,?,?,?)').join(',');
    const values = input.records.flatMap((record) => [
      input.courseId, input.semesterId, input.examType, record.studentId, record.obtainedMarks
    ]);
    await connection.execute(`INSERT INTO marks
      (course_id,semester_id,exam_type,student_id,obtained_marks) VALUES ${valueGroups}`, values);
    await connection.commit();
    transactionStarted = false;
    res.status(201).json({
      message: 'Marks submitted successfully',
      course_id: input.courseId,
      semester_id: input.semesterId,
      exam_type: input.examType,
      submitted_count: input.records.length
    });
  } catch (error) {
    if (transactionStarted && connection) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error('Teacher marks rollback failed:', rollbackError);
      }
    }
    sendMarksError(res, error, 'Submit');
  } finally {
    if (connection) connection.release();
  }
});

router.put('/marks/:courseId/:semesterId/:examType/:studentId', async (req, res) => {
  let connection;
  let transactionStarted = false;
  try {
    const courseId = marksId(req.params.courseId, 'course');
    const semesterId = marksId(req.params.semesterId, 'semester');
    const studentId = marksId(req.params.studentId, 'student');
    const examType = req.params.examType.trim();
    if (!examType || examType.length > 30) {
      throw marksRequestError(400, 'A valid exam type is required', 'INVALID_EXAM');
    }
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body) ||
        Object.keys(req.body).length !== 1 || !Object.prototype.hasOwnProperty.call(req.body, 'obtained_marks')) {
      throw marksRequestError(400, 'Only obtained_marks may be updated', 'INVALID_INPUT');
    }

    connection = await pool.getConnection();
    await connection.beginTransaction();
    transactionStarted = true;
    const teacherId = await requireActiveMarksTeacher(connection, req.user.userId, true);
    await requireMarksAssignment(connection, teacherId, courseId, semesterId, true);
    const totalMarks = await requireMarksExam(connection, courseId, semesterId, examType, true);
    const obtainedMarks = marksValue(req.body.obtained_marks, totalMarks);
    await requireRegisteredStudent(connection, studentId, courseId, semesterId, true);
    const [existing] = await connection.execute(`SELECT student_id FROM marks
      WHERE course_id=? AND semester_id=? AND exam_type=? AND student_id=? FOR UPDATE`,
    [courseId, semesterId, examType, studentId]);
    if (!existing.length) throw marksRequestError(404, 'Mark record not found; submit new marks first', 'MARK_NOT_FOUND');
    await connection.execute(`UPDATE marks SET obtained_marks=?
      WHERE course_id=? AND semester_id=? AND exam_type=? AND student_id=?`,
    [obtainedMarks, courseId, semesterId, examType, studentId]);
    await connection.commit();
    transactionStarted = false;
    res.json({ message: 'Mark updated successfully', student_id: studentId, obtained_marks: obtainedMarks });
  } catch (error) {
    if (transactionStarted && connection) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error('Teacher mark update rollback failed:', rollbackError);
      }
    }
    sendMarksError(res, error, 'Update');
  } finally {
    if (connection) connection.release();
  }
});

router.get('/performance', async (req, res) => {
  try {
    const [rows] = await pool.query(`SELECT c.course_id,c.code,c.title,sem.semester_id,sem.name AS semester,
      COUNT(DISTINCT cr.student_id) AS registered_students
      FROM section_teacher_assignments sta
      JOIN teachers t ON t.teacher_id=sta.teacher_id
      JOIN courses c ON c.course_id=sta.course_id
      JOIN semesters sem ON sem.semester_id=sta.semester_id
      LEFT JOIN course_registration cr
        ON cr.course_id=sta.course_id AND cr.semester_id=sta.semester_id
        AND LOWER(cr.status)='registered'
      WHERE t.user_id=? GROUP BY c.course_id,c.code,c.title,sem.semester_id,sem.name
      ORDER BY sem.start_date DESC,c.code`,
    [req.user.userId]);
    res.json(rows);
  } catch (error) {
    console.error('Get teacher performance error:', error);
    res.status(500).json({ message: 'Unable to load assigned performance data' });
  }
});
module.exports = router;
