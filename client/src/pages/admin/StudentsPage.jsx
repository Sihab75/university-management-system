import { useEffect, useMemo, useState } from 'react';
import { Eye, KeyRound, LoaderCircle, Pencil, Plus, Search, UserX, X } from 'lucide-react';
import api from '../../services/api';

function messageFromError(error, fallback) {
  return error.response?.data?.message || fallback;
}

function dateInputValue(value) {
  return value ? String(value).slice(0, 10) : '';
}

function StudentFormDialog({ student, batches, saving, error, onClose, onSubmit }) {
  const editing = Boolean(student);
  const [values, setValues] = useState(() => ({
    name: student?.name || '',
    email: student?.email || '',
    phone: student?.phone || '',
    student_id_no: student?.student_id_no || '',
    batch_id: student?.batch_id ? String(student.batch_id) : '',
    admission_date: dateInputValue(student?.admission_date),
    password: ''
  }));
  const [validationError, setValidationError] = useState('');

  function updateField(event) {
    setValues((current) => ({ ...current, [event.target.name]: event.target.value }));
    setValidationError('');
  }

  function submit(event) {
    event.preventDefault();
    if (!editing && values.password.length < 8) {
      setValidationError('Initial password must be at least 8 characters.');
      return;
    }
    onSubmit({
      name: values.name.trim(),
      email: values.email.trim(),
      phone: values.phone.trim(),
      student_id_no: values.student_id_no.trim(),
      batch_id: Number(values.batch_id),
      admission_date: values.admission_date,
      ...(!editing ? { password: values.password } : {})
    });
  }

  return (
    <div className="dialog-backdrop" role="presentation">
      <section className="dialog-card" role="dialog" aria-modal="true" aria-labelledby="student-form-title">
        <div className="dialog-heading">
          <div>
            <span className="eyebrow">STUDENT MANAGEMENT</span>
            <h2 id="student-form-title">{editing ? 'Edit student' : 'Add student'}</h2>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} disabled={saving} aria-label="Close form"><X size={19}/></button>
        </div>
        <form className="student-form" onSubmit={submit}>
          <label>Full name<input name="name" value={values.name} onChange={updateField} maxLength="100" required autoFocus /></label>
          <label>Email address<input name="email" type="email" value={values.email} onChange={updateField} maxLength="100" required /></label>
          <label>Phone <span className="field-note">(optional)</span><input name="phone" type="tel" value={values.phone} onChange={updateField} maxLength="20" /></label>
          <label>Student ID<input name="student_id_no" value={values.student_id_no} onChange={updateField} maxLength="30" required /></label>
          <label>Batch<select name="batch_id" value={values.batch_id} onChange={updateField} required>
            <option value="">Select a batch</option>
            {batches.map((batch) => <option key={batch.batch_id} value={batch.batch_id}>
              {batch.name}{batch.program ? ` · ${batch.program}` : ''}
            </option>)}
          </select></label>
          <label>Admission date<input name="admission_date" type="date" value={values.admission_date} onChange={updateField} required /></label>
          {!editing && <label>Initial password<input name="password" type="password" value={values.password} onChange={updateField} minLength="8" maxLength="72" autoComplete="new-password" required /></label>}
          {(validationError || error) && <div className="alert form-alert" role="alert">{validationError || error}</div>}
          <div className="dialog-actions">
            <button type="button" className="secondary-btn" onClick={onClose} disabled={saving}>Cancel</button>
            <button type="submit" className="primary-btn compact" disabled={saving || !batches.length}>
              {saving ? <><LoaderCircle className="spin" size={16}/> Saving…</> : editing ? 'Save changes' : 'Create student'}
            </button>
          </div>
          {!batches.length && <p className="field-error">No batches are available. Create a batch before adding a student.</p>}
        </form>
      </section>
    </div>
  );
}

function StudentProfileDialog({ student, loading, error, onClose }) {
  return (
    <div className="dialog-backdrop" role="presentation">
      <section className="dialog-card profile-dialog" role="dialog" aria-modal="true" aria-labelledby="student-profile-title">
        <div className="dialog-heading">
          <div><span className="eyebrow">STUDENT PROFILE</span><h2 id="student-profile-title">{loading ? 'Loading profile…' : student?.name || 'Student profile'}</h2></div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close profile"><X size={19}/></button>
        </div>
        {loading ? <div className="empty"><LoaderCircle className="spin" size={20}/> Loading student profile…</div>
          : error ? <div className="alert" role="alert">{error}</div>
            : student && <dl className="profile-details">
              <div><dt>Student ID</dt><dd>{student.student_id_no}</dd></div>
              <div><dt>Email</dt><dd>{student.email}</dd></div>
              <div><dt>Phone</dt><dd>{student.phone || '—'}</dd></div>
              <div><dt>Status</dt><dd>{student.status}</dd></div>
              <div><dt>Department</dt><dd>{student.department_name || '—'}</dd></div>
              <div><dt>Program</dt><dd>{student.program_name || '—'}</dd></div>
              <div><dt>Batch</dt><dd>{student.batch_name || '—'}</dd></div>
              <div><dt>Batch year</dt><dd>{student.batch_year || '—'}</dd></div>
              <div><dt>Faculty</dt><dd>{student.faculty_name || '—'}</dd></div>
              <div><dt>Campus</dt><dd>{student.campus_name || '—'}</dd></div>
              <div><dt>Admission date</dt><dd>{dateInputValue(student.admission_date) || '—'}</dd></div>
            </dl>}
        <div className="dialog-actions"><button type="button" className="secondary-btn" onClick={onClose}>Close</button></div>
      </section>
    </div>
  );
}

function DeactivateDialog({ student, saving, error, onClose, onConfirm }) {
  return (
    <div className="dialog-backdrop" role="presentation">
      <section className="dialog-card confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="deactivate-title">
        <div className="dialog-heading">
          <div><span className="eyebrow">CONFIRM ACCOUNT CHANGE</span><h2 id="deactivate-title">Deactivate student?</h2></div>
          <button type="button" className="icon-btn" onClick={onClose} disabled={saving} aria-label="Close confirmation"><X size={19}/></button>
        </div>
        <p><strong>{student.name}</strong> ({student.student_id_no}) will no longer be able to sign in. Their academic and financial records will remain unchanged.</p>
        {error && <div className="alert" role="alert">{error}</div>}
        <div className="dialog-actions">
          <button type="button" className="secondary-btn" onClick={onClose} disabled={saving}>Cancel</button>
          <button type="button" className="danger-btn" onClick={onConfirm} disabled={saving}>
            {saving ? <><LoaderCircle className="spin" size={16}/> Deactivating…</> : 'Deactivate account'}
          </button>
        </div>
      </section>
    </div>
  );
}

function ResetPasswordDialog({ student, saving, error, onClose, onConfirm }) {
  const [newPassword,setNewPassword] = useState('');
  const [confirmPassword,setConfirmPassword] = useState('');
  const [validationError,setValidationError] = useState('');

  function submit(event) {
    event.preventDefault();
    if (newPassword.length < 8) { setValidationError('New password must be at least 8 characters.'); return; }
    if (newPassword !== confirmPassword) { setValidationError('Passwords must match.'); return; }
    onConfirm(newPassword);
  }

  return <div className="dialog-backdrop" role="presentation">
    <section className="dialog-card confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="student-reset-title">
      <div className="dialog-heading"><div><span className="eyebrow">ACCOUNT SECURITY</span><h2 id="student-reset-title">Reset student password</h2></div>
        <button type="button" className="icon-btn" onClick={onClose} disabled={saving} aria-label="Close password reset"><X size={19}/></button>
      </div>
      <p>Set a replacement password for <strong>{student.name}</strong>. The password will not be shown after it is saved.</p>
      <form className="student-form" onSubmit={submit}>
        <label>New password<input type="password" value={newPassword} onChange={(event)=>{setNewPassword(event.target.value);setValidationError('');}} minLength={8} maxLength={72} required/></label>
        <label>Confirm password<input type="password" value={confirmPassword} onChange={(event)=>{setConfirmPassword(event.target.value);setValidationError('');}} minLength={8} maxLength={72} required/></label>
        {(validationError||error)&&<div className="alert form-alert" role="alert">{validationError||error}</div>}
        <div className="dialog-actions"><button type="button" className="secondary-btn" onClick={onClose} disabled={saving}>Cancel</button>
          <button type="submit" className="primary-btn compact" disabled={saving}>{saving?'Resetting…':'Reset password'}</button></div>
      </form>
    </section>
  </div>;
}

export default function StudentsPage() {
  const [students, setStudents] = useState([]);
  const [batches, setBatches] = useState([]);
  const [query, setQuery] = useState('');
  const [departmentFilter,setDepartmentFilter] = useState('');
  const [programFilter,setProgramFilter] = useState('');
  const [statusFilter,setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState('');
  const [batchError, setBatchError] = useState('');
  const [formStudent, setFormStudent] = useState(null);
  const [formOpen, setFormOpen] = useState(false);
  const [formError, setFormError] = useState('');
  const [savingForm, setSavingForm] = useState(false);
  const [profile, setProfile] = useState(null);
  const [profileOpen, setProfileOpen] = useState(false);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState('');
  const [deactivateStudent, setDeactivateStudent] = useState(null);
  const [deactivateError, setDeactivateError] = useState('');
  const [savingDeactivation, setSavingDeactivation] = useState(false);
  const [success, setSuccess] = useState('');
  const [resetStudent,setResetStudent] = useState(null);
  const [resetError,setResetError] = useState('');
  const [savingReset,setSavingReset] = useState(false);

  async function loadStudents() {
    setLoading(true);
    setListError('');
    try {
      const { data } = await api.get('/admin/students');
      if (!Array.isArray(data)) throw new Error('Student list response was not a list');
      setStudents(data);
    } catch (error) {
      setListError(messageFromError(error, 'Unable to load students.'));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadStudents();
    api.get('/admin/batches')
      .then(({ data }) => {
        if (!Array.isArray(data)) throw new Error('Batch list response was not a list');
        setBatches(data);
      })
      .catch((error) => setBatchError(messageFromError(error, 'Unable to load batches.')));
  }, []);

  const visibleStudents = useMemo(() => {
    const term = query.trim().toLocaleLowerCase();
    return students.filter((student) => {
      const matchesSearch = !term || [student.name, student.email, student.student_id_no]
        .some((value) => String(value || '').toLocaleLowerCase().includes(term));
      const matchesDepartment = !departmentFilter || String(student.dept_id) === departmentFilter;
      const matchesProgram = !programFilter || String(student.program_id) === programFilter;
      const matchesStatus = !statusFilter || String(student.status).toLowerCase() === statusFilter;
      return matchesSearch && matchesDepartment && matchesProgram && matchesStatus;
    });
  }, [departmentFilter, programFilter, query, statusFilter, students]);

  function openCreateForm() {
    setFormStudent(null);
    setFormError(batchError);
    setSuccess('');
    setFormOpen(true);
  }

  function openEditForm(student) {
    setFormStudent(student);
    setFormError(batchError);
    setSuccess('');
    setFormOpen(true);
  }

  async function saveStudent(values) {
    setSavingForm(true);
    setFormError('');
    try {
      if (formStudent) {
        await api.put(`/admin/students/${formStudent.student_id}`, values);
        setSuccess('Student details updated.');
      } else {
        await api.post('/admin/students', values);
        setSuccess('Student account created.');
      }
      setFormOpen(false);
      await loadStudents();
    } catch (error) {
      setFormError(messageFromError(error, 'Unable to save student.'));
    } finally {
      setSavingForm(false);
    }
  }

  async function showProfile(student) {
    setProfile(null);
    setProfileError('');
    setProfileOpen(true);
    setProfileLoading(true);
    try {
      const { data } = await api.get(`/admin/students/${student.student_id}`);
      setProfile(data);
    } catch (error) {
      setProfileError(messageFromError(error, 'Unable to load student profile.'));
    } finally {
      setProfileLoading(false);
    }
  }

  async function deactivate() {
    setSavingDeactivation(true);
    setDeactivateError('');
    try {
      await api.patch(`/admin/students/${deactivateStudent.student_id}/deactivate`);
      setSuccess(`Account for ${deactivateStudent.name} deactivated.`);
      setDeactivateStudent(null);
      await loadStudents();
    } catch (error) {
      setDeactivateError(messageFromError(error, 'Unable to deactivate this account.'));
    } finally {
      setSavingDeactivation(false);
    }
  }

  async function resetPassword(newPassword) {
    setSavingReset(true);
    setResetError('');
    try {
      await api.patch(`/admin/students/${resetStudent.student_id}/password`, { newPassword });
      setSuccess(`Password reset for ${resetStudent.name}.`);
      setResetStudent(null);
    } catch (error) {
      setResetError(messageFromError(error, 'Unable to reset student password.'));
    } finally {
      setSavingReset(false);
    }
  }

  return (
    <section className="students-page">
      <header className="student-page-header">
        <div>
          <nav className="breadcrumb" aria-label="Breadcrumb"><span>University ERP</span><span>›</span><strong>Student Management</strong></nav>
          <span className="eyebrow">ADMINISTRATION</span>
          <h1>Student Management</h1>
          <p>Search student records and manage account details.</p>
        </div>
        <button type="button" className="primary-btn compact add-action" onClick={openCreateForm}><Plus size={17}/><span>Add Student</span></button>
      </header>

      {success && <div className="success-message" role="status">{success}</div>}
      {listError && <div className="alert" role="alert">{listError}<button type="button" className="inline-button" onClick={loadStudents}>Retry</button></div>}

      <article className="panel student-list-panel">
        <div className="student-list-toolbar">
          <div><h2>Students</h2><p>{loading ? 'Loading records…' : `${visibleStudents.length} of ${students.length} student${students.length === 1 ? '' : 's'}`}</p></div>
          <div className="student-list-filters">
            <label className="student-search"><Search size={17}/><input aria-label="Search students" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search name, email, or student ID" /></label>
            <label className="student-filter">Department
              <select value={departmentFilter} onChange={(event)=>setDepartmentFilter(event.target.value)}>
                <option value="">All departments</option>
                {[...new Map(students.filter((student)=>student.dept_id).map((student)=>[student.dept_id,student.department_name])).entries()].map(([id,name])=><option key={id} value={id}>{name}</option>)}
              </select>
            </label>
            <label className="student-filter">Program
              <select value={programFilter} onChange={(event)=>setProgramFilter(event.target.value)}>
                <option value="">All programs</option>
                {[...new Map(students.filter((student)=>student.program_id).map((student)=>[student.program_id,student.program_name])).entries()].map(([id,name])=><option key={id} value={id}>{name}</option>)}
              </select>
            </label>
            <label className="student-filter">Status
              <select value={statusFilter} onChange={(event)=>setStatusFilter(event.target.value)}>
                <option value="">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option>
              </select>
            </label>
          </div>
        </div>
        {loading ? <div className="empty"><LoaderCircle className="spin" size={20}/> Loading students…</div>
          : listError ? null
            : visibleStudents.length === 0 ? <div className="empty">{students.length ? 'No students match your search.' : 'No student records found.'}</div>
              : <div className="table-wrap student-table-wrap"><table className="student-table">
                <thead><tr><th>Student Identity</th><th>Student ID</th><th>Department</th><th>Program</th><th>Batch</th><th>Admission Year</th><th>Status</th><th>Actions</th></tr></thead>
                <tbody>{visibleStudents.map((student) => <tr key={student.student_id}>
                  <td><strong>{student.name}</strong><span className="table-subtext">{student.email}</span></td>
                  <td>{student.student_id_no}</td>
                  <td>{student.department_name || '—'}</td>
                  <td>{student.program_name || '—'}</td>
                  <td>{student.batch_name || '—'}</td>
                  <td>{student.admission_date ? String(student.admission_date).slice(0,4) : '—'}</td>
                  <td><span className={`status-pill ${student.status === 'active' ? 'status-active' : 'status-inactive'}`}>{student.status}</span></td>
                  <td><div className="row-actions">
                    <button type="button" className="table-action" title="View profile" aria-label={`View ${student.name} profile`} onClick={() => showProfile(student)}><Eye size={15}/><span>View</span></button>
                    <button type="button" className="table-action" title="Edit student" aria-label={`Edit ${student.name}`} onClick={() => openEditForm(student)}><Pencil size={15}/><span>Edit</span></button>
                    <button type="button" className="table-action" title="Reset password" aria-label={`Reset password for ${student.name}`} onClick={() => {setResetStudent(student);setResetError('');}}><KeyRound size={15}/><span>Reset</span></button>
                    {student.status === 'active' && <button type="button" className="table-action danger-icon" title="Deactivate account" aria-label={`Deactivate ${student.name}`} onClick={() => {setDeactivateStudent(student);setDeactivateError('');}}><UserX size={15}/><span>Deactivate</span></button>}
                  </div></td>
                </tr>)}</tbody>
              </table></div>}
      </article>

      {formOpen && <StudentFormDialog key={formStudent?.student_id || 'create'} student={formStudent} batches={batches} saving={savingForm} error={formError} onClose={() => setFormOpen(false)} onSubmit={saveStudent}/>}
      {profileOpen && <StudentProfileDialog student={profile} loading={profileLoading} error={profileError} onClose={() => {setProfileOpen(false);setProfile(null);setProfileError('');}}/>}
      {deactivateStudent && <DeactivateDialog student={deactivateStudent} saving={savingDeactivation} error={deactivateError} onClose={() => setDeactivateStudent(null)} onConfirm={deactivate}/>}
      {resetStudent && <ResetPasswordDialog student={resetStudent} saving={savingReset} error={resetError} onClose={() => setResetStudent(null)} onConfirm={resetPassword}/>}
    </section>
  );
}
