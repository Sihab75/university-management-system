import { useEffect, useMemo, useState } from 'react';
import { Eye, KeyRound, LoaderCircle, Pencil, Plus, Search, UserX, X } from 'lucide-react';
import api from '../../services/api';

function messageFromError(error, fallback) {
  return error.response?.data?.message || fallback;
}

function dateInputValue(value) {
  return value ? String(value).slice(0, 10) : '';
}

function TeacherFormDialog({ teacher, departments, departmentsLoading, departmentError, saving, error, onRetryDepartments, onClose, onSubmit }) {
  const editing = Boolean(teacher);
  const [values, setValues] = useState(() => ({
    name: teacher?.name || '',
    email: teacher?.email || '',
    phone: teacher?.phone || '',
    dept_id: teacher?.dept_id ? String(teacher.dept_id) : '',
    designation: teacher?.designation || '',
    joining_date: dateInputValue(teacher?.joining_date),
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
      dept_id: Number(values.dept_id),
      designation: values.designation.trim(),
      joining_date: values.joining_date,
      ...(!editing ? { password: values.password } : {})
    });
  }

  return (
    <div className="dialog-backdrop" role="presentation">
      <section className="dialog-card" role="dialog" aria-modal="true" aria-labelledby="teacher-form-title">
        <div className="dialog-heading">
          <div>
            <span className="eyebrow">TEACHER MANAGEMENT</span>
            <h2 id="teacher-form-title">{editing ? 'Edit teacher' : 'Add teacher'}</h2>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} disabled={saving} aria-label="Close form"><X size={19}/></button>
        </div>
        <form className="teacher-form" onSubmit={submit}>
          <label>Full name<input name="name" value={values.name} onChange={updateField} maxLength="100" required autoFocus /></label>
          <label>Email address<input name="email" type="email" value={values.email} onChange={updateField} maxLength="100" required /></label>
          <label>Phone <span className="field-note">(optional)</span><input name="phone" type="tel" value={values.phone} onChange={updateField} maxLength="20" /></label>
          <label>Department<select name="dept_id" value={values.dept_id} onChange={updateField} required>
            <option value="">{departmentsLoading ? 'Loading departments…' : 'Select a department'}</option>
            {departments.map((department) => <option key={department.dept_id} value={department.dept_id}>
              {department.name}{department.code ? ` (${department.code})` : ''}
            </option>)}
          </select></label>
          <label>Designation<input name="designation" value={values.designation} onChange={updateField} maxLength="60" required /></label>
          <label>Joining date<input name="joining_date" type="date" value={values.joining_date} onChange={updateField} required /></label>
          {!editing && <label>Initial password<input name="password" type="password" value={values.password} onChange={updateField} minLength="8" maxLength="72" autoComplete="new-password" required /></label>}
          {departmentError && <div className="alert form-alert" role="alert">
            {departmentError}<button type="button" className="inline-button" onClick={onRetryDepartments}>Retry departments</button>
          </div>}
          {(validationError || error) && <div className="alert form-alert" role="alert">{validationError || error}</div>}
          <div className="dialog-actions">
            <button type="button" className="secondary-btn" onClick={onClose} disabled={saving}>Cancel</button>
            <button type="submit" className="primary-btn compact" disabled={saving || departmentsLoading || !departments.length}>
              {saving ? <><LoaderCircle className="spin" size={16}/> Saving…</> : editing ? 'Save changes' : 'Create teacher'}
            </button>
          </div>
          {!departments.length && !departmentsLoading && !departmentError && <p className="field-error">No departments are available. Create a department before adding a teacher.</p>}
        </form>
      </section>
    </div>
  );
}

function TeacherProfileDialog({ teacher, loading, error, onRetry, onClose }) {
  return (
    <div className="dialog-backdrop" role="presentation">
      <section className="dialog-card profile-dialog" role="dialog" aria-modal="true" aria-labelledby="teacher-profile-title">
        <div className="dialog-heading">
          <div>
            <span className="eyebrow">TEACHER PROFILE</span>
            <h2 id="teacher-profile-title">{loading ? 'Loading profile…' : teacher?.name || 'Teacher profile'}</h2>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close profile"><X size={19}/></button>
        </div>
        {loading ? <div className="empty"><LoaderCircle className="spin" size={20}/> Loading teacher profile…</div>
          : error ? <div className="alert" role="alert">{error}<button type="button" className="inline-button" onClick={onRetry}>Retry</button></div>
            : teacher && <dl className="profile-details">
              <div><dt>Teacher ID</dt><dd>{teacher.teacher_id}</dd></div>
              <div><dt>Email</dt><dd>{teacher.email}</dd></div>
              <div><dt>Phone</dt><dd>{teacher.phone || '—'}</dd></div>
              <div><dt>Status</dt><dd>{teacher.status}</dd></div>
              <div><dt>Designation</dt><dd>{teacher.designation}</dd></div>
              <div><dt>Department</dt><dd>{teacher.department_name || '—'}{teacher.department_code ? ` (${teacher.department_code})` : ''}</dd></div>
              <div><dt>Faculty</dt><dd>{teacher.faculty_name || '—'}</dd></div>
              <div><dt>Campus</dt><dd>{teacher.campus_name || '—'}</dd></div>
              <div><dt>Joining date</dt><dd>{dateInputValue(teacher.joining_date) || '—'}</dd></div>
            </dl>}
        <div className="dialog-actions"><button type="button" className="secondary-btn" onClick={onClose}>Close</button></div>
      </section>
    </div>
  );
}

function DeactivateTeacherDialog({ teacher, saving, error, onClose, onConfirm }) {
  return (
    <div className="dialog-backdrop" role="presentation">
      <section className="dialog-card confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="teacher-deactivate-title">
        <div className="dialog-heading">
          <div><span className="eyebrow">CONFIRM ACCOUNT CHANGE</span><h2 id="teacher-deactivate-title">Deactivate teacher?</h2></div>
          <button type="button" className="icon-btn" onClick={onClose} disabled={saving} aria-label="Close confirmation"><X size={19}/></button>
        </div>
        <p><strong>{teacher.name}</strong> ({teacher.email}) will no longer be able to sign in. Their department and academic records will remain unchanged.</p>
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

function ResetTeacherPasswordDialog({ teacher, saving, error, onClose, onConfirm }) {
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
    <section className="dialog-card confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="teacher-reset-title">
      <div className="dialog-heading"><div><span className="eyebrow">ACCOUNT SECURITY</span><h2 id="teacher-reset-title">Reset teacher password</h2></div>
        <button type="button" className="icon-btn" onClick={onClose} disabled={saving} aria-label="Close password reset"><X size={19}/></button>
      </div>
      <p>Set a replacement password for <strong>{teacher.name}</strong>. The password will not be shown after it is saved.</p>
      <form className="teacher-form" onSubmit={submit}>
        <label>New password<input type="password" value={newPassword} onChange={(event)=>{setNewPassword(event.target.value);setValidationError('');}} minLength={8} maxLength={72} required/></label>
        <label>Confirm password<input type="password" value={confirmPassword} onChange={(event)=>{setConfirmPassword(event.target.value);setValidationError('');}} minLength={8} maxLength={72} required/></label>
        {(validationError||error)&&<div className="alert form-alert" role="alert">{validationError||error}</div>}
        <div className="dialog-actions"><button type="button" className="secondary-btn" onClick={onClose} disabled={saving}>Cancel</button>
          <button type="submit" className="primary-btn compact" disabled={saving}>{saving?'Resetting…':'Reset password'}</button></div>
      </form>
    </section>
  </div>;
}

export default function TeachersPage() {
  const [teachers, setTeachers] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [departmentsLoading, setDepartmentsLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState('');
  const [departmentError, setDepartmentError] = useState('');
  const [formTeacher, setFormTeacher] = useState(null);
  const [formOpen, setFormOpen] = useState(false);
  const [formError, setFormError] = useState('');
  const [savingForm, setSavingForm] = useState(false);
  const [profileTeacher, setProfileTeacher] = useState(null);
  const [profileId, setProfileId] = useState(null);
  const [profileOpen, setProfileOpen] = useState(false);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState('');
  const [deactivateTeacher, setDeactivateTeacher] = useState(null);
  const [deactivateError, setDeactivateError] = useState('');
  const [savingDeactivation, setSavingDeactivation] = useState(false);
  const [success, setSuccess] = useState('');
  const [resetTeacher,setResetTeacher] = useState(null);
  const [resetError,setResetError] = useState('');
  const [savingReset,setSavingReset] = useState(false);

  async function loadTeachers() {
    setLoading(true);
    setListError('');
    try {
      const { data } = await api.get('/admin/teachers');
      if (!Array.isArray(data)) throw new Error('Teacher list response was not a list');
      setTeachers(data);
    } catch (error) {
      setListError(messageFromError(error, 'Unable to load teachers.'));
    } finally {
      setLoading(false);
    }
  }

  async function loadDepartments() {
    setDepartmentsLoading(true);
    setDepartmentError('');
    try {
      const { data } = await api.get('/admin/departments');
      if (!Array.isArray(data)) throw new Error('Department list response was not a list');
      setDepartments(data);
    } catch (error) {
      setDepartmentError(messageFromError(error, 'Unable to load departments.'));
    } finally {
      setDepartmentsLoading(false);
    }
  }

  useEffect(() => {
    loadTeachers();
    loadDepartments();
  }, []);

  const visibleTeachers = useMemo(() => {
    const term = query.trim().toLocaleLowerCase();
    return teachers.filter((teacher) => {
      const matchesQuery = !term || [teacher.name, teacher.email, teacher.designation]
        .some((value) => String(value || '').toLocaleLowerCase().includes(term));
      const matchesDepartment = !departmentFilter || String(teacher.dept_id) === departmentFilter;
      return matchesQuery && matchesDepartment;
    });
  }, [departmentFilter, query, teachers]);

  function openCreateForm() {
    setFormTeacher(null);
    setFormError('');
    setSuccess('');
    setFormOpen(true);
  }

  function openEditForm(teacher) {
    setFormTeacher(teacher);
    setFormError('');
    setSuccess('');
    setFormOpen(true);
  }

  async function saveTeacher(values) {
    setSavingForm(true);
    setFormError('');
    try {
      if (formTeacher) {
        await api.put(`/admin/teachers/${formTeacher.teacher_id}`, values);
        setSuccess('Teacher details updated.');
      } else {
        await api.post('/admin/teachers', values);
        setSuccess('Teacher account created.');
      }
      setFormOpen(false);
      await loadTeachers();
    } catch (error) {
      setFormError(messageFromError(error, 'Unable to save teacher.'));
    } finally {
      setSavingForm(false);
    }
  }

  async function showProfile(teacher) {
    setProfileId(teacher.teacher_id);
    setProfileTeacher(null);
    setProfileError('');
    setProfileOpen(true);
    setProfileLoading(true);
    try {
      const { data } = await api.get(`/admin/teachers/${teacher.teacher_id}`);
      setProfileTeacher(data);
    } catch (error) {
      setProfileError(messageFromError(error, 'Unable to load teacher profile.'));
    } finally {
      setProfileLoading(false);
    }
  }

  async function deactivate() {
    setSavingDeactivation(true);
    setDeactivateError('');
    try {
      await api.patch(`/admin/teachers/${deactivateTeacher.teacher_id}/deactivate`);
      setSuccess(`Account for ${deactivateTeacher.name} deactivated.`);
      setDeactivateTeacher(null);
      await loadTeachers();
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
      await api.patch(`/admin/teachers/${resetTeacher.teacher_id}/password`, { newPassword });
      setSuccess(`Password reset for ${resetTeacher.name}.`);
      setResetTeacher(null);
    } catch (error) {
      setResetError(messageFromError(error, 'Unable to reset teacher password.'));
    } finally {
      setSavingReset(false);
    }
  }

  return (
    <section className="teachers-page">
      <header className="teacher-page-header">
        <div>
          <span className="eyebrow">ADMINISTRATION</span>
          <h1>Teacher Management</h1>
          <p>Search faculty records and manage teacher accounts.</p>
        </div>
        <button type="button" className="primary-btn compact" onClick={openCreateForm}><Plus size={17}/> Add teacher</button>
      </header>

      {success && <div className="success-message" role="status">{success}</div>}
      {listError && <div className="alert" role="alert">{listError}<button type="button" className="inline-button" onClick={loadTeachers}>Retry</button></div>}
      {departmentError && <div className="alert" role="alert">{departmentError}<button type="button" className="inline-button" onClick={loadDepartments}>Retry departments</button></div>}

      <article className="panel teacher-list-panel">
        <div className="teacher-list-toolbar">
          <div><h2>Teachers</h2><p>{loading ? 'Loading records…' : `${teachers.length} teacher${teachers.length === 1 ? '' : 's'}`}</p></div>
          <div className="teacher-list-filters">
            <label className="teacher-search"><Search size={17}/><input aria-label="Search teachers" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search name, email, or designation" /></label>
            <label className="teacher-department-filter">Department
              <select aria-label="Filter by department" value={departmentFilter} onChange={(event) => setDepartmentFilter(event.target.value)}>
                <option value="">All departments</option>
                {departments.map((department) => <option key={department.dept_id} value={department.dept_id}>{department.name}</option>)}
              </select>
            </label>
          </div>
        </div>
        {loading ? <div className="empty"><LoaderCircle className="spin" size={20}/> Loading teachers…</div>
          : listError ? null
            : visibleTeachers.length === 0 ? <div className="empty">{teachers.length ? 'No teachers match your filters.' : 'No teacher records found.'}</div>
              : <div className="table-wrap teacher-table-wrap"><table className="teacher-table">
                <thead><tr><th>Teacher</th><th>Designation</th><th>Department</th><th>Faculty</th><th>Joining date</th><th>Status</th><th>Actions</th></tr></thead>
                <tbody>{visibleTeachers.map((teacher) => <tr key={teacher.teacher_id}>
                  <td><strong>{teacher.name}</strong><span className="table-subtext">{teacher.email}</span></td>
                  <td>{teacher.designation}</td>
                  <td>{teacher.department_name || '—'}{teacher.department_code ? <span className="table-subtext">{teacher.department_code}</span> : null}</td>
                  <td>{teacher.faculty_name || '—'}</td>
                  <td>{dateInputValue(teacher.joining_date) || '—'}</td>
                  <td><span className={`status-pill ${teacher.status === 'active' ? 'status-active' : 'status-inactive'}`}>{teacher.status}</span></td>
                  <td><div className="row-actions">
                    <button type="button" className="icon-btn" title="View profile" aria-label={`View ${teacher.name} profile`} onClick={() => showProfile(teacher)}><Eye size={16}/></button>
                    <button type="button" className="icon-btn" title="Edit teacher" aria-label={`Edit ${teacher.name}`} onClick={() => openEditForm(teacher)}><Pencil size={16}/></button>
                    <button type="button" className="icon-btn" title="Reset password" aria-label={`Reset password for ${teacher.name}`} onClick={() => {setResetTeacher(teacher);setResetError('');}}><KeyRound size={16}/></button>
                    {teacher.status === 'active' && <button type="button" className="icon-btn danger-icon" title="Deactivate account" aria-label={`Deactivate ${teacher.name}`} onClick={() => {setDeactivateTeacher(teacher);setDeactivateError('');}}><UserX size={16}/></button>}
                  </div></td>
                </tr>)}</tbody>
              </table></div>}
      </article>

      {formOpen && <TeacherFormDialog key={formTeacher?.teacher_id || 'create'} teacher={formTeacher} departments={departments} departmentsLoading={departmentsLoading} departmentError={departmentError} saving={savingForm} error={formError} onRetryDepartments={loadDepartments} onClose={() => setFormOpen(false)} onSubmit={saveTeacher}/>}
      {profileOpen && <TeacherProfileDialog teacher={profileTeacher} loading={profileLoading} error={profileError} onRetry={() => showProfile({ teacher_id: profileId })} onClose={() => {setProfileOpen(false);setProfileTeacher(null);setProfileId(null);setProfileError('');}}/>}
      {deactivateTeacher && <DeactivateTeacherDialog teacher={deactivateTeacher} saving={savingDeactivation} error={deactivateError} onClose={() => setDeactivateTeacher(null)} onConfirm={deactivate}/>}
      {resetTeacher && <ResetTeacherPasswordDialog teacher={resetTeacher} saving={savingReset} error={resetError} onClose={() => setResetTeacher(null)} onConfirm={resetPassword}/>}
    </section>
  );
}
