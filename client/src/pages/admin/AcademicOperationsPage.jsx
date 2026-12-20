import { useEffect, useMemo, useState } from 'react';
import { Eye, LoaderCircle, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import api from '../../services/api';

const configs = {
  courses: {
    title: 'Courses',
    singular: 'Course',
    endpoint: 'courses',
    options: ['departments'],
    columns: [
      ['code', 'Code'], ['title', 'Title'], ['credit', 'Credit'],
      ['department_name', 'Department'], ['faculty_name', 'Faculty'], ['campus_name', 'Campus']
    ],
    filterFields: ['dept_id']
  },
  curricula: {
    title: 'Curriculum',
    singular: 'Curriculum mapping',
    plural: 'curriculum mappings',
    endpoint: 'curricula',
    options: ['programs', 'semesters', 'courses'],
    columns: [
      ['program_name', 'Program'], ['semester_name', 'Semester'],
      ['course_code', 'Course code'], ['course_title', 'Course'],
      ['credit', 'Credit'], ['course_department_name', 'Course department']
    ],
    filterFields: ['program_id', 'semester_id', 'course_id']
  },
  sections: {
    title: 'Sections',
    singular: 'Section',
    endpoint: 'sections',
    options: ['courses', 'semesters', 'programs'],
    columns: [
      ['course_code', 'Course code'], ['course_title', 'Course'],
      ['semester_name', 'Semester'], ['program_name', 'Program'],
      ['department_name', 'Department'], ['capacity', 'Capacity']
    ],
    filterFields: ['course_id', 'semester_id', 'program_id']
  },
  schedules: {
    title: 'Class Schedules',
    singular: 'Class schedule',
    endpoint: 'schedules',
    options: ['courses', 'semesters', 'rooms'],
    columns: [
      ['course_code', 'Course code'], ['course_title', 'Course'],
      ['semester_name', 'Semester'], ['start_time', 'Start time'],
      ['end_time', 'End time'], ['room_no', 'Room']
    ],
    filterFields: ['semester_id', 'course_id', 'room_id']
  }
};

const optionConfig = {
  departments: { endpoint: 'departments', id: 'dept_id' },
  programs: { endpoint: 'programs', id: 'program_id' },
  semesters: { endpoint: 'semesters', id: 'semester_id' },
  courses: { endpoint: 'courses', id: 'course_id' },
  rooms: { endpoint: 'rooms', id: 'room_id' }
};

function errorMessage(error, fallback) {
  return error.response?.data?.message || fallback;
}

function itemLabel(option, type) {
  if (type === 'courses') return `${option.code} · ${option.title}`;
  if (type === 'departments') return `${option.name}${option.code ? ` (${option.code})` : ''}`;
  if (type === 'rooms') return `${option.room_no}${option.capacity ? ` · Capacity ${option.capacity}` : ''}`;
  return option.name;
}

function recordTitle(module, record) {
  if (module === 'courses') return `${record.code} · ${record.title}`;
  if (module === 'curricula') return `${record.program_name} · ${record.semester_name} · ${record.course_code}`;
  if (module === 'sections') return `${record.course_code} · ${record.semester_name}`;
  return `${record.course_code} · ${record.semester_name} · ${record.start_time}`;
}

function formatValue(field, value) {
  if (value === null || value === undefined || value === '') return '—';
  if (field.endsWith('_time')) return String(value).slice(0, 8);
  return String(value);
}

function recordPath(module, record) {
  if (module === 'courses') return `/admin/courses/${record.course_id}`;
  if (module === 'sections') return `/admin/sections/${record.course_id}/${record.semester_id}`;
  if (module === 'schedules') {
    return `/admin/schedules/${record.course_id}/${record.semester_id}/${encodeURIComponent(record.start_time)}/${record.room_id}`;
  }
  return `/admin/curricula/${record.program_id}/${record.course_id}/${record.semester_id}`;
}

function OperationsFormDialog({ module, record, options, saving, error, onClose, onSubmit }) {
  const [values, setValues] = useState(() => {
    const initial = {};
    for (const field of ['dept_id', 'code', 'title', 'credit', 'program_id', 'semester_id', 'course_id', 'capacity', 'room_id', 'start_time', 'end_time']) {
      initial[field] = record?.[field] ?? '';
    }
    if (record?.start_time) initial.start_time = String(record.start_time).slice(0, 5);
    if (record?.end_time) initial.end_time = String(record.end_time).slice(0, 5);
    return initial;
  });
  const [validationError, setValidationError] = useState('');
  const editing = Boolean(record);
  const semestersForProgram = options.semesters?.filter((semester) => String(semester.program_id) === String(values.program_id)) || [];
  const selectedProgram = options.programs?.find((program) => String(program.program_id) === String(values.program_id));
  const selectedSemester = options.semesters?.find((semester) => String(semester.semester_id) === String(values.semester_id));
  const selectedCourse = options.courses?.find((course) => String(course.course_id) === String(values.course_id));

  function update(event) {
    const { name, value } = event.target;
    setValues((current) => ({ ...current, [name]: value, ...(name === 'program_id' ? { semester_id: '' } : {}) }));
    setValidationError('');
  }

  function submit(event) {
    event.preventDefault();
    if (module === 'courses') {
      const credit = Number(values.credit);
      if (!Number.isFinite(credit) || credit <= 0 || credit > 99.9 || Math.abs(credit * 10 - Math.round(credit * 10)) > 1e-8) {
        setValidationError('Credit must be positive, no greater than 99.9, and have at most one decimal place.');
        return;
      }
    }
    if ((module === 'sections' || module === 'schedules') && !editing) {
      if (!values.course_id || !values.semester_id) {
        setValidationError('Select both a course and a semester.');
        return;
      }
    }
    if (module === 'sections' && (!Number.isSafeInteger(Number(values.capacity)) || Number(values.capacity) <= 0)) {
      setValidationError('Capacity must be a positive whole number.');
      return;
    }
    if (module === 'schedules' && values.end_time <= values.start_time) {
      setValidationError('End time must be later than start time.');
      return;
    }
    if (module === 'curricula' && (!values.program_id || !values.semester_id || !values.course_id)) {
      setValidationError('Select a program, its semester, and a course.');
      return;
    }

    let payload;
    if (module === 'courses') {
      payload = { dept_id: Number(values.dept_id), code: values.code.trim(), title: values.title.trim(), credit: Number(values.credit) };
    } else if (module === 'curricula') {
      payload = { program_id: Number(values.program_id), semester_id: Number(values.semester_id), course_id: Number(values.course_id) };
    } else if (module === 'sections') {
      payload = editing
        ? { capacity: Number(values.capacity) }
        : { course_id: Number(values.course_id), semester_id: Number(values.semester_id), capacity: Number(values.capacity) };
    } else {
      payload = {
        course_id: Number(values.course_id),
        semester_id: Number(values.semester_id),
        room_id: Number(values.room_id),
        start_time: values.start_time,
        end_time: values.end_time
      };
    }
    onSubmit(payload);
  }

  function selectField(name, label, list, type, disabled = false) {
    return <label key={name}>{label}
      <select name={name} value={values[name] ?? ''} onChange={update} required disabled={disabled}>
        <option value="">Select {label.toLowerCase()}</option>
        {list.map((option) => <option key={option[optionConfig[type].id]} value={option[optionConfig[type].id]}>{itemLabel(option, type)}</option>)}
      </select>
    </label>;
  }

  return <div className="dialog-backdrop" role="presentation">
    <section className="dialog-card" role="dialog" aria-modal="true" aria-labelledby="operations-form-title">
      <div className="dialog-heading">
        <div><span className="eyebrow">ACADEMIC MANAGEMENT</span><h2 id="operations-form-title">{editing ? `Edit ${configs[module].singular.toLowerCase()}` : `Add ${configs[module].singular.toLowerCase()}`}</h2></div>
        <button type="button" className="icon-btn" onClick={onClose} disabled={saving} aria-label="Close form"><X size={19}/></button>
      </div>
      <form className="phase4-form" onSubmit={submit}>
        {module === 'courses' && <>
          {selectField('dept_id', 'Department', options.departments || [], 'departments')}
          <label>Course code<input name="code" value={values.code} onChange={update} maxLength={20} required /></label>
          <label>Title<input name="title" value={values.title} onChange={update} maxLength={100} required /></label>
          <label>Credit<input name="credit" type="number" min="0.1" max="99.9" step="0.1" value={values.credit} onChange={update} required /></label>
          {values.dept_id && <p className="phase4-context">{options.departments.find((department) => String(department.dept_id) === String(values.dept_id))?.name}</p>}
        </>}
        {module === 'curricula' && <>
          {selectField('program_id', 'Program', options.programs || [], 'programs')}
          {selectField('semester_id', 'Semester', semestersForProgram, 'semesters', !values.program_id)}
          {selectField('course_id', 'Course', options.courses || [], 'courses')}
          {selectedProgram && <p className="phase4-context">Program: {selectedProgram.name}{selectedProgram.department_name ? ` · Department: ${selectedProgram.department_name}` : ''}{selectedSemester ? ` → Semester: ${selectedSemester.name}` : ''}{selectedCourse ? ` · Course: ${selectedCourse.code} (${selectedCourse.title})` : ''}</p>}
        </>}
        {module === 'sections' && <>
          {selectField('course_id', 'Course', options.courses || [], 'courses', editing)}
          {selectField('semester_id', 'Semester', options.semesters || [], 'semesters', editing)}
          <label>Capacity<input name="capacity" type="number" min="1" step="1" value={values.capacity} onChange={update} required /></label>
          {selectedCourse && selectedSemester && <p className="phase4-context">{selectedCourse.code} · {selectedSemester.name}</p>}
        </>}
        {module === 'schedules' && <>
          {selectField('course_id', 'Course', options.courses || [], 'courses')}
          {selectField('semester_id', 'Semester', options.semesters || [], 'semesters')}
          {selectField('room_id', 'Room', options.rooms || [], 'rooms')}
          <label>Start time<input name="start_time" type="time" value={values.start_time} onChange={update} required /></label>
          <label>End time<input name="end_time" type="time" value={values.end_time} onChange={update} required /></label>
          <p className="phase4-context phase4-wide">The current schema has no weekday field; schedules cannot identify recurring class days or support reliable weekly room-conflict detection.</p>
        </>}
        {(validationError || error) && <div className="alert form-alert" role="alert">{validationError || error}</div>}
        <div className="dialog-actions">
          <button type="button" className="secondary-btn" onClick={onClose} disabled={saving}>Cancel</button>
          <button type="submit" className="primary-btn compact" disabled={saving}>
            {saving ? <><LoaderCircle className="spin" size={16}/> Saving…</> : editing ? 'Save changes' : `Create ${configs[module].singular.toLowerCase()}`}
          </button>
        </div>
      </form>
    </section>
  </div>;
}

function RecordDetailsDialog({ config, record, onClose }) {
  return <div className="dialog-backdrop" role="presentation">
    <section className="dialog-card profile-dialog" role="dialog" aria-modal="true" aria-labelledby="operations-details-title">
      <div className="dialog-heading">
        <div><span className="eyebrow">RECORD DETAILS</span><h2 id="operations-details-title">{recordTitle(config.endpoint, record)}</h2></div>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Close details"><X size={19}/></button>
      </div>
      <dl className="profile-details">
        {config.columns.map(([field, label]) => <div key={field}><dt>{label}</dt><dd>{formatValue(field, record[field])}</dd></div>)}
        {config.endpoint === 'courses' && <div><dt>Course ID</dt><dd>{record.course_id}</dd></div>}
        {config.endpoint === 'sections' && <div><dt>Composite key</dt><dd>{record.course_id} / {record.semester_id}</dd></div>}
      </dl>
      <div className="dialog-actions"><button type="button" className="secondary-btn" onClick={onClose}>Close</button></div>
    </section>
  </div>;
}

function DeleteDialog({ config, record, deleting, error, onClose, onConfirm }) {
  return <div className="dialog-backdrop" role="presentation">
    <section className="dialog-card confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="operations-delete-title">
      <div className="dialog-heading">
        <div><span className="eyebrow">CONFIRM DELETION</span><h2 id="operations-delete-title">Remove {config.singular.toLowerCase()}?</h2></div>
        <button type="button" className="icon-btn" onClick={onClose} disabled={deleting} aria-label="Close confirmation"><X size={19}/></button>
      </div>
      <p><strong>{recordTitle(config.endpoint, record)}</strong> will be removed only if it has no dependent academic records. Existing dependencies will not be deleted.</p>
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

export default function AcademicOperationsPage({ module }) {
  const config = configs[module];
  const [rows, setRows] = useState([]);
  const [options, setOptions] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [filters, setFilters] = useState({});
  const [formRecord, setFormRecord] = useState(null);
  const [formOpen, setFormOpen] = useState(false);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [details, setDetails] = useState(null);
  const [deleteRecord, setDeleteRecord] = useState(null);
  const [deleteError, setDeleteError] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [success, setSuccess] = useState('');

  async function load() {
    setLoading(true);
    setError('');
    try {
      const [listResponse, ...optionResponses] = await Promise.all([
        api.get(`/admin/${config.endpoint}`),
        ...config.options.map((name) => api.get(`/admin/${optionConfig[name].endpoint}`))
      ]);
      if (!Array.isArray(listResponse.data)) throw new Error(`${config.title} API response was not a list`);
      const nextOptions = {};
      optionResponses.forEach((response, index) => {
        if (!Array.isArray(response.data)) throw new Error(`${config.options[index]} API response was not a list`);
        nextOptions[config.options[index]] = response.data;
      });
      setRows(listResponse.data);
      setOptions(nextOptions);
    } catch (requestError) {
      setError(errorMessage(requestError, `Unable to load ${config.title.toLowerCase()}.`));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, [module]);

  const visibleRows = useMemo(() => {
    const term = query.trim().toLocaleLowerCase();
    return rows.filter((record) => {
      const searchValues = config.columns.map(([field]) => String(record[field] ?? '').toLocaleLowerCase());
      const matchesSearch = !term || searchValues.some((value) => value.includes(term));
      const matchesFilters = config.filterFields.every((field) => !filters[field] || String(record[field]) === filters[field]);
      return matchesSearch && matchesFilters;
    });
  }, [config, filters, query, rows]);

  function setFilter(field, value) {
    setFilters((current) => ({ ...current, [field]: value, ...(field === 'program_id' ? { semester_id: '' } : {}) }));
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
      setFormError(errorMessage(requestError, `Unable to save ${config.singular.toLowerCase()}.`));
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
      setDeleteError(errorMessage(requestError, `Unable to remove ${config.singular.toLowerCase()}.`));
    } finally {
      setDeleting(false);
    }
  }

  const semesterFilterOptions = module === 'curricula' && filters.program_id
    ? (options.semesters || []).filter((semester) => String(semester.program_id) === filters.program_id)
    : options.semesters || [];

  return <section className="academic-module-page">
    <header className="academic-page-header">
      <div><span className="eyebrow">ADMINISTRATION</span><h1>{config.title} Management</h1><p>{module === 'schedules'
        ? 'Manage section schedules and room assignments.'
        : module === 'curricula'
          ? 'Map courses into the semesters of each program.'
          : `Manage ${config.title.toLowerCase()} using existing academic records.`}</p></div>
      {module !== 'curricula' && <button type="button" className="primary-btn compact" onClick={() => {setFormRecord(null);setFormError('');setSuccess('');setFormOpen(true);}}><Plus size={17}/> Add {config.singular.toLowerCase()}</button>}
      {module === 'curricula' && <button type="button" className="primary-btn compact" onClick={() => {setFormRecord(null);setFormError('');setSuccess('');setFormOpen(true);}}><Plus size={17}/> Add course mapping</button>}
    </header>
    {module === 'schedules' && <div className="phase4-schema-note" role="note">The existing schema has no weekday column. A schedule records a time and room, but cannot state the recurring class day or support reliable weekly room-conflict detection.</div>}
    {success && <div className="success-message" role="status">{success}</div>}
    {error && <div className="alert" role="alert">{error}<button type="button" className="inline-button" onClick={load}>Retry</button></div>}
    <article className="panel academic-list-panel">
      <div className="academic-list-toolbar phase4-toolbar">
        <div><h2>{config.title}</h2><p>{loading ? 'Loading records…' : `${visibleRows.length} of ${rows.length} ${rows.length === 1 ? config.singular.toLowerCase() : config.plural || config.title.toLowerCase()}`}</p></div>
        <div className={`phase4-controls phase4-controls-${module}`}>
          <label className="academic-search"><Search size={17}/><input aria-label={`Search ${config.title.toLowerCase()}`} value={query} onChange={(event) => setQuery(event.target.value)} placeholder={`Search ${config.title.toLowerCase()}`} /></label>
          {module === 'courses' && <label className="academic-filter">Department
            <select aria-label="Filter by department" value={filters.dept_id || ''} onChange={(event) => setFilter('dept_id', event.target.value)}>
              <option value="">All departments</option>{(options.departments || []).map((department) => <option key={department.dept_id} value={department.dept_id}>{itemLabel(department, 'departments')}</option>)}
            </select>
          </label>}
          {(module === 'curricula' || module === 'sections') && <>
            <label className="academic-filter">Program
              <select aria-label="Filter by program" value={filters.program_id || ''} onChange={(event) => setFilter('program_id', event.target.value)}>
                <option value="">All programs</option>{(options.programs || []).map((program) => <option key={program.program_id} value={program.program_id}>{program.name}</option>)}
              </select>
            </label>
            <label className="academic-filter">Semester
              <select aria-label="Filter by semester" value={filters.semester_id || ''} onChange={(event) => setFilter('semester_id', event.target.value)}>
                <option value="">All semesters</option>{semesterFilterOptions.map((semester) => <option key={semester.semester_id} value={semester.semester_id}>{semester.name}</option>)}
              </select>
            </label>
          </>}
          {module === 'curricula' && <label className="academic-filter">Course
            <select aria-label="Filter by course" value={filters.course_id || ''} onChange={(event) => setFilter('course_id', event.target.value)}>
              <option value="">All courses</option>{(options.courses || []).map((course) => <option key={course.course_id} value={course.course_id}>{itemLabel(course, 'courses')}</option>)}
            </select>
          </label>}
          {(module === 'sections' || module === 'schedules') && <label className="academic-filter">Course
            <select aria-label="Filter by course" value={filters.course_id || ''} onChange={(event) => setFilter('course_id', event.target.value)}>
              <option value="">All courses</option>{(options.courses || []).map((course) => <option key={course.course_id} value={course.course_id}>{itemLabel(course, 'courses')}</option>)}
            </select>
          </label>}
          {module === 'schedules' && <>
            <label className="academic-filter">Semester
              <select aria-label="Filter by semester" value={filters.semester_id || ''} onChange={(event) => setFilter('semester_id', event.target.value)}>
                <option value="">All semesters</option>{(options.semesters || []).map((semester) => <option key={semester.semester_id} value={semester.semester_id}>{semester.name}</option>)}
              </select>
            </label>
            <label className="academic-filter">Room
              <select aria-label="Filter by room" value={filters.room_id || ''} onChange={(event) => setFilter('room_id', event.target.value)}>
                <option value="">All rooms</option>{(options.rooms || []).map((room) => <option key={room.room_id} value={room.room_id}>{itemLabel(room, 'rooms')}</option>)}
              </select>
            </label>
          </>}
        </div>
      </div>
      {loading ? <div className="empty"><LoaderCircle className="spin" size={20}/> Loading {config.title.toLowerCase()}…</div>
        : error ? null
          : visibleRows.length === 0 ? <div className="empty">{rows.length ? 'No records match your search or filters.' : `No ${config.title.toLowerCase()} found.`}</div>
            : <div className="table-wrap academic-table-wrap"><table className="academic-table phase4-table">
              <thead><tr>{config.columns.map(([, label]) => <th key={label}>{label}</th>)}<th>Actions</th></tr></thead>
              <tbody>{visibleRows.map((record) => <tr key={recordPath(module, record)}>
                {config.columns.map(([field]) => <td key={field}>{formatValue(field, record[field])}</td>)}
                <td><div className="row-actions">
                  <button type="button" className="icon-btn" aria-label={`View ${recordTitle(module, record)} details`} onClick={() => setDetails(record)}><Eye size={16}/></button>
                  {module !== 'curricula' && <button type="button" className="icon-btn" aria-label={`Edit ${recordTitle(module, record)}`} onClick={() => {setFormRecord(record);setFormError('');setSuccess('');setFormOpen(true);}}><Pencil size={16}/></button>}
                  <button type="button" className="icon-btn danger-icon" aria-label={`Remove ${recordTitle(module, record)}`} onClick={() => {setDeleteRecord(record);setDeleteError('');}}><Trash2 size={16}/></button>
                </div></td>
              </tr>)}</tbody>
            </table></div>}
    </article>
    {formOpen && <OperationsFormDialog key={formRecord ? recordPath(module, formRecord) : 'create'} module={module} record={formRecord} options={options} saving={saving} error={formError} onClose={() => setFormOpen(false)} onSubmit={saveRecord}/>}
    {details && <RecordDetailsDialog config={config} record={details} onClose={() => setDetails(null)}/>}
    {deleteRecord && <DeleteDialog config={config} record={deleteRecord} deleting={deleting} error={deleteError} onClose={() => setDeleteRecord(null)} onConfirm={removeRecord}/>}
  </section>;
}
