const express = require('express');
const { pool } = require('../../config/db');
const { authenticate, authorize } = require('../../middleware/auth');
const asyncHandler = require('../../middleware/async-handler');
const { listLabEquipment } = require('../lab-equipment/lab-equipment.data');
const router = express.Router();
router.use(authenticate, authorize('Student'));

async function studentId(userId) {
  const [rows] = await pool.query('SELECT student_id FROM students WHERE user_id=? LIMIT 1', [userId]);
  return rows[0]?.student_id;
}

router.get('/offerings', asyncHandler(async (req, res) => {
  const id = await studentId(req.user.userId);
  if (!id) return res.status(404).json({ message: 'Student profile not found' });
  const [rows] = await pool.query(
    `SELECT cu.program_id, cu.course_id, cu.semester_id,
            c.code, c.title, c.credit,
            sem.name AS semester,
            p.name AS program,
            sec.capacity,
            u.name AS instructor_name, u.email AS instructor_email,
            (SELECT COUNT(*) FROM course_registration cr
             WHERE cr.course_id=cu.course_id AND cr.semester_id=cu.semester_id
               AND LOWER(cr.status)='registered') AS registered_count,
            sec.capacity - (SELECT COUNT(*) FROM course_registration cr
                            WHERE cr.course_id=cu.course_id AND cr.semester_id=cu.semester_id
                              AND LOWER(cr.status)='registered') AS available_seats,
            EXISTS (
              SELECT 1 FROM course_registration own
              WHERE own.student_id=? AND own.course_id=cu.course_id AND own.semester_id=cu.semester_id
            ) AS already_registered
     FROM students st
     JOIN batches b ON b.batch_id=st.batch_id
     JOIN programs p ON p.program_id=b.program_id
     JOIN curricula cu ON cu.program_id=p.program_id
     JOIN semesters sem ON sem.semester_id=cu.semester_id AND sem.program_id=p.program_id
     JOIN sections sec ON sec.course_id=cu.course_id AND sec.semester_id=cu.semester_id
     JOIN courses c ON c.course_id=cu.course_id
     LEFT JOIN section_teacher_assignments sta
       ON sta.course_id=cu.course_id AND sta.semester_id=cu.semester_id
     LEFT JOIN teachers t ON t.teacher_id=sta.teacher_id
     LEFT JOIN users u ON u.user_id=t.user_id
     WHERE st.student_id=?`,
    [id, id]
  );
  res.json(rows);
}));

router.get('/registrations', asyncHandler(async (req, res) => {
  const id = await studentId(req.user.userId);
  if (!id) return res.status(404).json({ message: 'Student profile not found' });
  const [rows] = await pool.query(
    `SELECT cr.course_id, cr.semester_id, cr.status,
            DATE_FORMAT(cr.reg_date,'%Y-%m-%d') AS reg_date,
            c.code, c.title, c.credit, sem.name AS semester
            ,tu.name AS instructor_name
     FROM course_registration cr
     JOIN courses c ON c.course_id=cr.course_id
     JOIN semesters sem ON sem.semester_id=cr.semester_id
     LEFT JOIN section_teacher_assignments sta
       ON sta.course_id=cr.course_id AND sta.semester_id=cr.semester_id
     LEFT JOIN teachers tt ON tt.teacher_id=sta.teacher_id
     LEFT JOIN users tu ON tu.user_id=tt.user_id
     WHERE cr.student_id=? ORDER BY sem.start_date DESC,c.code`,
    [id]
  );
  res.json(rows);
}));

router.post('/registrations', asyncHandler(async (req, res) => {
  const id = await studentId(req.user.userId);
  if (!id) return res.status(404).json({ message: 'Student profile not found' });
  const { course_id, semester_id } = req.body || {};
  const courseId = Number(course_id);
  const semesterId = Number(semester_id);
  if (!Number.isSafeInteger(courseId) || courseId <= 0 || !Number.isSafeInteger(semesterId) || semesterId <= 0) {
    return res.status(400).json({ message: 'A valid course and semester are required', code: 'INVALID_OFFERING' });
  }

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [students] = await connection.execute(
      `SELECT st.student_id,b.program_id FROM students st JOIN batches b ON b.batch_id=st.batch_id
       WHERE st.student_id=? FOR UPDATE`,
      [id]
    );
    if (!students.length) throw Object.assign(new Error('Student profile not found'), { status: 404, code: 'STUDENT_NOT_FOUND' });
    const programId = students[0].program_id;
    const [curricula] = await connection.execute(
      'SELECT course_id FROM curricula WHERE program_id=? AND course_id=? AND semester_id=? LIMIT 1',
      [programId, courseId, semesterId]
    );
    if (!curricula.length) throw Object.assign(new Error('This course is not offered in your program curriculum'), { status: 409, code: 'NOT_IN_CURRICULUM' });
    const [sections] = await connection.execute(
      'SELECT course_id,semester_id,capacity FROM sections WHERE course_id=? AND semester_id=? LIMIT 1 FOR UPDATE',
      [courseId, semesterId]
    );
    if (!sections.length) throw Object.assign(new Error('The course has no valid section offering'), { status: 409, code: 'NO_SECTION' });
    const [existing] = await connection.execute(
      'SELECT 1 FROM course_registration WHERE student_id=? AND course_id=? AND semester_id=? LIMIT 1',
      [id, courseId, semesterId]
    );
    if (existing.length) throw Object.assign(new Error('You are already registered for this course'), { status: 409, code: 'DUPLICATE_REGISTRATION' });
    const [counts] = await connection.execute(
      `SELECT COUNT(*) AS registered_count FROM course_registration
       WHERE course_id=? AND semester_id=? AND LOWER(status)='registered' FOR UPDATE`,
      [courseId, semesterId]
    );
    if (Number(counts[0].registered_count) >= Number(sections[0].capacity)) {
      throw Object.assign(new Error('This course section is full'), { status: 409, code: 'SECTION_FULL' });
    }
    await connection.execute(
      `INSERT INTO course_registration (student_id,course_id,semester_id,status,reg_date)
       VALUES (?,?,?, 'Registered', CURRENT_DATE)`,
      [id, courseId, semesterId]
    );
    await connection.commit();
    res.status(201).json({ message: 'Course registered successfully', course_id: courseId, semester_id: semesterId, status: 'Registered' });
  } catch (error) {
    await connection.rollback();
    if (error.status) return res.status(error.status).json({ message: error.message, code: error.code });
    if (error.code === 'ER_DUP_ENTRY') return res.status(409).json({ message: 'You are already registered for this course', code: 'DUPLICATE_REGISTRATION' });
    console.error('Course registration error:', error);
    res.status(500).json({ message: 'Unable to register for the course', code: 'REGISTRATION_FAILED' });
  } finally {
    connection.release();
  }
}));

router.delete('/registrations/:courseId/:semesterId', asyncHandler(async (req, res) => {
  const id = await studentId(req.user.userId);
  if (!id) return res.status(404).json({ message: 'Student profile not found' });
  const courseId = Number(req.params.courseId);
  const semesterId = Number(req.params.semesterId);
  if (!Number.isSafeInteger(courseId) || courseId <= 0 || !Number.isSafeInteger(semesterId) || semesterId <= 0) {
    return res.status(400).json({ message: 'Invalid course or semester', code: 'INVALID_OFFERING' });
  }
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [registrations] = await connection.execute(
      'SELECT status FROM course_registration WHERE student_id=? AND course_id=? AND semester_id=? FOR UPDATE',
      [id, courseId, semesterId]
    );
    if (!registrations.length) throw Object.assign(new Error('Registration not found'), { status: 404, code: 'REGISTRATION_NOT_FOUND' });
    if (String(registrations[0].status).toLowerCase() !== 'registered') {
      throw Object.assign(new Error('Only registrations in Registered status can be withdrawn'), { status: 409, code: 'WITHDRAWAL_NOT_ALLOWED' });
    }
    const [dependencies] = await connection.execute(
      `SELECT
         (SELECT COUNT(*) FROM attendance_logs WHERE student_id=? AND course_id=? AND semester_id=?) AS attendance,
         (SELECT COUNT(*) FROM marks WHERE student_id=? AND course_id=? AND semester_id=?) AS marks,
         (SELECT COUNT(*) FROM grades WHERE student_id=? AND course_id=? AND semester_id=?) AS grades`,
      [id, courseId, semesterId, id, courseId, semesterId, id, courseId, semesterId]
    );
    const dep = dependencies[0];
    if (Number(dep.attendance) || Number(dep.marks) || Number(dep.grades)) {
      throw Object.assign(new Error('Registration cannot be withdrawn after attendance or results exist'), { status: 409, code: 'REGISTRATION_HAS_DEPENDENCIES' });
    }
    await connection.execute(
      'DELETE FROM course_registration WHERE student_id=? AND course_id=? AND semester_id=?',
      [id, courseId, semesterId]
    );
    await connection.commit();
    res.json({ message: 'Course registration withdrawn successfully' });
  } catch (error) {
    await connection.rollback();
    if (error.status) return res.status(error.status).json({ message: error.message, code: error.code });
    console.error('Course withdrawal error:', error);
    res.status(500).json({ message: 'Unable to withdraw the course registration', code: 'WITHDRAWAL_FAILED' });
  } finally {
    connection.release();
  }
}));

router.get('/exam-schedule', asyncHandler(async (req, res) => {
  const id = await studentId(req.user.userId);
  if (!id) return res.status(404).json({ message: 'Student profile not found' });
  const [rows] = await pool.query(
    `SELECT e.course_id,e.semester_id,e.exam_type,e.total_marks,
            DATE_FORMAT(e.exam_date,'%Y-%m-%d') AS exam_date,
            c.code,c.title,sem.name AS semester
     FROM course_registration cr
     JOIN exams e ON e.course_id=cr.course_id AND e.semester_id=cr.semester_id
     JOIN courses c ON c.course_id=e.course_id
     JOIN semesters sem ON sem.semester_id=e.semester_id
     WHERE cr.student_id=? ORDER BY e.exam_date,e.course_id,e.exam_type`,
    [id]
  );
  res.json(rows);
}));

router.get('/lab-equipment', async (_req, res) => {
  try {
    res.json(await listLabEquipment());
  } catch (error) {
    console.error('Get student lab equipment error:', error);
    res.status(500).json({ message: 'Unable to load lab equipment inventory' });
  }
});

router.get('/profile', asyncHandler(async (req, res) => {
  const id = await studentId(req.user.userId);
  if (!id) return res.status(404).json({ message: 'Student profile not found' });
  const [rows] = await pool.query(`SELECT s.student_id,s.student_id_no,s.admission_date,u.name,u.email,u.phone,u.status,
    b.batch_id,b.name AS batch,b.year,p.program_id,p.name AS program,p.duration_year,d.dept_id,d.name AS department
    FROM students s JOIN users u ON u.user_id=s.user_id JOIN batches b ON b.batch_id=s.batch_id
    JOIN programs p ON p.program_id=b.program_id JOIN departments d ON d.dept_id=p.dept_id WHERE s.student_id=?`, [id]);
  res.json(rows[0]);
}));

router.get('/courses', asyncHandler(async (req, res) => {
  const id = await studentId(req.user.userId);
  const [rows] = await pool.query(`SELECT cr.status,cr.reg_date,c.course_id,c.code,c.title,c.credit,sem.semester_id,sem.name AS semester
    FROM course_registration cr JOIN courses c ON c.course_id=cr.course_id JOIN semesters sem ON sem.semester_id=cr.semester_id
    WHERE cr.student_id=? ORDER BY sem.start_date DESC,c.code`, [id]);
  res.json(rows);
}));

router.get('/schedule', asyncHandler(async (req, res) => {
  const id = await studentId(req.user.userId);
  const [rows] = await pool.query(`SELECT c.code,c.title,sem.name AS semester,cs.start_time,cs.end_time,r.room_no
    FROM course_registration cr JOIN class_schedules cs ON cs.course_id=cr.course_id AND cs.semester_id=cr.semester_id
    JOIN courses c ON c.course_id=cs.course_id JOIN semesters sem ON sem.semester_id=cs.semester_id
    JOIN rooms r ON r.room_id=cs.room_id WHERE cr.student_id=? ORDER BY cs.start_time`, [id]);
  res.json(rows);
}));

router.get('/attendance', asyncHandler(async (req, res) => {
  const id = await studentId(req.user.userId);
  const [rows] = await pool.query(`SELECT c.code,c.title,DATE_FORMAT(a.date,'%Y-%m-%d') AS date,a.status,
    (SELECT COUNT(*) FROM attendance_logs x WHERE x.student_id=? AND x.course_id=a.course_id AND x.semester_id=a.semester_id) AS total_classes,
    (SELECT SUM(x.status='Present') FROM attendance_logs x WHERE x.student_id=? AND x.course_id=a.course_id AND x.semester_id=a.semester_id) AS present_classes
    FROM attendance_logs a JOIN courses c ON c.course_id=a.course_id WHERE a.student_id=? ORDER BY a.date DESC,c.code`, [id,id,id]);
  res.json(rows);
}));

router.get('/results', async (req, res) => {
  try {
    const id = await studentId(req.user.userId);
    if (!id) return res.status(404).json({ message: 'Student profile not found' });
    const [[results], [grades], [transcripts]] = await Promise.all([
      pool.query(`SELECT cr.course_id,cr.semester_id,c.code,c.title,c.credit,sem.name AS semester,
        e.exam_type,e.total_marks,m.obtained_marks,
        ROUND(m.obtained_marks*100/NULLIF(e.total_marks,0),2) AS percentage,
        g.grade_letter,g.grade_point
        FROM course_registration cr
        JOIN courses c ON c.course_id=cr.course_id
        JOIN semesters sem ON sem.semester_id=cr.semester_id
        LEFT JOIN exams e ON e.course_id=cr.course_id AND e.semester_id=cr.semester_id
        LEFT JOIN marks m ON m.course_id=e.course_id AND m.semester_id=e.semester_id
          AND m.exam_type=e.exam_type AND m.student_id=cr.student_id
        LEFT JOIN grades g ON g.student_id=cr.student_id AND g.course_id=cr.course_id AND g.semester_id=cr.semester_id
        WHERE cr.student_id=? ORDER BY sem.start_date DESC,c.code,e.exam_date,e.exam_type`, [id]),
      pool.query(`SELECT g.student_id,g.course_id,g.semester_id,g.grade_letter,g.grade_point,
        c.code,c.title,sem.name AS semester
        FROM grades g
        JOIN course_registration cr ON cr.student_id=g.student_id AND cr.course_id=g.course_id AND cr.semester_id=g.semester_id
        JOIN courses c ON c.course_id=g.course_id
        JOIN semesters sem ON sem.semester_id=g.semester_id
        WHERE g.student_id=? ORDER BY sem.start_date DESC,c.code`, [id]),
      pool.query(`SELECT t.student_id,t.semester_id,t.gpa,t.cgpa,
        DATE_FORMAT(t.generated_at,'%Y-%m-%d %H:%i:%s') AS generated_at,sem.name AS semester
        FROM transcripts t JOIN semesters sem ON sem.semester_id=t.semester_id
        WHERE t.student_id=? ORDER BY sem.start_date DESC`, [id])
    ]);
    res.json({ results, grades, transcripts });
  } catch (error) {
    console.error('Get student results error:', error);
    res.status(500).json({ message: 'Unable to load student results' });
  }
});

router.get(['/grades','/transcript'], asyncHandler(async (req, res) => {
  const id = await studentId(req.user.userId);
  const [grades] = await pool.query(`SELECT g.*,c.code,c.title,sem.name AS semester FROM grades g JOIN courses c ON c.course_id=g.course_id
    JOIN semesters sem ON sem.semester_id=g.semester_id
    JOIN course_registration cr ON cr.student_id=g.student_id AND cr.course_id=g.course_id AND cr.semester_id=g.semester_id
    WHERE g.student_id=? ORDER BY sem.start_date DESC,c.code`, [id]);
  const [transcripts] = await pool.query(`SELECT t.*,sem.name AS semester FROM transcripts t JOIN semesters sem ON sem.semester_id=t.semester_id
    WHERE t.student_id=? ORDER BY sem.start_date DESC`, [id]);
  res.json(req.path === '/grades' ? grades : { grades, transcripts });
}));

router.get('/finance', asyncHandler(async (req, res) => {
  const id = await studentId(req.user.userId);
  if (!id) return res.status(404).json({ message: 'Student profile not found' });
  const [[invoices], [payments], [fees]] = await Promise.all([
    pool.query(`SELECT i.invoice_id,DATE_FORMAT(i.issue_date,'%Y-%m-%d') AS issue_date,
      DATE_FORMAT(i.due_date,'%Y-%m-%d') AS due_date,i.total_amount,i.status,
      COALESCE((SELECT SUM(p.amount_paid) FROM payments p WHERE p.invoice_id=i.invoice_id),0) AS paid_amount,
      i.total_amount-COALESCE((SELECT SUM(p.amount_paid) FROM payments p WHERE p.invoice_id=i.invoice_id),0) AS outstanding_balance
      FROM invoices i WHERE i.student_id=? ORDER BY i.issue_date DESC,i.invoice_id DESC`, [id]),
    pool.query(`SELECT p.payment_id,p.invoice_id,p.amount_paid,
      DATE_FORMAT(p.payment_date,'%Y-%m-%d %H:%i:%s') AS payment_date,p.method
      FROM payments p JOIN invoices i ON i.invoice_id=p.invoice_id
      WHERE i.student_id=? ORDER BY p.payment_date DESC,p.payment_id DESC`, [id]),
    pool.query(`SELECT f.program_id,f.semester_id,f.fee_type,f.invoice_id,
      p.name AS program_name,sem.name AS semester_name,i.total_amount AS invoice_amount,i.status AS invoice_status
      FROM students st JOIN batches b ON b.batch_id=st.batch_id
      JOIN programs p ON p.program_id=b.program_id
      JOIN fees f ON f.program_id=p.program_id
      JOIN semesters sem ON sem.semester_id=f.semester_id AND sem.program_id=p.program_id
      JOIN invoices i ON i.invoice_id=f.invoice_id AND i.student_id=st.student_id
      WHERE st.student_id=? ORDER BY sem.start_date DESC,f.fee_type`, [id])
  ]);
  res.json({ invoices, payments, fees });
}));

router.get('/library', asyncHandler(async (req, res) => {
  const id = await studentId(req.user.userId);
  if (!id) return res.status(404).json({ message: 'Student profile not found' });
  const [loans] = await pool.query(`SELECT bl.book_loan_id,bl.book_id,
    DATE_FORMAT(bl.issue_date,'%Y-%m-%d') AS issue_date,
    DATE_FORMAT(bl.due_date,'%Y-%m-%d') AS due_date,
    DATE_FORMAT(bl.return_date,'%Y-%m-%d') AS return_date,bl.status,
    b.title,b.author,b.isbn,
    COALESCE((SELECT SUM(f.amount) FROM fines f WHERE f.book_loan_id=bl.book_loan_id),0) AS fine_amount,
    COALESCE((SELECT SUM(CASE WHEN f.is_paid=FALSE THEN f.amount ELSE 0 END) FROM fines f WHERE f.book_loan_id=bl.book_loan_id),0) AS unpaid_fine_amount,
    COALESCE((SELECT COUNT(*) FROM fines f WHERE f.book_loan_id=bl.book_loan_id),0) AS fine_count,
    (bl.return_date IS NULL AND bl.due_date<CURRENT_DATE) AS overdue
    FROM book_loan bl JOIN book b ON b.book_id=bl.book_id
    JOIN students st ON st.user_id=bl.user_id
    WHERE st.student_id=? ORDER BY bl.issue_date DESC,bl.book_loan_id DESC`, [id]);
  res.json(loans);
}));

router.get(['/hostel','/transport'], asyncHandler(async (req, res) => {
  const id = await studentId(req.user.userId);
  if (!id) return res.status(404).json({ message: 'Student profile not found' });
  if (req.path === '/hostel') {
    const [rows] = await pool.query(`SELECT ha.hostel_allocation_id,
      DATE_FORMAT(ha.allotment_date,'%Y-%m-%d') AS allotment_date,
      hr.hostel_room_id,hr.room_number,hr.capacity,hr.occupied,hr.capacity-hr.occupied AS available_vacancy
      FROM hostel_allocations ha
      JOIN hostel_rooms hr ON hr.hostel_room_id=ha.hostel_room_id WHERE ha.student_id=?`, [id]);
    return res.json(rows);
  }
  const [rows] = await pool.query(`SELECT ta.transport_allocation_id,ta.buss_id,ta.route_id,
    b.reg_number,b.capacity,b.driver_name,b.driver_phone,r.start_point,r.end_point,r.fare,
    (SELECT COUNT(*) FROM transport_allocations seats WHERE seats.buss_id=b.buss_id) AS allocated_students
    FROM transport_allocations ta JOIN buss b ON b.buss_id=ta.buss_id JOIN routes r ON r.route_id=ta.route_id
    WHERE ta.student_id=?`, [id]);
  res.json(rows);
}));

module.exports = router;
