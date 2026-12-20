import { useEffect, useMemo, useState } from 'react';
import { BookOpen, ClipboardCheck, LoaderCircle, Search, ShieldCheck } from 'lucide-react';
import api from '../../services/api';

function requestMessage(error, fallback) {
  return error.response?.data?.message || error.message || fallback;
}

function numberText(value) {
  return value === null || value === undefined || value === '' ? '—' : Number(value).toFixed(2);
}

export default function TeacherMarksEntryPage() {
  const [sections, setSections] = useState([]);
  const [sectionsLoading, setSectionsLoading] = useState(true);
  const [sectionsError, setSectionsError] = useState('');
  const [sectionKey, setSectionKey] = useState('');
  const [exams, setExams] = useState([]);
  const [examsLoading, setExamsLoading] = useState(false);
  const [examsError, setExamsError] = useState('');
  const [examType, setExamType] = useState('');
  const [roster, setRoster] = useState(null);
  const [summary, setSummary] = useState(null);
  const [marksByStudent, setMarksByStudent] = useState({});
  const [search, setSearch] = useState('');
  const [rosterLoading, setRosterLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [updatingStudent, setUpdatingStudent] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [sectionsRetry, setSectionsRetry] = useState(0);

  const selectedSection = sections.find((section) =>
    `${section.course_id}-${section.semester_id}` === sectionKey
  );

  async function loadSections() {
    setSectionsLoading(true);
    setSectionsError('');
    try {
      const response = await api.get('/teachers/marks/sections');
      if (!Array.isArray(response.data)) throw new Error('Assigned sections API returned an unexpected response.');
      setSections(response.data);
    } catch (requestError) {
      setSections([]);
      setSectionsError(requestMessage(requestError, 'Unable to load your assigned sections.'));
    } finally {
      setSectionsLoading(false);
    }
  }

  useEffect(() => { loadSections(); }, [sectionsRetry]);

  useEffect(() => {
    setExams([]);
    setExamType('');
    setRoster(null);
    setSummary(null);
    setMarksByStudent({});
    setError('');
    setSuccess('');
    if (!selectedSection) {
      setExamsError('');
      setExamsLoading(false);
      return undefined;
    }

    let active = true;
    setExamsLoading(true);
    setExamsError('');
    api.get('/teachers/marks/exams', {
      params: { course_id: selectedSection.course_id, semester_id: selectedSection.semester_id }
    }).then((response) => {
      if (!Array.isArray(response.data)) throw new Error('Available exams API returned an unexpected response.');
      if (active) setExams(response.data);
    }).catch((requestError) => {
      if (active) setExamsError(requestMessage(requestError, 'Unable to load exams for this assigned section.'));
    }).finally(() => {
      if (active) setExamsLoading(false);
    });
    return () => { active = false; };
  }, [selectedSection?.course_id, selectedSection?.semester_id]);

  const students = roster?.students || [];
  const visibleStudents = useMemo(() => {
    const term = search.trim().toLocaleLowerCase();
    if (!term) return students;
    return students.filter((student) =>
      `${student.student_id_no} ${student.student_name}`.toLocaleLowerCase().includes(term)
    );
  }, [search, students]);

  const pendingRecords = students.filter((student) =>
    (student.obtained_marks === null || student.obtained_marks === undefined) &&
    marksByStudent[String(student.student_id)] !== undefined &&
    marksByStudent[String(student.student_id)] !== ''
  );

  function clearSelection() {
    setRoster(null);
    setSummary(null);
    setMarksByStudent({});
    setError('');
    setSuccess('');
  }

  async function loadRoster(event) {
    if (event) event.preventDefault();
    setError('');
    setSuccess('');
    clearSelection();
    if (!selectedSection || !examType) {
      setError('Select an assigned course and exam before loading students.');
      return;
    }
    setRosterLoading(true);
    const params = {
      course_id: selectedSection.course_id,
      semester_id: selectedSection.semester_id,
      exam_type: examType
    };
    try {
      const [rosterResponse, summaryResponse] = await Promise.all([
        api.get('/teachers/marks/roster', { params }),
        api.get('/teachers/marks/summary', { params })
      ]);
      if (!rosterResponse.data || !Array.isArray(rosterResponse.data.students)) {
        throw new Error('Student roster API returned an unexpected response.');
      }
      if (!summaryResponse.data || typeof summaryResponse.data !== 'object') {
        throw new Error('Marks summary API returned an unexpected response.');
      }
      setRoster(rosterResponse.data);
      setSummary(summaryResponse.data);
      setMarksByStudent(Object.fromEntries(rosterResponse.data.students.map((student) => [
        String(student.student_id),
        student.obtained_marks === null || student.obtained_marks === undefined
          ? ''
          : String(student.obtained_marks)
      ])));
    } catch (requestError) {
      setError(requestMessage(requestError, 'Unable to load the registered student roster.'));
    } finally {
      setRosterLoading(false);
    }
  }

  async function refreshRoster() {
    const params = {
      course_id: selectedSection.course_id,
      semester_id: selectedSection.semester_id,
      exam_type: examType
    };
    const [rosterResponse, summaryResponse] = await Promise.all([
      api.get('/teachers/marks/roster', { params }),
      api.get('/teachers/marks/summary', { params })
    ]);
    if (!rosterResponse.data || !Array.isArray(rosterResponse.data.students) ||
        !summaryResponse.data || typeof summaryResponse.data !== 'object') {
      throw new Error('Marks refresh API returned an unexpected response.');
    }
    setRoster(rosterResponse.data);
    setSummary(summaryResponse.data);
    setMarksByStudent(Object.fromEntries(rosterResponse.data.students.map((student) => [
      String(student.student_id),
      student.obtained_marks === null || student.obtained_marks === undefined
        ? ''
        : String(student.obtained_marks)
    ])));
  }

  function validateMark(value) {
    if (value === '' || !/^\d+(?:\.\d{1,2})?$/.test(value)) return 'Enter a number with at most two decimal places.';
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed < 0) return 'Marks cannot be negative.';
    if (parsed > Number(roster.exam.total_marks)) return `Marks cannot exceed ${roster.exam.total_marks}.`;
    return '';
  }

  async function submitNewMarks() {
    setError('');
    setSuccess('');
    if (!roster || pendingRecords.length === 0) {
      setError('Enter marks for at least one student who has no submitted mark yet.');
      return;
    }
    for (const student of pendingRecords) {
      const validation = validateMark(marksByStudent[String(student.student_id)]);
      if (validation) {
        setError(`${student.student_id_no}: ${validation}`);
        return;
      }
    }

    setSubmitting(true);
    try {
      const response = await api.post('/teachers/marks', {
        course_id: selectedSection.course_id,
        semester_id: selectedSection.semester_id,
        exam_type: examType,
        records: pendingRecords.map((student) => ({
          student_id: student.student_id,
          obtained_marks: Number(marksByStudent[String(student.student_id)])
        }))
      });
      setSuccess(response.data?.message || `Marks submitted for ${pendingRecords.length} student(s).`);
    } catch (requestError) {
      setError(requestMessage(requestError, 'Unable to submit marks.'));
      setSubmitting(false);
      return;
    }
    try {
      await refreshRoster();
    } catch (refreshError) {
      setError(`Marks were saved, but the refreshed roster could not be loaded: ${requestMessage(refreshError, 'Please reload the roster.')}`);
    } finally {
      setSubmitting(false);
    }
  }

  async function updateMark(student) {
    setError('');
    setSuccess('');
    const value = marksByStudent[String(student.student_id)];
    const validation = validateMark(value);
    if (validation) {
      setError(`${student.student_id_no}: ${validation}`);
      return;
    }
    setUpdatingStudent(String(student.student_id));
    try {
      const response = await api.put(
        `/teachers/marks/${selectedSection.course_id}/${selectedSection.semester_id}/${encodeURIComponent(examType)}/${student.student_id}`,
        { obtained_marks: Number(value) }
      );
      setSuccess(response.data?.message || `Marks updated for ${student.student_id_no}.`);
    } catch (requestError) {
      setError(requestMessage(requestError, 'Unable to update marks.'));
      setUpdatingStudent('');
      return;
    }
    try {
      await refreshRoster();
    } catch (refreshError) {
      setError(`Marks were updated, but the refreshed roster could not be loaded: ${requestMessage(refreshError, 'Please reload the roster.')}`);
    } finally {
      setUpdatingStudent('');
    }
  }

  return <section className="teacher-marks-page">
    <header className="page-header">
      <div className="breadcrumb" aria-label="Breadcrumb"><span>University ERP</span><span aria-hidden="true">›</span><strong>Marks Entry</strong></div>
      <div><span className="eyebrow">TEACHER WORKSPACE</span><h1>Teacher Marks Entry</h1><p>Enter and update marks only for students registered in your assigned sections.</p></div>
    </header>

    <aside className="teacher-attendance-notice" role="note">
      <ShieldCheck size={19}/>
      <div><strong>Assignment-verified marks access.</strong>
        <p>The server checks your active Teacher account, explicit section assignment, exam, and each student's Registered status for every request.</p>
      </div>
    </aside>

    <article className="panel marks-selection-panel">
      <div className="panel-head"><div><span>Assessment setup</span><h3>Select an assigned course and exam</h3></div></div>
      <form className="marks-controls" onSubmit={loadRoster}>
        <label>Assigned course / semester
          <select value={sectionKey} onChange={(event) => {
            setSectionKey(event.target.value);
            setExamType('');
            clearSelection();
          }} disabled={sectionsLoading || rosterLoading || submitting || Boolean(updatingStudent) || !sections.length} required>
            <option value="">Select an assigned section</option>
            {sections.map((section) => (
              <option key={`${section.course_id}-${section.semester_id}`} value={`${section.course_id}-${section.semester_id}`}>
                {section.code} · {section.title} · {section.semester_name}
              </option>
            ))}
          </select>
        </label>
        <label>Exam
          <select value={examType} onChange={(event) => {
            setExamType(event.target.value);
            clearSelection();
          }} disabled={!selectedSection || examsLoading || rosterLoading || submitting || Boolean(updatingStudent) || !exams.length} required>
            <option value="">Select an exam</option>
            {exams.map((exam) => (
              <option key={exam.exam_type} value={exam.exam_type}>
                {exam.exam_type} · {numberText(exam.total_marks)} marks · {exam.exam_date}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className="primary-btn compact" disabled={sectionsLoading || examsLoading || rosterLoading || !selectedSection || !examType}>
          {rosterLoading ? <><LoaderCircle className="spin" size={16}/> Loading…</> : <><BookOpen size={16}/> Load students</>}
        </button>
      </form>
      {sectionsLoading && <div className="attendance-inline-state"><LoaderCircle className="spin" size={17}/> Loading assigned sections…</div>}
      {sectionsError && <div className="alert" role="alert">{sectionsError}<button type="button" className="inline-button" onClick={() => setSectionsRetry((count) => count + 1)}>Retry</button></div>}
      {!sectionsLoading && !sectionsError && sections.length === 0 && <div className="empty">No sections are explicitly assigned to your Teacher profile.</div>}
      {examsLoading && <div className="attendance-inline-state"><LoaderCircle className="spin" size={17}/> Loading exams…</div>}
      {examsError && <div className="alert" role="alert">{examsError}</div>}
      {!examsLoading && !examsError && selectedSection && exams.length === 0 && <div className="empty">No exams are currently available for this assigned section.</div>}
      {selectedSection && <p className="attendance-schema-note">The current database identifies a section by Course + Semester; it has no separate section label.</p>}
    </article>

    {error && <div className="alert" role="alert">{error}</div>}
    {success && <div className="attendance-success" role="status"><ClipboardCheck size={18}/>{success}</div>}

    {roster && summary && <>
      <section className="attendance-summary-grid marks-summary-grid" aria-label="Marks summary">
        <article><span>Registered students</span><strong>{summary.total_registered_students}</strong></article>
        <article><span>Submitted marks</span><strong>{summary.submitted_marks_count}</strong></article>
        <article><span>Pending marks</span><strong>{summary.pending_marks_count}</strong></article>
        <article><span>Total examination marks</span><strong>{numberText(summary.total_examination_marks)}</strong></article>
        <article><span>Average marks</span><strong>{numberText(summary.average_marks)}</strong></article>
        <article><span>Highest marks</span><strong>{numberText(summary.highest_marks)}</strong></article>
      </section>

      <article className="panel marks-roster-panel">
        <div className="panel-head marks-roster-head">
          <div><span>{roster.course.code} · {roster.semester.name} · {roster.exam.exam_type}</span><h3>Registered student roster</h3></div>
          <span className="record-count">Maximum: {numberText(roster.exam.total_marks)} marks</span>
        </div>
        <div className="marks-roster-toolbar">
          <label className="marks-search"><Search size={16}/><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search student ID or name" aria-label="Search students"/></label>
          <span>{students.length} registered student(s)</span>
        </div>
        {students.length === 0
          ? <div className="empty">No students are registered with Registered status for this course and semester.</div>
          : visibleStudents.length === 0
            ? <div className="empty">No students match your search.</div>
            : <>
              <div className="table-wrap">
                <table className="marks-entry-table">
                  <thead><tr><th>Student ID</th><th>Student name</th><th>Marks / {numberText(roster.exam.total_marks)}</th><th>Status</th><th>Action</th></tr></thead>
                  <tbody>{visibleStudents.map((student) => {
                    const key = String(student.student_id);
                    const existing = student.obtained_marks !== null && student.obtained_marks !== undefined;
                    const value = marksByStudent[key] ?? '';
                    const changed = existing && Number(value) !== Number(student.obtained_marks);
                    return <tr key={student.student_id}>
                      <td>{student.student_id_no}</td>
                      <td>{student.student_name}</td>
                      <td><input
                        className="marks-input"
                        type="number"
                        min="0"
                        max={roster.exam.total_marks}
                        step="0.01"
                        value={value}
                        onChange={(event) => setMarksByStudent((current) => ({ ...current, [key]: event.target.value }))}
                        aria-label={`Marks for ${student.student_id_no}`}
                        placeholder="Enter marks"
                      /></td>
                      <td><span className={`marks-status ${existing ? 'submitted' : 'pending'}`}>{existing ? 'Submitted' : 'Pending'}</span></td>
                      <td>{existing
                        ? <button type="button" className="secondary-btn compact" onClick={() => updateMark(student)} disabled={!changed || Boolean(validateMark(value)) || submitting || Boolean(updatingStudent)}>
                            {updatingStudent === key ? <><LoaderCircle className="spin" size={15}/> Updating…</> : 'Update Marks'}
                          </button>
                        : <span className="marks-action-note">Included in Save Marks when entered</span>}
                      </td>
                    </tr>;
                  })}</tbody>
                </table>
              </div>
              <div className="attendance-submit-row">
                <span>{pendingRecords.length} pending mark(s) ready to submit. Existing marks require an explicit update.</span>
                <button type="button" className="primary-btn compact" onClick={submitNewMarks} disabled={submitting || Boolean(updatingStudent) || pendingRecords.length === 0}>
                  {submitting ? <><LoaderCircle className="spin" size={16}/> Saving…</> : <><ClipboardCheck size={16}/> Save Marks</>}
                </button>
              </div>
            </>}
      </article>
    </>}

    {!roster && !rosterLoading && !error && !sectionsLoading && sections.length > 0 && (
      <div className="attendance-start-empty"><BookOpen size={17}/> Select an assigned course and exam, then load the registered students.</div>
    )}
  </section>;
}
