import { useEffect, useMemo, useState } from 'react';
import { ClipboardCheck, LoaderCircle, RefreshCw, ShieldCheck, Users } from 'lucide-react';
import api from '../../services/api';

const statuses = ['Present', 'Absent'];

function localDateValue() {
  const date = new Date();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

function requestMessage(error, fallback) {
  return error.response?.data?.message || error.message || fallback;
}

export default function TeacherAttendancePage() {
  const [options, setOptions] = useState([]);
  const [optionsLoading, setOptionsLoading] = useState(true);
  const [optionsError, setOptionsError] = useState('');
  const [courseId, setCourseId] = useState('');
  const [semesterId, setSemesterId] = useState('');
  const [attendanceDate, setAttendanceDate] = useState(localDateValue);
  const [roster, setRoster] = useState(null);
  const [attendanceByStudent, setAttendanceByStudent] = useState({});
  const [rosterLoading, setRosterLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  async function loadOptions() {
    setOptionsLoading(true);
    setOptionsError('');
    try {
      const response = await api.get('/teachers/attendance/options');
      if (!Array.isArray(response.data)) throw new Error('Attendance options API returned an unexpected response.');
      setOptions(response.data);
    } catch (requestError) {
      setOptions([]);
      setOptionsError(requestMessage(requestError, 'Unable to load assigned attendance options.'));
    } finally {
      setOptionsLoading(false);
    }
  }

  useEffect(() => { loadOptions(); }, []);

  const courses = useMemo(() => {
    const seen = new Set();
    return options.filter((option) => {
      const key = String(option.course_id);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [options]);
  const semesters = options.filter((option) => String(option.course_id) === courseId);
  const rosterStudents = roster?.students || [];
  const hasExistingAttendance = rosterStudents.some((student) => student.attendance_status !== null && student.attendance_status !== undefined);
  const summary = rosterStudents.reduce((counts, student) => {
    const status = attendanceByStudent[String(student.student_id)] || '';
    if (status === 'Present') counts.present += 1;
    else if (status === 'Absent') counts.absent += 1;
    else counts.unmarked += 1;
    return counts;
  }, { present: 0, absent: 0, unmarked: 0 });

  function clearRoster() {
    setRoster(null);
    setAttendanceByStudent({});
    setError('');
    setSuccess('');
  }

  async function loadStudents(event) {
    event.preventDefault();
    setError('');
    setSuccess('');
    setRoster(null);
    setAttendanceByStudent({});
    if (!courseId || !semesterId || !attendanceDate) {
      setError('Select a course, semester/section, and attendance date.');
      return;
    }
    setRosterLoading(true);
    try {
      const response = await api.get('/teachers/attendance/roster', {
        params: { course_id: courseId, semester_id: semesterId, date: attendanceDate }
      });
      if (!response.data || !Array.isArray(response.data.students)) {
        throw new Error('Attendance roster API returned an unexpected response.');
      }
      setRoster(response.data);
      setAttendanceByStudent(Object.fromEntries(
        response.data.students.map((student) => [
          String(student.student_id),
          student.attendance_status || ''
        ])
      ));
    } catch (requestError) {
      setError(requestMessage(requestError, 'Unable to load registered students.'));
    } finally {
      setRosterLoading(false);
    }
  }

  function markAllPresent() {
    setAttendanceByStudent(Object.fromEntries(
      rosterStudents.map((student) => [String(student.student_id), 'Present'])
    ));
    setError('');
    setSuccess('');
  }

  async function submitAttendance() {
    setError('');
    setSuccess('');
    if (!roster || rosterStudents.length === 0) {
      setError('Load a registered student roster before submitting attendance.');
      return;
    }
    if (hasExistingAttendance) {
      setError('Attendance already exists for this date. Existing records are read-only and were not changed.');
      return;
    }
    if (summary.unmarked) {
      setError(`Select Present or Absent for all ${summary.unmarked} unmarked student(s).`);
      return;
    }

    setSubmitting(true);
    try {
      const records = rosterStudents.map((student) => ({
        student_id: student.student_id,
        status: attendanceByStudent[String(student.student_id)]
      }));
      const response = await api.post('/teachers/attendance', {
        course_id: Number(courseId),
        semester_id: Number(semesterId),
        attendance_date: attendanceDate,
        records
      });
      setRoster((current) => ({
        ...current,
        students: current.students.map((student) => ({
          ...student,
          attendance_status: attendanceByStudent[String(student.student_id)]
        }))
      }));
      const submittedSummary = response.data?.summary;
      setSuccess(submittedSummary
        ? `Attendance submitted: ${submittedSummary.present} present, ${submittedSummary.absent} absent.`
        : response.data?.message || 'Attendance submitted successfully.');
    } catch (requestError) {
      setError(requestMessage(requestError, 'Unable to submit attendance.'));
    } finally {
      setSubmitting(false);
    }
  }

  return <section className="teacher-attendance-page">
    <header className="page-header">
      <div className="breadcrumb" aria-label="Breadcrumb"><span>University ERP</span><span aria-hidden="true">›</span><strong>Attendance</strong></div>
      <div><span className="eyebrow">TEACHER WORKSPACE</span><h1>Attendance</h1><p>Record attendance for currently registered students.</p></div>
    </header>

    <aside className="teacher-attendance-notice" role="note">
      <ShieldCheck size={19}/>
      <div><strong>Assigned-section attendance.</strong>
        <p>Only Course+Semester sections with an explicit assignment to your Teacher profile are available. The server verifies assignment and registration before accepting attendance.</p>
      </div>
    </aside>

    <article className="panel attendance-selection-panel">
      <div className="panel-head"><div><span>Attendance setup</span><h3>Select course, section, and date</h3></div></div>
      <form className="attendance-controls" onSubmit={loadStudents}>
        <label>Course
          <select value={courseId} onChange={(event) => {
            setCourseId(event.target.value);
            setSemesterId('');
            clearRoster();
          }} disabled={optionsLoading || !courses.length} required>
            <option value="">Select an assigned course</option>
            {courses.map((course) => <option key={course.course_id} value={course.course_id}>{course.code} · {course.title}</option>)}
          </select>
        </label>
        <label>Semester / Section
          <select value={semesterId} onChange={(event) => {
            setSemesterId(event.target.value);
            clearRoster();
          }} disabled={!courseId || optionsLoading} required>
            <option value="">Select semester</option>
            {semesters.map((option) => <option key={`${option.course_id}-${option.semester_id}`} value={option.semester_id}>{option.semester}</option>)}
          </select>
        </label>
        <label>Attendance date
          <input type="date" value={attendanceDate} onChange={(event) => {
            setAttendanceDate(event.target.value);
            clearRoster();
          }} required/>
        </label>
        <button type="submit" className="primary-btn compact" disabled={optionsLoading || rosterLoading || !courseId || !semesterId || !attendanceDate}>
          {rosterLoading ? <><LoaderCircle className="spin" size={16}/> Loading…</> : <><Users size={16}/> Load students</>}
        </button>
      </form>
      {optionsLoading && <div className="attendance-inline-state"><LoaderCircle className="spin" size={17}/> Loading assigned offerings…</div>}
      {optionsError && <div className="alert" role="alert">{optionsError}<button type="button" className="inline-button" onClick={loadOptions}>Retry</button></div>}
      {!optionsLoading && !optionsError && options.length === 0 && <div className="empty">No explicitly assigned sections with registered students are currently available.</div>}
      {!optionsLoading && options.length > 0 && <p className="attendance-schema-note">The existing schema identifies a section by course and semester and does not store a separate section number.</p>}
    </article>

    {error && <div className="alert" role="alert">{error}</div>}
    {success && <div className="attendance-success" role="status"><ClipboardCheck size={18}/>{success}</div>}

    {roster && <>
      <section className="attendance-summary-grid" aria-label="Attendance summary">
        <article><span>Registered students</span><strong>{rosterStudents.length}</strong></article>
        <article><span>Present</span><strong>{summary.present}</strong></article>
        <article><span>Absent</span><strong>{summary.absent}</strong></article>
        <article><span>Not marked</span><strong>{summary.unmarked}</strong></article>
      </section>
      {hasExistingAttendance && <div className="attendance-readonly-note" role="status">Attendance already exists for at least one student on this date. Existing entries are displayed read-only; the submission endpoint will not overwrite them.</div>}
      <article className="panel attendance-roster-panel">
        <div className="panel-head attendance-roster-head">
          <div><span>{roster.course.code} · {roster.semester.name}</span><h3>Registered student roster</h3></div>
          <span className="record-count">{rosterStudents.length} students</span>
        </div>
        {rosterStudents.length === 0
          ? <div className="empty">No students are registered for this course and semester.</div>
          : <>
            {!hasExistingAttendance && <div className="attendance-roster-actions">
              <button type="button" className="secondary-btn" onClick={markAllPresent} disabled={submitting}>Mark all present</button>
            </div>}
            <div className="table-wrap">
              <table className="attendance-table">
                <thead><tr><th>Student ID</th><th>Student name</th><th>Attendance status</th></tr></thead>
                <tbody>{rosterStudents.map((student) => (
                  <tr key={student.student_id}>
                    <td>{student.student_id_no}</td>
                    <td>{student.name}</td>
                    <td>
                      <select
                        aria-label={`Attendance status for ${student.student_id_no}`}
                        value={attendanceByStudent[String(student.student_id)] || ''}
                        onChange={(event) => setAttendanceByStudent((current) => ({
                          ...current,
                          [String(student.student_id)]: event.target.value
                        }))}
                        disabled={submitting || hasExistingAttendance}
                      >
                        <option value="">Select status</option>
                        {statuses.map((status) => <option key={status} value={status}>{status}</option>)}
                      </select>
                    </td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
            <div className="attendance-submit-row">
              <span>{hasExistingAttendance ? 'Existing attendance is read-only.' : `${summary.unmarked} student(s) still need a status.`}</span>
              <button type="button" className="primary-btn compact" onClick={submitAttendance} disabled={submitting || hasExistingAttendance || summary.unmarked > 0}>
                {submitting ? <><LoaderCircle className="spin" size={16}/> Submitting…</> : <><ClipboardCheck size={16}/> Submit attendance</>}
              </button>
            </div>
          </>}
      </article>
    </>}

    {!roster && !rosterLoading && !error && !optionsLoading && options.length > 0 && <div className="attendance-start-empty"><RefreshCw size={17}/> Select a course, semester, and date, then load the registered students.</div>}
  </section>;
}
