import { useEffect, useMemo, useState } from 'react';
import { LoaderCircle, Pencil, Plus, RefreshCw, Search, Trash2, X } from 'lucide-react';
import api from '../../services/api';

const configs = {
  examinations: {
    title: 'Examinations',
    singular: 'exam',
    endpoint: 'exams',
    options: ['courses', 'semesters', 'sections'],
    columns: [
      ['course_code', 'Course code'], ['course_title', 'Course'], ['semester_name', 'Semester'],
      ['exam_type', 'Exam type'], ['total_marks', 'Total marks'], ['exam_date', 'Exam date']
    ],
    filters: ['course_id', 'semester_id']
  },
  marks: {
    title: 'Marks Management',
    singular: 'mark',
    endpoint: 'marks',
    options: ['courses', 'semesters', 'sections', 'exams'],
    columns: [
      ['student_id_no', 'Student ID'], ['student_name', 'Student'], ['course_code', 'Course'],
      ['semester_name', 'Semester'], ['exam_type', 'Exam'], ['total_marks', 'Total'],
      ['obtained_marks', 'Obtained'], ['percentage', 'Percentage']
    ],
    filters: ['course_id', 'semester_id', 'exam_type']
  },
  grades: {
    title: 'Grades',
    singular: 'grade',
    endpoint: 'grades',
    options: ['semesters', 'students'],
    columns: [
      ['student_id_no', 'Student ID'], ['student_name', 'Student'], ['course_code', 'Course'],
      ['course_title', 'Title'], ['semester_name', 'Semester'], ['percentage', 'Percentage'],
      ['grade_letter', 'Grade'], ['grade_point', 'Grade point']
    ],
    filters: ['semester_id']
  },
  transcripts: {
    title: 'Transcripts',
    singular: 'transcript',
    endpoint: 'transcripts',
    options: ['semesters', 'students'],
    columns: [
      ['student_id_no', 'Student ID'], ['student_name', 'Student'], ['semester_name', 'Semester'],
      ['gpa', 'GPA'], ['cgpa', 'CGPA'], ['generated_at', 'Generated']
    ],
    filters: ['semester_id']
  }
};

const optionEndpoints = {
  courses: '/admin/courses',
  semesters: '/admin/semesters',
  sections: '/admin/sections',
  exams: '/admin/exams',
  students: '/admin/students'
};

function messageFrom(error, fallback) {
  return error.response?.data?.message || fallback;
}

function formatValue(value, field) {
  if (value === null || value === undefined || value === '') return '—';
  if (field === 'percentage') return `${Number(value).toFixed(2)}%`;
  if (field === 'obtained_marks' || field === 'total_marks' || field === 'gpa' || field === 'cgpa' || field === 'grade_point') {
    return Number(value).toFixed(2);
  }
  return String(value).slice(0, field === 'generated_at' ? 16 : undefined);
}

function rowKey(module, row) {
  if (module === 'examinations') return `${row.course_id}-${row.semester_id}-${row.exam_type}`;
  if (module === 'marks') return `${row.course_id}-${row.semester_id}-${row.exam_type}-${row.student_id}`;
  if (module === 'grades') return `${row.student_id}-${row.course_id}-${row.semester_id}`;
  return `${row.student_id}-${row.semester_id}`;
}

function recordPath(module, row) {
  if (module === 'examinations') return `/admin/exams/${row.course_id}/${row.semester_id}/${encodeURIComponent(row.exam_type)}`;
  return `/admin/marks/${row.course_id}/${row.semester_id}/${encodeURIComponent(row.exam_type)}/${row.student_id}`;
}

function optionLabel(option, type) {
  if (type === 'courses') return `${option.code} · ${option.title}`;
  if (type === 'students') return `${option.student_id_no} · ${option.name || option.student_name}`;
  if (type === 'exam_type') return `${option.exam_type} · ${formatValue(option.total_marks, 'total_marks')}`;
  if (type === 'semesters') return `${option.name}${option.program_name ? ` · ${option.program_name}` : ''}`;
  return option.name;
}

function FormDialog({ module, record, options, saving, error, onClose, onSubmit }) {
  const [values, setValues] = useState(() => ({
    course_id: record?.course_id || '',
    semester_id: record?.semester_id || '',
    exam_type: record?.exam_type || '',
    total_marks: record?.total_marks ?? '',
    exam_date: record?.exam_date ? String(record.exam_date).slice(0, 10) : '',
    student_id: record?.student_id || '',
    obtained_marks: record?.obtained_marks ?? ''
  }));
  const [students, setStudents] = useState([]);
  const [studentsLoading, setStudentsLoading] = useState(false);
  const [studentsError, setStudentsError] = useState('');
  const [studentsRetry, setStudentsRetry] = useState(0);
  const [validationError, setValidationError] = useState('');
  const editing = Boolean(record);
  const sections = options.sections || [];
  const semesters = options.semesters || [];
  const courses = options.courses || [];
  const selectedSemester = semesters.find((item) => String(item.semester_id) === String(values.semester_id));
  const selectedCourse = courses.find((item) => String(item.course_id) === String(values.course_id));
  const sectionCourseIds = new Set(sections
    .filter((section) => String(section.semester_id) === String(values.semester_id))
    .map((section) => String(section.course_id)));
  const availableCourses = courses.filter((course) => sectionCourseIds.has(String(course.course_id)));
  const availableExams = (options.exams || []).filter((exam) =>
    String(exam.course_id) === String(values.course_id) &&
    String(exam.semester_id) === String(values.semester_id));

  useEffect(() => {
    if (module !== 'marks' || !values.course_id || !values.semester_id) {
      setStudents([]);
      setStudentsError('');
      return undefined;
    }
    let active = true;
    setStudents([]);
    setStudentsLoading(true);
    setStudentsError('');
    api.get('/admin/marks/registered-students', {
      params: { course_id: values.course_id, semester_id: values.semester_id }
    }).then((response) => {
      if (!Array.isArray(response.data)) throw new Error('Registered students API response was not a list');
      if (active) setStudents(response.data);
    }).catch((requestError) => {
      if (active) setStudentsError(messageFrom(requestError, 'Unable to load registered students.'));
    }).finally(() => {
      if (active) setStudentsLoading(false);
    });
    return () => { active = false; };
  }, [module, values.course_id, values.semester_id, studentsRetry]);

  function update(event) {
    const { name, value } = event.target;
    setValues((current) => ({
      ...current,
      [name]: value,
      ...(name === 'semester_id' ? { course_id: '', exam_type: '', student_id: '' } : {}),
      ...(name === 'course_id' ? { exam_type: '', student_id: '' } : {}),
      ...(name === 'exam_type' ? { student_id: '' } : {})
    }));
    setValidationError('');
  }

  function submit(event) {
    event.preventDefault();
    if (module === 'examinations') {
      const total = Number(values.total_marks);
      if (!editing && (!values.course_id || !values.semester_id || !values.exam_type.trim())) {
        setValidationError('Select a section, enter an exam type, and provide total marks.');
        return;
      }
      if (!Number.isFinite(total) || total <= 0 || total > 9999.99 || Math.abs(total * 100 - Math.round(total * 100)) > 1e-8) {
        setValidationError('Total marks must be positive, no greater than 9999.99, with at most two decimals.');
        return;
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(values.exam_date) || Number.isNaN(Date.parse(`${values.exam_date}T00:00:00`))) {
        setValidationError('Choose a valid exam date.');
        return;
      }
      onSubmit(editing
        ? { total_marks: total, exam_date: values.exam_date }
        : { course_id: Number(values.course_id), semester_id: Number(values.semester_id), exam_type: values.exam_type.trim(), total_marks: total, exam_date: values.exam_date });
      return;
    }

    const obtained = Number(values.obtained_marks);
    const exam = availableExams.find((item) => item.exam_type === values.exam_type);
    if (!values.course_id || !values.semester_id || !values.exam_type || !values.student_id) {
      setValidationError('Select a semester, section course, exam, and registered student.');
      return;
    }
    if (!Number.isFinite(obtained) || obtained < 0 || obtained > 9999.99 || Math.abs(obtained * 100 - Math.round(obtained * 100)) > 1e-8) {
      setValidationError('Obtained marks must be zero or greater and have at most two decimals.');
      return;
    }
    if (!exam || obtained > Number(exam.total_marks)) {
      setValidationError('Obtained marks cannot exceed the selected exam total.');
      return;
    }
    onSubmit(editing ? { obtained_marks: obtained } : {
      course_id: Number(values.course_id),
      semester_id: Number(values.semester_id),
      exam_type: values.exam_type,
      student_id: Number(values.student_id),
      obtained_marks: obtained
    });
  }

  function selectField(name, label, list, type, disabled = false, required = true) {
    const idField = {
      courses: 'course_id', semesters: 'semester_id', students: 'student_id'
    }[type] || type;
    return <label key={name}>{label}
      <select name={name} value={values[name] ?? ''} onChange={update} required={required} disabled={disabled}>
        <option value="">Select {label.toLowerCase()}</option>
        {list.map((option) => <option key={option[idField]} value={option[idField]}>{optionLabel(option, type)}</option>)}
      </select>
    </label>;
  }

  return <div className="dialog-backdrop" role="presentation">
    <section className="dialog-card" role="dialog" aria-modal="true" aria-labelledby="assessment-form-title">
      <div className="dialog-heading">
        <div><span className="eyebrow">ASSESSMENT MANAGEMENT</span><h2 id="assessment-form-title">{editing ? `Edit ${configs[module].singular}` : `Add ${configs[module].singular}`}</h2></div>
        <button type="button" className="icon-btn" onClick={onClose} disabled={saving} aria-label="Close form"><X size={19}/></button>
      </div>
      <form className="phase4-form" onSubmit={submit}>
        {module === 'examinations' && <>
          {selectField('semester_id', 'Semester', semesters, 'semesters', editing)}
          {selectField('course_id', 'Section course', availableCourses, 'courses', editing)}
          <label>Exam type<input name="exam_type" value={values.exam_type} onChange={update} maxLength={30} disabled={editing} required /></label>
          <label>Total marks<input name="total_marks" type="number" min="0.01" max="9999.99" step="0.01" value={values.total_marks} onChange={update} required /></label>
          <label>Exam date<input name="exam_date" type="date" value={values.exam_date} onChange={update} required /></label>
          {selectedCourse && selectedSemester && <p className="phase4-context phase4-wide">{selectedCourse.code} · {selectedSemester.name}</p>}
        </>}
        {module === 'marks' && <>
          {selectField('semester_id', 'Semester', semesters, 'semesters', editing)}
          {selectField('course_id', 'Section course', availableCourses, 'courses', editing)}
          {selectField('exam_type', 'Exam', availableExams, 'exam_type', editing)}
          {selectField('student_id', studentsLoading ? 'Registered student (loading)' : 'Registered student', students, 'students', editing || studentsLoading || Boolean(studentsError))}
          {studentsError && <div className="alert form-alert" role="alert">{studentsError}<button type="button" className="inline-button" onClick={() => setStudentsRetry((count) => count + 1)}>Retry</button></div>}
          {studentsLoading && <p className="phase4-context phase4-wide">Loading students registered for this course and semester…</p>}
          {!studentsLoading && !studentsError && values.course_id && values.semester_id && students.length === 0 && <p className="phase4-context phase4-wide">No students are registered for this course and semester.</p>}
          <label>Obtained marks<input name="obtained_marks" type="number" min="0" max="9999.99" step="0.01" value={values.obtained_marks} onChange={update} required /></label>
          {examTotalHint(availableExams, values.exam_type)}
        </>}
        {(validationError || error) && <div className="alert form-alert" role="alert">{validationError || error}</div>}
        <div className="dialog-actions">
          <button type="button" className="secondary-btn" onClick={onClose} disabled={saving}>Cancel</button>
          <button type="submit" className="primary-btn compact" disabled={saving || studentsLoading}>
            {saving ? <><LoaderCircle className="spin" size={16}/> Saving…</> : editing ? 'Save changes' : `Create ${configs[module].singular}`}
          </button>
        </div>
      </form>
    </section>
  </div>;
}

function examTotalHint(exams, examType) {
  const exam = exams.find((item) => item.exam_type === examType);
  return exam ? <p className="phase4-context phase4-wide">Maximum for {exam.exam_type}: {formatValue(exam.total_marks, 'total_marks')}</p> : null;
}

function GenerateDialog({ module, options, saving, error, report, onClose, onSubmit }) {
  const [semesterId, setSemesterId] = useState('');
  const [studentId, setStudentId] = useState('');
  const isGrades = module === 'grades';
  return <div className="dialog-backdrop" role="presentation">
    <section className="dialog-card" role="dialog" aria-modal="true" aria-labelledby="assessment-generate-title">
      <div className="dialog-heading">
        <div><span className="eyebrow">{isGrades ? 'GRADE CALCULATION' : 'TRANSCRIPT GENERATION'}</span><h2 id="assessment-generate-title">{isGrades ? 'Recalculate grades' : 'Generate or refresh transcripts'}</h2></div>
        <button type="button" className="icon-btn" onClick={onClose} disabled={saving} aria-label="Close form"><X size={19}/></button>
      </div>
      <form className="phase4-form" onSubmit={(event) => { event.preventDefault(); if (semesterId) onSubmit({ semester_id: Number(semesterId), ...(studentId ? { student_id: Number(studentId) } : {}) }); }}>
        <label>Semester<select value={semesterId} onChange={(event) => setSemesterId(event.target.value)} required>
          <option value="">Select semester</option>{(options.semesters || []).map((semester) => <option key={semester.semester_id} value={semester.semester_id}>{optionLabel(semester, 'semesters')}</option>)}
        </select></label>
        <label>Student (optional)<select value={studentId} onChange={(event) => setStudentId(event.target.value)}>
          <option value="">All students</option>{(options.students || []).map((student) => <option key={student.student_id} value={student.student_id}>{optionLabel(student, 'students')}</option>)}
        </select></label>
        {isGrades && <p className="phase4-context phase4-wide">A grade is updated only when the student is registered and marks exist for every exam in that course and semester.</p>}
        {!isGrades && <p className="phase4-context phase4-wide">A transcript is refreshed only when grades exist for every course the student registered for in the selected semester. GPA and CGPA follow the existing seed.sql semester average formula.</p>}
        {error && <div className="alert form-alert" role="alert">{error}</div>}
        {report && <div className="phase5-report phase4-wide" role="status">
          <strong>{report.refreshed ?? report.updated ?? 0} records updated.</strong>
          {report.incomplete?.length > 0 && <p>{report.incomplete.length} student/course record(s) were skipped because required result data is incomplete.</p>}
        </div>}
        <div className="dialog-actions">
          <button type="button" className="secondary-btn" onClick={onClose} disabled={saving}>Close</button>
          <button type="submit" className="primary-btn compact" disabled={saving || !semesterId}>
            {saving ? <><LoaderCircle className="spin" size={16}/> Processing…</> : isGrades ? 'Recalculate grades' : 'Generate / refresh'}
          </button>
        </div>
      </form>
    </section>
  </div>;
}

function DeleteDialog({ record, deleting, error, onClose, onConfirm }) {
  const exam = record.exam_type ? `${record.course_code} · ${record.semester_name} · ${record.exam_type}` : null;
  return <div className="dialog-backdrop" role="presentation">
    <section className="dialog-card confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="assessment-delete-title">
      <div className="dialog-heading">
        <div><span className="eyebrow">CONFIRM DELETION</span><h2 id="assessment-delete-title">Remove {exam ? 'exam' : 'mark'}?</h2></div>
        <button type="button" className="icon-btn" onClick={onClose} disabled={deleting} aria-label="Close confirmation"><X size={19}/></button>
      </div>
      <p><strong>{exam || `${record.student_name} · ${record.course_code} · ${record.exam_type}`}</strong> will be removed only when no dependent marks, grades, or transcripts exist. Dependent records will not be deleted.</p>
      {error && <div className="alert" role="alert">{error}</div>}
      <div className="dialog-actions">
        <button type="button" className="secondary-btn" onClick={onClose} disabled={deleting}>Cancel</button>
        <button type="button" className="danger-btn" onClick={onConfirm} disabled={deleting}>
          {deleting ? <><LoaderCircle className="spin" size={16}/> Deleting…</> : 'Confirm removal'}
        </button>
      </div>
    </section>
  </div>;
}

export default function AssessmentManagementPage({ module }) {
  const config = configs[module];
  const [rows, setRows] = useState([]);
  const [options, setOptions] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState({});
  const [formRecord, setFormRecord] = useState(null);
  const [formOpen, setFormOpen] = useState(false);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleteRecord, setDeleteRecord] = useState(null);
  const [deleteError, setDeleteError] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [generateOpen, setGenerateOpen] = useState(false);
  const [generationError, setGenerationError] = useState('');
  const [generationReport, setGenerationReport] = useState(null);
  const [success, setSuccess] = useState('');

  async function load() {
    setLoading(true);
    setError('');
    try {
      const [listResponse, ...optionResponses] = await Promise.all([
        api.get(`/admin/${config.endpoint}`),
        ...config.options.map((name) => api.get(optionEndpoints[name]))
      ]);
      if (!Array.isArray(listResponse.data)) throw new Error(`${config.title} API response was not a list`);
      const nextOptions = {};
      optionResponses.forEach((response, index) => {
        const name = config.options[index];
        if (!Array.isArray(response.data)) throw new Error(`${name} API response was not a list`);
        nextOptions[name] = response.data;
      });
      setRows(listResponse.data);
      setOptions(nextOptions);
    } catch (requestError) {
      setError(messageFrom(requestError, `Unable to load ${config.title.toLowerCase()}.`));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, [module]);

  const visibleRows = useMemo(() => {
    const term = search.trim().toLocaleLowerCase();
    return rows.filter((row) => {
      const matchesSearch = !term || config.columns.some(([field]) => String(row[field] ?? '').toLocaleLowerCase().includes(term));
      const matchesFilters = config.filters.every((field) => !filters[field] || String(row[field]) === filters[field]);
      return matchesSearch && matchesFilters;
    });
  }, [config, filters, rows, search]);

  function setFilter(field, value) {
    setFilters((current) => ({
      ...current,
      [field]: value,
      ...(field === 'semester_id' && module === 'marks' ? { course_id: '', exam_type: '' } : {}),
      ...(field === 'course_id' && module === 'marks' ? { exam_type: '' } : {})
    }));
  }

  async function saveRecord(payload) {
    setSaving(true);
    setFormError('');
    try {
      if (formRecord) {
        await api.put(recordPath(module, formRecord), payload);
        setSuccess(`${config.singular} updated successfully.`);
      } else {
        await api.post(`/admin/${config.endpoint}`, payload);
        setSuccess(`${config.singular} created successfully.`);
      }
      setFormOpen(false);
      await load();
    } catch (requestError) {
      setFormError(messageFrom(requestError, `Unable to save ${config.singular}.`));
    } finally {
      setSaving(false);
    }
  }

  async function removeRecord() {
    setDeleting(true);
    setDeleteError('');
    try {
      await api.delete(recordPath(module, deleteRecord));
      setSuccess(`${config.singular} removed successfully.`);
      setDeleteRecord(null);
      await load();
    } catch (requestError) {
      setDeleteError(messageFrom(requestError, `Unable to remove ${config.singular}.`));
    } finally {
      setDeleting(false);
    }
  }

  async function generate(payload) {
    setSaving(true);
    setGenerationError('');
    setGenerationReport(null);
    try {
      const endpoint = module === 'grades' ? '/admin/grades/recalculate' : '/admin/transcripts/generate';
      const response = await api.post(endpoint, payload);
      setGenerationReport(response.data);
      setSuccess(module === 'grades' ? 'Grade recalculation completed.' : 'Transcript generation completed.');
      await load();
    } catch (requestError) {
      setGenerationError(messageFrom(requestError, 'Unable to process academic results.'));
    } finally {
      setSaving(false);
    }
  }

  const title = config.title;
  return <section className="academic-module-page">
    <header className="academic-page-header">
      <div><nav className="breadcrumb" aria-label="Breadcrumb"><span>University ERP</span><span aria-hidden="true">›</span><span>Administration</span><span aria-hidden="true">›</span><strong>{module === 'marks' ? 'Marks Management' : `${title} Management`}</strong></nav><span className="eyebrow">ADMINISTRATION</span><h1>{module === 'marks' ? 'Marks Management' : `${title} Management`}</h1><p>{module === 'grades'
        ? 'Calculate or safely refresh grades using complete exam marks for registered courses.'
        : module === 'transcripts'
          ? 'Generate transcripts only after registered-course grades are complete.'
          : module === 'marks'
            ? 'Record and review marks only for students registered in the selected course and semester.'
          : `Manage ${title.toLowerCase()} using existing student registrations and exam records.`}</p></div>
      {['examinations', 'marks'].includes(module)
        ? <button type="button" className="primary-btn compact" onClick={() => { setFormRecord(null); setFormError(''); setFormOpen(true); }}><Plus size={17}/> Add {config.singular}</button>
        : <button type="button" className="primary-btn compact" onClick={() => { setGenerationError(''); setGenerationReport(null); setGenerateOpen(true); }}><RefreshCw size={16}/> {module === 'grades' ? 'Recalculate grades' : 'Generate transcripts'}</button>}
    </header>
    {success && <div className="success-message" role="status">{success}</div>}
    {error && <div className="alert" role="alert">{error}<button type="button" className="inline-button" onClick={load}>Retry</button></div>}
    <article className="panel academic-list-panel">
      <div className="academic-list-toolbar phase4-toolbar">
        <div><h2>{title}</h2><p>{loading ? 'Loading records…' : `${visibleRows.length} of ${rows.length} records`}</p></div>
        <div className="phase4-controls">
          <label className="academic-search"><Search size={17}/><input aria-label={`Search ${title.toLowerCase()}`} value={search} onChange={(event) => setSearch(event.target.value)} placeholder={`Search ${title.toLowerCase()}`} /></label>
          {config.filters.includes('semester_id') && <label className="academic-filter">Semester
            <select aria-label="Filter by semester" value={filters.semester_id || ''} onChange={(event) => setFilter('semester_id', event.target.value)}>
              <option value="">All semesters</option>{(options.semesters || []).map((semester) => <option key={semester.semester_id} value={semester.semester_id}>{optionLabel(semester, 'semesters')}</option>)}
            </select>
          </label>}
          {config.filters.includes('course_id') && <label className="academic-filter">Course
            <select aria-label="Filter by course" value={filters.course_id || ''} onChange={(event) => setFilter('course_id', event.target.value)}>
              <option value="">All courses</option>{(options.courses || []).map((course) => <option key={course.course_id} value={course.course_id}>{optionLabel(course, 'courses')}</option>)}
            </select>
          </label>}
          {config.filters.includes('exam_type') && <label className="academic-filter">Exam
            <select aria-label="Filter by exam" value={filters.exam_type || ''} onChange={(event) => setFilter('exam_type', event.target.value)}>
              <option value="">All exams</option>{Array.from(new Set(rows.map((row) => row.exam_type))).filter(Boolean).map((examType) => <option key={examType} value={examType}>{examType}</option>)}
            </select>
          </label>}
        </div>
      </div>
      {loading ? <div className="empty"><LoaderCircle className="spin" size={20}/> Loading {title.toLowerCase()}…</div>
        : error ? null
          : visibleRows.length === 0 ? <div className="empty">{rows.length ? 'No records match your search or filters.' : `No ${title.toLowerCase()} found.`}</div>
            : <div className="table-wrap academic-table-wrap"><table className="academic-table phase5-table">
              <thead><tr>{config.columns.map(([, label]) => <th key={label}>{label}</th>)}{['examinations', 'marks'].includes(module) && <th>Actions</th>}</tr></thead>
              <tbody>{visibleRows.map((row) => <tr key={rowKey(module, row)}>
                {config.columns.map(([field]) => <td key={field}>{formatValue(row[field], field)}</td>)}
                {['examinations', 'marks'].includes(module) && <td><div className="row-actions">
                  <button type="button" className="phase6-action" title={`Edit ${config.singular}`} aria-label={`Edit ${config.singular}`} onClick={() => { setFormRecord(row); setFormError(''); setFormOpen(true); }}><Pencil size={15}/><span>Edit</span></button>
                  <button type="button" className="phase6-action danger" title={`Delete ${config.singular}`} aria-label={`Delete ${config.singular}`} onClick={() => { setDeleteRecord(row); setDeleteError(''); }}><Trash2 size={15}/><span>Delete</span></button>
                </div></td>}
              </tr>)}</tbody>
            </table></div>}
    </article>
    {formOpen && <FormDialog key={formRecord ? rowKey(module, formRecord) : 'create'} module={module} record={formRecord} options={options} saving={saving} error={formError} onClose={() => setFormOpen(false)} onSubmit={saveRecord}/>}
    {deleteRecord && <DeleteDialog record={deleteRecord} deleting={deleting} error={deleteError} onClose={() => setDeleteRecord(null)} onConfirm={removeRecord}/>}
    {generateOpen && <GenerateDialog module={module} options={options} saving={saving} error={generationError} report={generationReport} onClose={() => setGenerateOpen(false)} onSubmit={generate}/>}
  </section>;
}
