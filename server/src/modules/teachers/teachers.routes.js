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

router.put('/marks', async (req, res) => {
  const { course_id, semester_id } = req.body || {};
  try {
    const courseId = positiveId(course_id, 'course');
    const semesterId = positiveId(semester_id, 'semester');
    const [assignments] = await pool.query(`SELECT 1
      FROM section_teacher_assignments sta
      JOIN teachers t ON t.teacher_id=sta.teacher_id
      WHERE sta.course_id=? AND sta.semester_id=? AND t.user_id=? LIMIT 1`,
    [courseId, semesterId, req.user.userId]);
    if (!assignments.length) {
      return res.status(403).json({
        message: 'Marks entry is available only for explicitly assigned sections',
        code: 'TEACHER_SECTION_NOT_ASSIGNED'
      });
    }
    return res.status(503).json({
      message: 'Marks entry workflow is not yet exposed as a Teacher bulk-update endpoint',
      code: 'TEACHER_MARKS_WORKFLOW_PENDING'
    });
  } catch (error) {
    return res.status(error.status || 400).json({ message: error.message, code: error.code || 'INVALID_INPUT' });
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
