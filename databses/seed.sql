INSERT INTO roles (name)
VALUES
('Admin'),
('Student'),
('Teacher'),
('Librarian'),
('Accountant');
SELECT * FROM roles;
INSERT INTO users
(role_id, name, email, password_hash, phone, status)
VALUES
(1, 'System Admin', 'admin@university.edu', 'hashed_admin_password', '01710000001', 'active'),
(2, 'Rahim Ahmed', 'rahim@university.edu', 'hashed_student_password', '01710000002', 'active'),
(3, 'Karim Hasan', 'karim@university.edu', 'hashed_teacher_password', '01710000003', 'active'),
(4, 'Library Admin', 'library@university.edu', 'hashed_library_password', '01710000004', 'active'),
(5, 'Finance Admin', 'finance@university.edu', 'hashed_finance_password', '01710000005', 'active');
SELECT
    u.user_id,
    u.name,
    u.email,
    r.name AS role_name,
    u.status
FROM users u
JOIN roles r
ON u.role_id = r.role_id;
INSERT INTO campuses (name, address)
VALUES
('Main Campus', 'Purbachal, Dhaka, Bangladesh'),
('City Campus', 'Dhaka, Bangladesh');
SELECT * FROM campuses;
INSERT INTO faculties (campus_id, name)
VALUES
(1, 'Faculty of Science and Engineering'),
(1, 'Faculty of Business Studies'),
(2, 'Faculty of Arts and Social Sciences');
SELECT
    f.faculty_id,
    f.name AS faculty_name,
    c.name AS campus_name
FROM faculties f
JOIN campuses c
ON f.campus_id = c.campus_id;
INSERT INTO departments (faculty_id, name, code)
VALUES
(1, 'Computer Science and Engineering', 'CSE'),
(1, 'Electrical and Electronic Engineering', 'EEE'),
(2, 'Business Administration', 'BBA'),
(3, 'English', 'ENG');
SELECT
    d.dept_id,
    d.name AS department_name,
    d.code,
    f.name AS faculty_name
FROM departments d
JOIN faculties f
ON d.faculty_id = f.faculty_id;
SELECT
    c.name AS campus,
    f.name AS faculty,
    d.name AS department,
    d.code AS department_code
FROM campuses c
JOIN faculties f
    ON c.campus_id = f.campus_id
JOIN departments d
    ON f.faculty_id = d.faculty_id
ORDER BY c.campus_id, f.faculty_id;
SELECT dept_id, name, code
FROM departments;
INSERT INTO programs (dept_id, duration_year, name)
VALUES
(1, 4, 'BSc in CSE'),
(2, 4, 'BSc in EEE'),
(3, 4, 'BBA'),
(4, 4, 'BA in English');
SELECT
    p.program_id,
    p.name AS program_name,
    p.duration_year,
    d.name AS department_name
FROM programs p
JOIN departments d
ON p.dept_id = d.dept_id;
INSERT INTO batches (program_id, year, name)
VALUES
(1, 2025, 'CSE Batch 251'),
(1, 2026, 'CSE Batch 261'),
(2, 2025, 'EEE Batch 251'),
(3, 2025, 'BBA Batch 251'),
(4, 2025, 'English Batch 251');
SELECT
    b.batch_id,
    b.name AS batch_name,
    b.year,
    p.name AS program_name
FROM batches b
JOIN programs p
ON b.program_id = p.program_id;
INSERT INTO semesters
(program_id, name, start_date, end_date)
VALUES
(1, 'Fall 2026', '2026-09-01', '2026-12-31'),
(1, 'Spring 2027', '2027-01-01', '2027-04-30'),
(2, 'Fall 2026', '2026-09-01', '2026-12-31'),
(3, 'Fall 2026', '2026-09-01', '2026-12-31'),
(4, 'Fall 2026', '2026-09-01', '2026-12-31');
SELECT
    s.semester_id,
    s.name AS semester_name,
    s.start_date,
    s.end_date,
    p.name AS program_name
FROM semesters s
JOIN programs p
ON s.program_id = p.program_id;

SELECT
    d.name AS department,
    p.name AS program,
    b.name AS batch,
    s.name AS semester
FROM departments d
JOIN programs p
    ON d.dept_id = p.dept_id
JOIN batches b
    ON p.program_id = b.program_id
JOIN semesters s
    ON p.program_id = s.program_id
ORDER BY d.dept_id, p.program_id;
SELECT
    user_id,
    name,
    email
FROM users;
INSERT INTO teachers
(user_id, dept_id, designation, joining_date)
SELECT
    u.user_id,
    d.dept_id,
    'Assistant Professor',
    '2024-01-15'
FROM users u
JOIN departments d
    ON d.code = 'CSE'
WHERE u.email = 'karim@university.edu';
INSERT INTO students
(user_id, student_id_no, batch_id, admission_date)
SELECT
    u.user_id,
    'GUB-CSE-251-001',
    b.batch_id,
    '2025-09-01'
FROM users u
JOIN batches b
    ON b.name = 'CSE Batch 251'
WHERE u.email = 'rahim@university.edu';
SELECT
    t.teacher_id,
    u.name AS teacher_name,
    u.email,
    d.name AS department,
    t.designation,
    t.joining_date
FROM teachers t
JOIN users u
    ON t.user_id = u.user_id
JOIN departments d
    ON t.dept_id = d.dept_id;
SELECT
    s.student_id,
    s.student_id_no,
    u.name AS student_name,
    p.name AS program,
    b.name AS batch,
    s.admission_date
FROM students s
JOIN users u
    ON s.user_id = u.user_id
JOIN batches b
    ON s.batch_id = b.batch_id
JOIN programs p
    ON b.program_id = p.program_id;
INSERT INTO courses (dept_id, code, title, credit)
SELECT d.dept_id, x.code, x.title, x.credit
FROM departments d
JOIN (
    SELECT 'CSE' AS dept_code, 'CSE101' AS code,
           'Structured Programming' AS title, 3.0 AS credit
    UNION ALL
    SELECT 'CSE', 'CSE102', 'Discrete Mathematics', 3.0
    UNION ALL
    SELECT 'CSE', 'CSE201', 'Object Oriented Programming', 3.0
    UNION ALL
    SELECT 'CSE', 'CSE210', 'Database Systems', 3.0
    UNION ALL
    SELECT 'EEE', 'EEE101', 'Basic Electrical Engineering', 3.0
    UNION ALL
    SELECT 'BBA', 'BBA101', 'Principles of Management', 3.0
    UNION ALL
    SELECT 'ENG', 'ENG101', 'Introduction to English Literature', 3.0
) AS x
ON d.code = x.dept_code;
SELECT
    c.course_id,
    c.code,
    c.title,
    c.credit,
    d.name AS department
FROM courses c
JOIN departments d ON c.dept_id = d.dept_id;

INSERT INTO curricula (program_id, course_id, semester_id)
SELECT
    p.program_id,
    c.course_id,
    s.semester_id
FROM programs p
JOIN courses c ON c.dept_id = p.dept_id
JOIN semesters s ON s.program_id = p.program_id
WHERE
    s.name = 'Fall 2026'
    AND (
        (p.name = 'BSc in CSE'
         AND c.code IN ('CSE101', 'CSE102', 'CSE201', 'CSE210'))

        OR

        (p.name = 'BSc in EEE'
         AND c.code = 'EEE101')

        OR

        (p.name = 'BBA'
         AND c.code = 'BBA101')

        OR

        (p.name = 'BA in English'
         AND c.code = 'ENG101')
    );
SELECT
    p.name AS program,
    s.name AS semester,
    c.code,
    c.title
FROM curricula cr
JOIN programs p ON cr.program_id = p.program_id
JOIN courses c ON cr.course_id = c.course_id
JOIN semesters s ON cr.semester_id = s.semester_id
ORDER BY p.name, c.code;

INSERT INTO sections (course_id, semester_id, capacity)
SELECT DISTINCT
    cr.course_id,
    cr.semester_id,
    40
FROM curricula cr
JOIN semesters s ON cr.semester_id = s.semester_id
WHERE s.name = 'Fall 2026';
SELECT
    c.code,
    c.title,
    s.name AS semester,
    sec.capacity
FROM sections sec
JOIN courses c ON sec.course_id = c.course_id
JOIN semesters s ON sec.semester_id = s.semester_id;

SELECT
    s.student_id,
    s.student_id_no,
    u.name AS student_name,
    b.name AS batch_name,
    p.name AS program_name
FROM students s
JOIN users u ON s.user_id = u.user_id
JOIN batches b ON s.batch_id = b.batch_id
JOIN programs p ON b.program_id = p.program_id;

INSERT INTO course_registration
    (student_id, course_id, semester_id, status, reg_date)
SELECT
    st.student_id,
    cr.course_id,
    cr.semester_id,
    'Registered',
    CURDATE()
FROM students st
JOIN batches b ON st.batch_id = b.batch_id
JOIN programs p ON b.program_id = p.program_id
JOIN curricula cr ON cr.program_id = p.program_id
JOIN semesters sem ON cr.semester_id = sem.semester_id
WHERE
    b.name = 'CSE Batch 251'
    AND sem.name = 'Fall 2026';
SELECT
    st.student_id_no,
    u.name AS student_name,
    c.code AS course_code,
    c.title AS course_title,
    sem.name AS semester,
    cr.status,
    cr.reg_date
FROM course_registration cr
JOIN students st ON cr.student_id = st.student_id
JOIN users u ON st.user_id = u.user_id
JOIN courses c ON cr.course_id = c.course_id
JOIN semesters sem ON cr.semester_id = sem.semester_id;
SELECT
    st.student_id_no,
    COUNT(*) AS total_registered_courses
FROM course_registration cr
JOIN students st ON cr.student_id = st.student_id
GROUP BY st.student_id;
INSERT INTO rooms (room_no, capacity)
VALUES
('B201', 40),
('B202', 40),
('B203', 50),
('B204', 50),
('C301', 60);

INSERT INTO class_schedules
    (course_id, semester_id, start_time, end_time, room_id)
SELECT
    c.course_id,
    s.semester_id,
    x.start_time,
    x.end_time,
    r.room_id
FROM (
    SELECT 'CSE101' AS course_code,
           '09:00:00' AS start_time,
           '10:30:00' AS end_time,
           'B201' AS room_no
    UNION ALL
    SELECT 'CSE102', '10:30:00', '12:00:00', 'B202'
    UNION ALL
    SELECT 'CSE201', '12:00:00', '13:30:00', 'B203'
    UNION ALL
    SELECT 'CSE210', '14:00:00', '15:30:00', 'B204'
) x
JOIN courses c ON c.code = x.course_code
JOIN semesters s ON s.name = 'Fall 2026'
JOIN sections sec
    ON sec.course_id = c.course_id
    AND sec.semester_id = s.semester_id
JOIN rooms r ON r.room_no = x.room_no;

SELECT
    c.code,
    c.title,
    sem.name AS semester,
    cs.start_time,
    cs.end_time,
    r.room_no,
    r.capacity
FROM class_schedules cs
JOIN courses c ON cs.course_id = c.course_id
JOIN semesters sem ON cs.semester_id = sem.semester_id
JOIN rooms r ON cs.room_id = r.room_id
ORDER BY cs.start_time;

SELECT
    st.student_id,
    st.student_id_no,
    c.course_id,
    c.code,
    c.title,
    cr.semester_id
FROM course_registration cr
JOIN students st ON cr.student_id = st.student_id
JOIN courses c ON cr.course_id = c.course_id;

INSERT INTO attendance_logs
    (student_id, course_id, semester_id, date, status)
SELECT
    cr.student_id,
    cr.course_id,
    cr.semester_id,
    '2026-12-14',
    'Present'
FROM course_registration cr
JOIN courses c ON cr.course_id = c.course_id
WHERE c.code IN ('CSE101', 'CSE102', 'CSE201', 'CSE210');

SELECT
    st.student_id_no,
    u.name AS student_name,
    c.code,
    c.title,
    a.date,
    a.status
FROM attendance_logs a
JOIN students st ON a.student_id = st.student_id
JOIN users u ON st.user_id = u.user_id
JOIN courses c ON a.course_id = c.course_id
ORDER BY a.date, c.code;

SELECT
    st.student_id_no,
    c.code,
    COUNT(*) AS total_classes,
    SUM(a.status = 'Present') AS present_classes,
    ROUND(
        SUM(a.status = 'Present') * 100.0 / COUNT(*),
        2
    ) AS attendance_percentage
FROM attendance_logs a
JOIN students st ON a.student_id = st.student_id
JOIN courses c ON a.course_id = c.course_id
GROUP BY st.student_id, c.course_id;

INSERT INTO exams
    (course_id, semester_id, exam_type, total_marks, exam_date)
SELECT
    c.course_id,
    s.semester_id,
    x.exam_type,
    x.total_marks,
    x.exam_date
FROM courses c
JOIN semesters s ON s.program_id = (
    SELECT program_id
    FROM programs
    WHERE name = 'BSc in CSE'
)
JOIN sections sec
    ON sec.course_id = c.course_id
    AND sec.semester_id = s.semester_id
JOIN (
    SELECT 'Midterm' AS exam_type, 30 AS total_marks,
           '2026-10-20' AS exam_date
    UNION ALL
    SELECT 'Final', 50, '2026-12-20'
    UNION ALL
    SELECT 'Quiz', 20, '2026-12-10'
) x
WHERE c.code IN ('CSE101', 'CSE102', 'CSE201', 'CSE210')
  AND s.name = 'Fall 2026';

SELECT
    c.code,
    c.title,
    e.exam_type,
    e.total_marks,
    e.exam_date
FROM exams e
JOIN courses c ON e.course_id = c.course_id
JOIN semesters s ON e.semester_id = s.semester_id
ORDER BY c.code, e.exam_date;

INSERT INTO marks
    (course_id, semester_id, exam_type, student_id, obtained_marks)
SELECT
    cr.course_id,
    cr.semester_id,
    'Midterm',
    cr.student_id,
    CASE c.code
        WHEN 'CSE101' THEN 25
        WHEN 'CSE102' THEN 22
        WHEN 'CSE201' THEN 27
        WHEN 'CSE210' THEN 24
    END
FROM course_registration cr
JOIN courses c ON cr.course_id = c.course_id
WHERE c.code IN ('CSE101', 'CSE102', 'CSE201', 'CSE210');

SELECT
    st.student_id_no,
    u.name AS student_name,
    c.code,
    e.exam_type,
    e.total_marks,
    m.obtained_marks
FROM marks m
JOIN students st ON m.student_id = st.student_id
JOIN users u ON st.user_id = u.user_id
JOIN courses c ON m.course_id = c.course_id
JOIN exams e
    ON m.course_id = e.course_id
    AND m.semester_id = e.semester_id
    AND m.exam_type = e.exam_type
ORDER BY c.code;

SELECT
    st.student_id_no,
    c.code,
    m.obtained_marks,
    e.total_marks,
    ROUND(m.obtained_marks * 100.0 / e.total_marks, 2)
        AS percentage,
    CASE
        WHEN m.obtained_marks * 100.0 / e.total_marks >= 80 THEN 'A+'
        WHEN m.obtained_marks * 100.0 / e.total_marks >= 75 THEN 'A'
        WHEN m.obtained_marks * 100.0 / e.total_marks >= 70 THEN 'A-'
        WHEN m.obtained_marks * 100.0 / e.total_marks >= 65 THEN 'B+'
        WHEN m.obtained_marks * 100.0 / e.total_marks >= 60 THEN 'B'
        WHEN m.obtained_marks * 100.0 / e.total_marks >= 55 THEN 'B-'
        WHEN m.obtained_marks * 100.0 / e.total_marks >= 50 THEN 'C+'
        WHEN m.obtained_marks * 100.0 / e.total_marks >= 45 THEN 'C'
        WHEN m.obtained_marks * 100.0 / e.total_marks >= 40 THEN 'D'
        ELSE 'F'
    END AS grade
FROM marks m
JOIN students st ON m.student_id = st.student_id
JOIN courses c ON m.course_id = c.course_id
JOIN exams e
    ON m.course_id = e.course_id
    AND m.semester_id = e.semester_id
    AND m.exam_type = e.exam_type;

INSERT INTO marks
    (course_id, semester_id, exam_type, student_id, obtained_marks)
SELECT
    cr.course_id,
    cr.semester_id,
    'Quiz',
    cr.student_id,
    CASE c.code
        WHEN 'CSE101' THEN 17
        WHEN 'CSE102' THEN 16
        WHEN 'CSE201' THEN 18
        WHEN 'CSE210' THEN 15
    END
FROM course_registration cr
JOIN courses c ON cr.course_id = c.course_id
WHERE c.code IN ('CSE101', 'CSE102', 'CSE201', 'CSE210');

INSERT INTO marks
    (course_id, semester_id, exam_type, student_id, obtained_marks)
SELECT
    cr.course_id,
    cr.semester_id,
    'Final',
    cr.student_id,
    CASE c.code
        WHEN 'CSE101' THEN 42
        WHEN 'CSE102' THEN 40
        WHEN 'CSE201' THEN 45
        WHEN 'CSE210' THEN 38
    END
FROM course_registration cr
JOIN courses c ON cr.course_id = c.course_id
WHERE c.code IN ('CSE101', 'CSE102', 'CSE201', 'CSE210');

SELECT
    st.student_id_no,
    c.code,
    SUM(m.obtained_marks) AS total_obtained,
    SUM(e.total_marks) AS total_marks,
    ROUND(
        SUM(m.obtained_marks) * 100.0 / SUM(e.total_marks),
        2
    ) AS percentage
FROM marks m
JOIN students st ON m.student_id = st.student_id
JOIN courses c ON m.course_id = c.course_id
JOIN exams e
    ON m.course_id = e.course_id
    AND m.semester_id = e.semester_id
    AND m.exam_type = e.exam_type
GROUP BY st.student_id, c.course_id, st.student_id_no;

INSERT INTO grades
    (student_id, course_id, semester_id, grade_letter, grade_point)
SELECT
    result.student_id,
    result.course_id,
    result.semester_id,
    CASE
        WHEN result.percentage >= 80 THEN 'A+'
        WHEN result.percentage >= 75 THEN 'A'
        WHEN result.percentage >= 70 THEN 'A-'
        WHEN result.percentage >= 65 THEN 'B+'
        WHEN result.percentage >= 60 THEN 'B'
        WHEN result.percentage >= 55 THEN 'B-'
        WHEN result.percentage >= 50 THEN 'C+'
        WHEN result.percentage >= 45 THEN 'C'
        WHEN result.percentage >= 40 THEN 'D'
        ELSE 'F'
    END,
    CASE
        WHEN result.percentage >= 80 THEN 4.00
        WHEN result.percentage >= 75 THEN 3.75
        WHEN result.percentage >= 70 THEN 3.50
        WHEN result.percentage >= 65 THEN 3.25
        WHEN result.percentage >= 60 THEN 3.00
        WHEN result.percentage >= 55 THEN 2.75
        WHEN result.percentage >= 50 THEN 2.50
        WHEN result.percentage >= 45 THEN 2.25
        WHEN result.percentage >= 40 THEN 2.00
        ELSE 0.00
    END
FROM (
    SELECT
        m.student_id,
        m.course_id,
        m.semester_id,
        SUM(m.obtained_marks) * 100.0 /
            SUM(e.total_marks) AS percentage
    FROM marks m
    JOIN exams e
        ON m.course_id = e.course_id
        AND m.semester_id = e.semester_id
        AND m.exam_type = e.exam_type
    GROUP BY
        m.student_id,
        m.course_id,
        m.semester_id
) AS result;

SELECT
    st.student_id_no,
    c.code,
    c.title,
    g.grade_letter,
    g.grade_point
FROM grades g
JOIN students st ON g.student_id = st.student_id
JOIN courses c ON g.course_id = c.course_id
ORDER BY c.code;

INSERT INTO transcripts
    (student_id, semester_id, gpa, cgpa, generated_at)
SELECT
    student_id,
    semester_id,
    ROUND(AVG(grade_point), 2),
    ROUND(AVG(grade_point), 2),
    NOW()
FROM grades
GROUP BY student_id, semester_id;

SELECT
    st.student_id_no,
    u.name AS student_name,
    sem.name AS semester,
    t.gpa,
    t.cgpa,
    t.generated_at
FROM transcripts t
JOIN students st ON t.student_id = st.student_id
JOIN users u ON st.user_id = u.user_id
JOIN semesters sem ON t.semester_id = sem.semester_id;

INSERT INTO invoices
    (student_id, issue_date, due_date, total_amount, status)
SELECT
    s.student_id,
    '2026-12-14',
    '2026-12-31',
    47000,
    'Unpaid'
FROM students s
JOIN batches b ON s.batch_id = b.batch_id
WHERE b.name = 'CSE Batch 251';
SELECT
    i.invoice_id,
    s.student_id_no,
    u.name AS student_name,
    i.issue_date,
    i.due_date,
    i.total_amount,
    i.status
FROM invoices i
JOIN students s ON i.student_id = s.student_id
JOIN users u ON s.user_id = u.user_id;

INSERT INTO payments
    (invoice_id, amount_paid, payment_date, method)
SELECT
    invoice_id,
    20000,
    CURDATE(),
    'Bank'
FROM invoices
WHERE total_amount = 47000
  AND status = 'Unpaid';

SELECT
    p.payment_id,
    s.student_id_no,
    u.name AS student_name,
    i.invoice_id,
    p.amount_paid,
    p.payment_date,
    p.method
FROM payments p
JOIN invoices i ON p.invoice_id = i.invoice_id
JOIN students s ON i.student_id = s.student_id
JOIN users u ON s.user_id = u.user_id;

SELECT
    i.invoice_id,
    s.student_id_no,
    u.name AS student_name,
    i.total_amount,
    COALESCE(SUM(p.amount_paid), 0) AS paid_amount,
    i.total_amount - COALESCE(SUM(p.amount_paid), 0)
        AS outstanding_balance
FROM invoices i
JOIN students s ON i.student_id = s.student_id
JOIN users u ON s.user_id = u.user_id
LEFT JOIN payments p ON i.invoice_id = p.invoice_id
GROUP BY
    i.invoice_id,
    s.student_id_no,
    u.name,
    i.total_amount;

SELECT
    s.student_id_no,
    u.name AS student_name,
    SUM(i.total_amount) AS total_invoice,
    COALESCE(SUM(p.amount_paid), 0) AS total_paid,
    SUM(i.total_amount) - COALESCE(SUM(p.amount_paid), 0)
        AS total_due
FROM invoices i
JOIN students s ON i.student_id = s.student_id
JOIN users u ON s.user_id = u.user_id
LEFT JOIN payments p ON i.invoice_id = p.invoice_id
GROUP BY s.student_id, s.student_id_no, u.name;

INSERT INTO book
    (title, author, isbn, category, total_copies, available_copies)
VALUES
('Database System Concepts', 'Abraham Silberschatz',
 '9780073523323', 'Database', 10, 10),

('Introduction to Algorithms', 'Thomas H. Cormen',
 '9780262046305', 'Algorithms', 8, 8),

('Clean Code', 'Robert C. Martin',
 '9780132350884', 'Programming', 5, 5),

('Computer Networks', 'Andrew S. Tanenbaum',
 '9780132126953', 'Networking', 7, 7),

('Artificial Intelligence: A Modern Approach', 'Stuart Russell',
 '9780134610993', 'Artificial Intelligence', 6, 6);

SELECT * FROM book;

INSERT INTO book_loan
    (book_id, user_id, issue_date, due_date, return_date, status)
SELECT
    b.book_id,
    u.user_id,
    CURDATE(),
    DATE_ADD(CURDATE(), INTERVAL 7 DAY),
    NULL,
    'Issued'
FROM book b
JOIN users u ON u.email = 'rahim@university.edu'
WHERE b.isbn = '9780073523323';

UPDATE book
SET available_copies = available_copies - 1
WHERE isbn = '9780073523323'
  AND available_copies > 0;

SELECT
    bl.book_loan_id,
    u.name AS student_name,
    b.title,
    bl.issue_date,
    bl.due_date,
    bl.return_date,
    bl.status
FROM book_loan bl
JOIN users u ON bl.user_id = u.user_id
JOIN book b ON bl.book_id = b.book_id;

INSERT INTO fines (book_loan_id, amount, is_paid)
SELECT
    book_loan_id,
    DATEDIFF(CURDATE(), due_date) * 10,
    FALSE
FROM book_loan
WHERE status = 'Issued'
  AND due_date < CURDATE();

UPDATE book_loan
SET
    return_date = CURDATE(),
    status = 'Returned'
WHERE book_loan_id = 1;

UPDATE book
SET available_copies = available_copies + 1
WHERE book_id = (
    SELECT book_id
    FROM book_loan
    WHERE book_loan_id = 1
);

SELECT
    u.name AS user_name,
    b.title,
    bl.issue_date,
    bl.due_date,
    bl.return_date,
    bl.status,
    COALESCE(f.amount, 0) AS fine_amount,
    f.is_paid
FROM book_loan bl
JOIN users u ON bl.user_id = u.user_id
JOIN book b ON bl.book_id = b.book_id
LEFT JOIN fines f ON bl.book_loan_id = f.book_loan_id;

INSERT INTO hostel_rooms
    (room_number, capacity, occupied)
VALUES
('H101', 2, 0),
('H102', 2, 0),
('H103', 3, 0),
('H104', 3, 0),
('H201', 4, 0);

SELECT * FROM hostel_rooms;

INSERT INTO hostel_allocations
    (student_id, hostel_room_id, allotment_date)
SELECT
    s.student_id,
    h.hostel_room_id,
    CURDATE()
FROM students s
JOIN users u ON s.user_id = u.user_id
JOIN hostel_rooms h ON h.room_number = 'H101'
WHERE u.email = 'rahim@university.edu'
  AND h.occupied < h.capacity;

UPDATE hostel_rooms
SET occupied = occupied + 1
WHERE room_number = 'H101'
  AND occupied < capacity;

SELECT
    s.student_id_no,
    u.name AS student_name,
    h.room_number,
    h.capacity,
    h.occupied,
    ha.allotment_date
FROM hostel_allocations ha
JOIN students s ON ha.student_id = s.student_id
JOIN users u ON s.user_id = u.user_id
JOIN hostel_rooms h ON ha.hostel_room_id = h.hostel_room_id;

SELECT
    room_number,
    capacity,
    occupied,
    capacity - occupied AS available_seats
FROM hostel_rooms
WHERE occupied < capacity;

SELECT
    room_number,
    capacity,
    occupied,
    ROUND(occupied * 100.0 / capacity, 2) AS occupancy_percentage
FROM hostel_rooms;

INSERT INTO buss
    (reg_number, capacity, driver_name, driver_phone)
VALUES
('DHAKA-METRO-BA-1101', 40, 'Abdul Karim', '01711111111'),
('DHAKA-METRO-BA-1102', 40, 'Rahim Uddin', '01722222222'),
('DHAKA-METRO-BA-1103', 50, 'Hasan Ali', '01733333333');

SELECT * FROM buss;

INSERT INTO routes
    (start_point, end_point, fare)
VALUES
('Uttara', 'Green University', 50),
('Mirpur', 'Green University', 60),
('Narayanganj', 'Green University', 80),
('Badda', 'Green University', 40);

SELECT * FROM routes;

INSERT INTO transport_allocations
    (student_id, buss_id, route_id)
SELECT
    s.student_id,
    b.buss_id,
    r.route_id
FROM students s
JOIN users u ON s.user_id = u.user_id
JOIN buss b ON b.reg_number = 'DHAKA-METRO-BA-1101'
JOIN routes r
    ON r.start_point = 'Uttara'
    AND r.end_point = 'Green University'
WHERE u.email = 'rahim@university.edu';

SELECT
    s.student_id_no,
    u.name AS student_name,
    b.reg_number,
    b.driver_name,
    r.start_point,
    r.end_point,
    r.fare
FROM transport_allocations ta
JOIN students s ON ta.student_id = s.student_id
JOIN users u ON s.user_id = u.user_id
JOIN buss b ON ta.buss_id = b.buss_id
JOIN routes r ON ta.route_id = r.route_id;

SELECT
    b.reg_number,
    b.capacity,
    COUNT(ta.student_id) AS allocated_students,
    b.capacity - COUNT(ta.student_id) AS available_seats
FROM buss b
LEFT JOIN transport_allocations ta
    ON b.buss_id = ta.buss_id
GROUP BY b.buss_id, b.reg_number, b.capacity;

SELECT
    r.start_point,
    r.end_point,
    COUNT(ta.student_id) AS total_students,
    r.fare
FROM routes r
LEFT JOIN transport_allocations ta
    ON r.route_id = ta.route_id
GROUP BY r.route_id, r.start_point, r.end_point, r.fare;

INSERT INTO lab_equipments
    (name, total_qty, available_qty, `condition`)
VALUES
('Desktop Computer', 40, 35, 'Good'),
('Arduino Uno', 20, 15, 'Good'),
('Digital Multimeter', 15, 12, 'Good'),
('Oscilloscope', 10, 8, 'Good'),
('Projector', 5, 4, 'Good'),
('Network Switch', 8, 6, 'Good'),
('Breadboard', 30, 25, 'Good');

SELECT
    lab_equipment,
    name,
    total_qty,
    available_qty,
    `condition`
FROM lab_equipments;

SELECT
    name,
    total_qty,
    available_qty,
    total_qty - available_qty AS used_qty
FROM lab_equipments;


SELECT
    name,
    total_qty,
    available_qty,
    ROUND(
        (total_qty - available_qty) * 100.0 / total_qty,
        2
    ) AS usage_percentage
FROM lab_equipments
WHERE total_qty > 0;

UPDATE lab_equipments
SET available_qty = available_qty - 1
WHERE name = 'Arduino Uno'
  AND available_qty > 0;

UPDATE lab_equipments
SET available_qty = available_qty + 1
WHERE name = 'Arduino Uno'
  AND available_qty < total_qty;

SELECT
    s.student_id,
    s.student_id_no,
    u.name AS student_name,
    u.email,
    u.phone,
    b.name AS batch,
    p.name AS program,
    d.name AS department,
    s.admission_date
FROM students s
JOIN users u ON s.user_id = u.user_id
JOIN batches b ON s.batch_id = b.batch_id
JOIN programs p ON b.program_id = p.program_id
JOIN departments d ON p.dept_id = d.dept_id;

SELECT
    t.teacher_id,
    u.name AS teacher_name,
    u.email,
    d.name AS department,
    t.designation,
    t.joining_date
FROM teachers t
JOIN users u ON t.user_id = u.user_id
JOIN departments d ON t.dept_id = d.dept_id;

SELECT
    d.name AS department,
    COUNT(s.student_id) AS total_students
FROM departments d
JOIN programs p ON d.dept_id = p.dept_id
JOIN batches b ON p.program_id = b.program_id
LEFT JOIN students s ON b.batch_id = s.batch_id
GROUP BY d.dept_id, d.name;

SELECT
    s.student_id_no,
    u.name AS student_name,
    c.code,
    c.title,
    sem.name AS semester,
    cr.status,
    cr.reg_date
FROM course_registration cr
JOIN students s ON cr.student_id = s.student_id
JOIN users u ON s.user_id = u.user_id
JOIN courses c ON cr.course_id = c.course_id
JOIN semesters sem ON cr.semester_id = sem.semester_id
ORDER BY s.student_id_no, c.code;

SELECT
    s.student_id_no,
    u.name AS student_name,
    c.code,
    COUNT(*) AS total_classes,
    SUM(a.status = 'Present') AS present_classes,
    SUM(a.status = 'Absent') AS absent_classes,
    ROUND(
        SUM(a.status = 'Present') * 100.0 / COUNT(*),
        2
    ) AS attendance_percentage
FROM attendance_logs a
JOIN students s ON a.student_id = s.student_id
JOIN users u ON s.user_id = u.user_id
JOIN courses c ON a.course_id = c.course_id
GROUP BY s.student_id, c.course_id;

SELECT
    s.student_id_no,
    u.name AS student_name,
    c.code,
    c.title,
    g.grade_letter,
    g.grade_point,
    sem.name AS semester
FROM grades g
JOIN students s ON g.student_id = s.student_id
JOIN users u ON s.user_id = u.user_id
JOIN courses c ON g.course_id = c.course_id
JOIN semesters sem ON g.semester_id = sem.semester_id
ORDER BY s.student_id_no, c.code;

SELECT
    s.student_id_no,
    u.name AS student_name,
    SUM(i.total_amount) AS total_invoice,
    COALESCE(SUM(p.amount_paid), 0) AS total_paid,
    SUM(i.total_amount) - COALESCE(SUM(p.amount_paid), 0)
        AS outstanding_balance
FROM invoices i
JOIN students s ON i.student_id = s.student_id
JOIN users u ON s.user_id = u.user_id
LEFT JOIN payments p ON i.invoice_id = p.invoice_id
GROUP BY s.student_id, s.student_id_no, u.name;

SELECT
    u.name AS student_name,
    b.title AS book_title,
    bl.issue_date,
    bl.due_date,
    bl.return_date,
    bl.status,
    COALESCE(f.amount, 0) AS fine_amount,
    f.is_paid
FROM book_loan bl
JOIN users u ON bl.user_id = u.user_id
JOIN book b ON bl.book_id = b.book_id
LEFT JOIN fines f ON bl.book_loan_id = f.book_loan_id;

SELECT
    (SELECT COUNT(*) FROM students) AS total_students,
    (SELECT COUNT(*) FROM teachers) AS total_teachers,
    (SELECT COUNT(*) FROM departments) AS total_departments,
    (SELECT COUNT(*) FROM courses) AS total_courses,
    (SELECT COUNT(*) FROM rooms) AS total_rooms,
    (SELECT COUNT(*) FROM book) AS total_books,
    (SELECT COUNT(*) FROM hostel_allocations) AS hostel_allocations,
    (SELECT COUNT(*) FROM transport_allocations) AS transport_allocations;







    




CREATE VIEW student_information AS
SELECT
    s.student_id,
    s.student_id_no,
    u.name AS student_name,
    u.email,
    u.phone,
    b.name AS batch,
    p.name AS program,
    d.name AS department,
    s.admission_date
FROM students s
JOIN users u ON s.user_id = u.user_id
JOIN batches b ON s.batch_id = b.batch_id
JOIN programs p ON b.program_id = p.program_id
JOIN departments d ON p.dept_id = d.dept_id;

SELECT * FROM student_information;





CREATE VIEW teacher_information AS
SELECT
    t.teacher_id,
    u.name AS teacher_name,
    u.email,
    d.name AS department,
    t.designation,
    t.joining_date
FROM teachers t
JOIN users u ON t.user_id = u.user_id
JOIN departments d ON t.dept_id = d.dept_id;





SELECT * FROM teacher_information;






CREATE VIEW course_registration_report AS
SELECT
    s.student_id_no,
    u.name AS student_name,
    c.code AS course_code,
    c.title AS course_title,
    sem.name AS semester,
    cr.status,
    cr.reg_date
FROM course_registration cr
JOIN students s ON cr.student_id = s.student_id
JOIN users u ON s.user_id = u.user_id
JOIN courses c ON cr.course_id = c.course_id
JOIN semesters sem ON cr.semester_id = sem.semester_id;





SELECT * FROM course_registration_report;



CREATE VIEW student_result_report AS
SELECT
    s.student_id_no,
    u.name AS student_name,
    c.code,
    c.title,
    g.grade_letter,
    g.grade_point,
    sem.name AS semester
FROM grades g
JOIN students s ON g.student_id = s.student_id
JOIN users u ON s.user_id = u.user_id
JOIN courses c ON g.course_id = c.course_id
JOIN semesters sem ON g.semester_id = sem.semester_id;



SELECT * FROM student_result_report;



CREATE VIEW student_financial_report AS
SELECT
    i.invoice_id,
    s.student_id_no,
    u.name AS student_name,
    i.total_amount,
    COALESCE(SUM(p.amount_paid), 0) AS paid_amount,
    i.total_amount - COALESCE(SUM(p.amount_paid), 0)
        AS outstanding_balance
FROM invoices i
JOIN students s ON i.student_id = s.student_id
JOIN users u ON s.user_id = u.user_id
LEFT JOIN payments p ON i.invoice_id = p.invoice_id
GROUP BY
    i.invoice_id,
    s.student_id_no,
    u.name,
    i.total_amount;

SELECT * FROM student_financial_report;



CREATE VIEW library_report AS
SELECT
    bl.book_loan_id,
    u.name AS student_name,
    b.title AS book_title,
    bl.issue_date,
    bl.due_date,
    bl.return_date,
    bl.status,
    COALESCE(f.amount, 0) AS fine_amount,
    f.is_paid
FROM book_loan bl
JOIN users u ON bl.user_id = u.user_id
JOIN book b ON bl.book_id = b.book_id
LEFT JOIN fines f ON bl.book_loan_id = f.book_loan_id;



SELECT * FROM library_report;




SHOW FULL TABLES
WHERE Table_type = 'VIEW';




SHOW CREATE VIEW student_information;


SELECT
    s.student_id,
    s.student_id_no,
    u.name AS student_name,
    u.email,
    b.name AS batch_name
FROM students s
JOIN users u ON s.user_id = u.user_id
JOIN batches b ON s.batch_id = b.batch_id;



SELECT
    d.name AS department_name,
    COUNT(s.student_id) AS total_students
FROM departments d
JOIN programs p ON d.dept_id = p.dept_id
JOIN batches b ON p.program_id = b.program_id
LEFT JOIN students s ON b.batch_id = s.batch_id
GROUP BY d.dept_id, d.name;



SELECT
    s.student_id_no,
    u.name AS student_name,
    c.code AS course_code,
    c.title AS course_name,
    sem.name AS semester
FROM course_registration cr
JOIN students s ON cr.student_id = s.student_id
JOIN users u ON s.user_id = u.user_id
JOIN courses c ON cr.course_id = c.course_id
JOIN semesters sem ON cr.semester_id = sem.semester_id;


SELECT
    s.student_id_no,
    u.name AS student_name,
    c.code,
    c.title,
    g.grade_letter,
    g.grade_point
FROM grades g
JOIN students s ON g.student_id = s.student_id
JOIN users u ON s.user_id = u.user_id
JOIN courses c ON g.course_id = c.course_id;



SELECT
    s.student_id_no,
    u.name AS student_name,
    i.invoice_id,
    i.total_amount,
    COALESCE(SUM(p.amount_paid), 0) AS paid_amount,
    i.total_amount - COALESCE(SUM(p.amount_paid), 0) AS due_amount
FROM invoices i
JOIN students s ON i.student_id = s.student_id
JOIN users u ON s.user_id = u.user_id
LEFT JOIN payments p ON i.invoice_id = p.invoice_id
GROUP BY
    i.invoice_id,
    s.student_id_no,
    u.name,
    i.total_amount;





SELECT
    u.user_id,
    u.name,
    u.email,
    u.status,
    r.name AS role,
    CASE
        WHEN u.password_hash LIKE '$2%'
        THEN 'Valid bcrypt format'
        ELSE 'Placeholder / Non-bcrypt'
    END AS password_status
FROM users u
JOIN roles r ON r.role_id = u.role_id
WHERE r.name IN ('Admin', 'Student', 'Teacher')
ORDER BY r.name;



SELECT
    u.user_id,
    u.name,
    u.email,
    u.status,
    r.name AS role
FROM users u
JOIN roles r ON r.role_id = u.role_id
WHERE r.name = 'Admin';




SELECT
    u.user_id,
    u.name,
    u.email,
    r.name AS role
FROM users u
JOIN roles r ON r.role_id = u.role_id
WHERE r.name = 'Admin';

UPDATE users
SET password_hash = '$2a$12$6IZIcPqFbiXe/7nUlfMn.elf8OwFjCMdptqWEtx90QI2HP12MI/tm'
WHERE user_id = 1;

SELECT
    u.user_id,
    u.name,
    u.email,
    u.status,
    r.name AS role,
    LEFT(u.password_hash, 7) AS hash_format
FROM users u
JOIN roles r ON r.role_id = u.role_id
WHERE u.user_id = 1;





-- =============================================================
-- University Management System (UMS) - Demo Seed Data
-- Target database: university_management_system
-- Based only on the supplied schema.sql structure.
--
-- IMPORTANT:
-- 1. Run this file ONLY ONCE against an EMPTY database created
--    from schema.sql. It uses explicit primary-key values.
-- 2. This file performs INSERT operations plus transaction setup and
--    read-only verification queries. It does not create, alter,
--    truncate, update, or delete database objects/records.
-- 3. All demo accounts use the same bcrypt password:
--       Admin@123
--    Change these demo passwords after first login. Do not use this
--    seed password for a production deployment.
-- 4. Section identity in the supplied schema is (course_id,
--    semester_id), so this data intentionally uses one section per
--    Course+Semester. It does NOT invent A/B/C sections.
-- =============================================================

USE university_management_system;
SET NAMES utf8mb4;
START TRANSACTION;

-- 1. Roles
INSERT INTO roles (role_id, name) VALUES
(1, 'Admin'),
(2, 'Student'),
(3, 'Teacher'),
(4, 'Librarian'),
(5, 'Accountant');

-- 2. User accounts
-- bcrypt hash for the shared demo password: Admin@123
INSERT INTO users
(user_id, role_id, name, email, password_hash, phone, status) VALUES
(1, 1, 'UMS Demo Admin',       'admin@ums.demo',       '$2b$10$u8QdknE5RmiLaIhEIwFmiePzZpMLjmB4I7lGtbsJV2y4AlcR8sPve', '+8801700000001', 'active'),
(2, 3, 'Ayesha Rahman',        'ayesha.teacher@ums.demo','$2b$10$u8QdknE5RmiLaIhEIwFmiePzZpMLjmB4I7lGtbsJV2y4AlcR8sPve', '+8801700000002', 'active'),
(3, 2, 'Tanvir Ahmed',         'tanvir.student@ums.demo','$2b$10$u8QdknE5RmiLaIhEIwFmiePzZpMLjmB4I7lGtbsJV2y4AlcR8sPve', '+8801700000003', 'active'),
(4, 2, 'Nusrat Jahan',         'nusrat.student@ums.demo','$2b$10$u8QdknE5RmiLaIhEIwFmiePzZpMLjmB4I7lGtbsJV2y4AlcR8sPve', '+8801700000004', 'active'),
(5, 4, 'Library Demo User',    'librarian@ums.demo',    '$2b$10$u8QdknE5RmiLaIhEIwFmiePzZpMLjmB4I7lGtbsJV2y4AlcR8sPve', '+8801700000005', 'active'),
(6, 5, 'Accounts Demo User',   'accountant@ums.demo',   '$2b$10$u8QdknE5RmiLaIhEIwFmiePzZpMLjmB4I7lGtbsJV2y4AlcR8sPve', '+8801700000006', 'active'),
(7, 3, 'Fahim Hossain',        'fahim.teacher@ums.demo','$2b$10$u8QdknE5RmiLaIhEIwFmiePzZpMLjmB4I7lGtbsJV2y4AlcR8sPve', '+8801700000007', 'active'),
(8, 2, 'Sadia Islam',          'sadia.student@ums.demo','$2b$10$u8QdknE5RmiLaIhEIwFmiePzZpMLjmB4I7lGtbsJV2y4AlcR8sPve', '+8801700000008', 'active');

-- 3. Campuses, faculties, departments
INSERT INTO campuses (campus_id, name, address) VALUES
(1, 'Main Campus', 'Dhaka, Bangladesh'),
(2, 'City Campus', 'Dhaka, Bangladesh');

INSERT INTO faculties (faculty_id, campus_id, name) VALUES
(1, 1, 'Faculty of Science and Engineering'),
(2, 2, 'Faculty of Business Studies');

INSERT INTO departments (dept_id, faculty_id, name, code) VALUES
(1, 1, 'Computer Science and Engineering', 'CSE'),
(2, 1, 'Electrical and Electronic Engineering', 'EEE'),
(3, 2, 'Business Administration', 'BBA');

-- 4. Programs, batches, semesters
INSERT INTO programs (program_id, dept_id, duration_year, name) VALUES
(1, 1, 4, 'BSc in CSE'),
(2, 2, 4, 'BSc in EEE'),
(3, 3, 4, 'BBA');

INSERT INTO batches (batch_id, program_id, `year`, name) VALUES
(1, 1, 2025, 'CSE-251'),
(2, 2, 2025, 'EEE-251'),
(3, 3, 2025, 'BBA-251');

INSERT INTO semesters (semester_id, program_id, name, start_date, end_date) VALUES
(1, 1, 'Fall 2026', '2026-08-01', '2026-12-31'),
(2, 2, 'Fall 2026', '2026-08-01', '2026-12-31'),
(3, 3, 'Fall 2026', '2026-08-01', '2026-12-31');

-- 5. Teachers, courses, students
INSERT INTO teachers
(teacher_id, user_id, dept_id, designation, joining_date) VALUES
(1, 2, 1, 'Lecturer', '2022-01-15'),
(2, 7, 2, 'Assistant Professor', '2020-09-01');

INSERT INTO courses (course_id, dept_id, code, title, credit) VALUES
(1, 1, 'CSE101', 'Structured Programming', 3.0),
(2, 1, 'CSE210', 'Database Management Systems', 3.0),
(3, 2, 'EEE101', 'Basic Electrical Circuits', 3.0),
(4, 3, 'BBA101', 'Introduction to Business', 3.0);

INSERT INTO students
(student_id, user_id, student_id_no, batch_id, admission_date) VALUES
(1, 3, 'UMS-CSE-251-001', 1, '2025-01-15'),
(2, 4, 'UMS-CSE-251-002', 1, '2025-01-15'),
(3, 8, 'UMS-EEE-251-001', 2, '2025-01-15');

-- 6. Library books and loans
-- Book 1 has one active loan: 10 total, 9 available.
INSERT INTO book (book_id, title, author, isbn, category, total_copies, available_copies) VALUES
(1, 'Learning SQL', 'Alan Beaulieu', '9781492057611', 'Database', 10, 9),
(2, 'Python Crash Course', 'Eric Matthes', '9781718502703', 'Programming', 5, 5),
(3, 'Clean Code', 'Robert C. Martin', '9780132350884', 'Software Engineering', 4, 4);

INSERT INTO book_loan
(book_loan_id, book_id, user_id, issue_date, due_date, return_date, status) VALUES
(1, 1, 3, '2026-12-10', '2026-12-24', NULL, 'borrowed');

INSERT INTO fines (fine_id, book_loan_id, amount, is_paid) VALUES
(1, 1, 50.00, FALSE);

-- 7. Finance
INSERT INTO invoices
(invoice_id, student_id, issue_date, due_date, total_amount, status) VALUES
(1, 1, '2026-08-05', '2026-08-20', 60000.00, 'unpaid'),
(2, 2, '2026-08-05', '2026-08-20', 60000.00, 'paid'),
(3, 3, '2026-08-05', '2026-08-20', 55000.00, 'unpaid');

INSERT INTO payments (payment_id, invoice_id, amount_paid, payment_date, method) VALUES
(1, 2, 60000.00, '2026-08-15 10:30:00', 'Cash');

INSERT INTO fees (program_id, semester_id, invoice_id, fee_type) VALUES
(1, 1, 1, 'Tuition Fee'),
(2, 2, 3, 'Tuition Fee');

-- 8. Hostel and transport
INSERT INTO hostel_rooms (hostel_room_id, room_number, capacity, occupied) VALUES
(1, 'H-101', 4, 1),
(2, 'H-102', 3, 0);

INSERT INTO hostel_allocations
(hostel_allocation_id, student_id, hostel_room_id, allotment_date) VALUES
(1, 1, 1, '2026-08-01');

INSERT INTO buss (buss_id, reg_number, capacity, driver_name, driver_phone) VALUES
(1, 'UMS-BUS-001', 40, 'Rahim Uddin', '+8801711000001');

INSERT INTO routes (route_id, start_point, end_point, fare) VALUES
(1, 'Uttara', 'Main Campus', 40.00),
(2, 'Mirpur', 'Main Campus', 35.00);

INSERT INTO transport_allocations
(transport_allocation_id, student_id, buss_id, route_id) VALUES
(1, 2, 1, 1);

-- 9. Lab equipment and classrooms
INSERT INTO lab_equipments
(lab_equipment, name, total_qty, available_qty, `condition`) VALUES
(1, 'Desktop Computer', 30, 28, 'Good'),
(2, 'Digital Multimeter', 20, 18, 'Good'),
(3, 'Oscilloscope', 10, 9, 'Good');

INSERT INTO rooms (room_id, room_no, capacity) VALUES
(1, 'B-205', 40),
(2, 'C-301', 35),
(3, 'EEE-LAB-01', 30);

-- 10. Curriculum and sections
INSERT INTO curricula (program_id, course_id, semester_id) VALUES
(1, 1, 1),
(1, 2, 1),
(2, 3, 2),
(3, 4, 3);

-- NOTE: Supplied schema permits only one section per Course+Semester.
INSERT INTO sections (course_id, semester_id, capacity) VALUES
(1, 1, 40),
(2, 1, 40),
(3, 2, 35),
(4, 3, 35);

-- 11. Course registrations
INSERT INTO course_registration
(student_id, course_id, semester_id, status, reg_date) VALUES
(1, 1, 1, 'registered', '2026-08-05'),
(2, 1, 1, 'registered', '2026-08-05'),
(1, 2, 1, 'registered', '2026-08-05'),
(2, 2, 1, 'registered', '2026-08-05'),
(3, 3, 2, 'registered', '2026-08-05');

-- 12. Class schedules (weekday is not present in the supplied table)
INSERT INTO class_schedules
(course_id, semester_id, room_id, start_time, end_time) VALUES
(1, 1, 1, '09:00:00', '10:30:00'),
(2, 1, 2, '11:00:00', '12:30:00'),
(3, 2, 3, '13:00:00', '14:30:00');

-- 13. Teacher assignments
-- user_id is set to the assigned Teacher's users.user_id, matching teacher_id.
INSERT INTO section_teacher_assignments
(course_id, semester_id, teacher_id, user_id) VALUES
(1, 1, 1, 2),
(2, 1, 1, 2),
(3, 2, 2, 7);

-- 14. Attendance
INSERT INTO attendance_logs
(student_id, course_id, semester_id, `date`, status) VALUES
(1, 1, 1, '2026-12-14', 'Present'),
(2, 1, 1, '2026-12-14', 'Absent'),
(1, 1, 1, '2026-12-15', 'Present'),
(2, 1, 1, '2026-12-15', 'Present'),
(1, 2, 1, '2026-12-16', 'Present'),
(2, 2, 1, '2026-12-16', 'Present'),
(3, 3, 2, '2026-12-16', 'Present');

-- 15. Examinations and marks
INSERT INTO exams
(course_id, semester_id, exam_type, total_marks, exam_date) VALUES
(1, 1, 'Midterm', 20.00, '2026-11-20'),
(1, 1, 'Final', 100.00, '2026-12-10'),
(2, 1, 'Midterm', 20.00, '2026-11-22'),
(3, 2, 'Midterm', 20.00, '2026-11-24');

INSERT INTO marks
(course_id, semester_id, exam_type, student_id, obtained_marks) VALUES
(1, 1, 'Midterm', 1, 18.00),
(1, 1, 'Midterm', 2, 16.00),
(1, 1, 'Final', 1, 88.00),
(1, 1, 'Final', 2, 78.00),
(2, 1, 'Midterm', 1, 17.00),
(2, 1, 'Midterm', 2, 19.00),
(3, 2, 'Midterm', 3, 18.00);

-- 16. Grades and transcripts
INSERT INTO grades
(student_id, course_id, semester_id, grade_letter, grade_point) VALUES
(1, 1, 1, 'A', 4.00),
(1, 2, 1, 'A-', 3.70),
(2, 1, 1, 'B+', 3.30),
(2, 2, 1, 'A-', 3.70),
(3, 3, 2, 'A', 4.00);

INSERT INTO transcripts (student_id, semester_id, gpa, cgpa, generated_at) VALUES
(1, 1, 3.85, 3.85, '2026-12-18 12:00:00'),
(2, 1, 3.50, 3.50, '2026-12-18 12:00:00'),
(3, 2, 4.00, 4.00, '2026-12-18 12:00:00');


use university_management_system