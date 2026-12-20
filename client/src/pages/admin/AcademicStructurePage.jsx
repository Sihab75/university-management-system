import { useEffect, useMemo, useState } from 'react';
import { Eye, LoaderCircle, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import api from '../../services/api';

const moduleConfig = {
  campuses: {
    title: 'Campuses',
    singular: 'Campus',
    plural: 'campuses',
    id: 'campus_id',
    fields: [
      { name: 'name', label: 'Campus name', type: 'text', maxLength: 100 },
      { name: 'address', label: 'Address', type: 'text', maxLength: 255 }
    ],
    columns: [['name', 'Campus'], ['address', 'Address']],
    searchFields: ['name', 'address']
  },
  faculties: {
    title: 'Faculties',
    singular: 'Faculty',
    plural: 'faculties',
    id: 'faculty_id',
    chain: ['campuses'],
    fields: [{ name: 'name', label: 'Faculty name', type: 'text', maxLength: 100 }],
    columns: [['name', 'Faculty'], ['campus_name', 'Campus']],
    searchFields: ['name', 'campus_name'],
    filter: { module: 'campuses', field: 'campus_id', label: 'Campus' }
  },
  departments: {
    title: 'Departments',
    singular: 'Department',
    plural: 'departments',
    id: 'dept_id',
    chain: ['campuses', 'faculties'],
    fields: [
      { name: 'name', label: 'Department name', type: 'text', maxLength: 100 },
      { name: 'code', label: 'Department code', type: 'text', maxLength: 20 }
    ],
    columns: [['name', 'Department'], ['code', 'Code'], ['faculty_name', 'Faculty'], ['campus_name', 'Campus']],
    searchFields: ['name', 'code', 'faculty_name', 'campus_name'],
    filter: { module: 'faculties', field: 'faculty_id', label: 'Faculty' }
  },
  programs: {
    title: 'Programs',
    singular: 'Program',
    plural: 'programs',
    id: 'program_id',
    chain: ['campuses', 'faculties', 'departments'],
    fields: [
      { name: 'name', label: 'Program name', type: 'text', maxLength: 30 },
      { name: 'duration_year', label: 'Duration (years)', type: 'number', min: 1, step: 1 }
    ],
    columns: [['name', 'Program'], ['duration_year', 'Duration'], ['department_name', 'Department'], ['faculty_name', 'Faculty'], ['campus_name', 'Campus']],
    searchFields: ['name', 'department_name', 'faculty_name', 'campus_name'],
    filter: { module: 'departments', field: 'dept_id', label: 'Department' }
  },
  batches: {
    title: 'Batches',
    singular: 'Batch',
    plural: 'batches',
    id: 'batch_id',
    chain: ['campuses', 'faculties', 'departments', 'programs'],
    fields: [
      { name: 'name', label: 'Batch name', type: 'text', maxLength: 30 },
      { name: 'year', label: 'Year', type: 'number', min: 1901, max: 2155, step: 1 }
    ],
    columns: [['name', 'Batch'], ['year', 'Year'], ['program_name', 'Program'], ['department_name', 'Department'], ['faculty_name', 'Faculty']],
    searchFields: ['name', 'program_name', 'department_name', 'faculty_name'],
    filter: { module: 'programs', field: 'program_id', label: 'Program' }
  },
  semesters: {
    title: 'Semesters',
    singular: 'Semester',
    plural: 'semesters',
    id: 'semester_id',
    chain: ['campuses', 'faculties', 'departments', 'programs'],
    fields: [
      { name: 'name', label: 'Semester name', type: 'text', maxLength: 50 },
      { name: 'start_date', label: 'Start date', type: 'date' },
      { name: 'end_date', label: 'End date', type: 'date' }
    ],
    columns: [['name', 'Semester'], ['program_name', 'Program'], ['department_name', 'Department'], ['start_date', 'Start date'], ['end_date', 'End date']],
    searchFields: ['name', 'program_name', 'department_name'],
    filter: { module: 'programs', field: 'program_id', label: 'Program' }
  }
};

const hierarchy = [
  { module: 'campuses', id: 'campus_id', label: 'Campus', optionName: 'name' },
  { module: 'faculties', id: 'faculty_id', label: 'Faculty', optionName: 'name', parentField: 'campus_id' },
  { module: 'departments', id: 'dept_id', label: 'Department', optionName: 'name', parentField: 'faculty_id' },
  { module: 'programs', id: 'program_id', label: 'Program', optionName: 'name', parentField: 'dept_id' }
];

function messageFromError(error, fallback) {
  return error.response?.data?.message || fallback;
}

function dateInputValue(value) {
  return value ? String(value).slice(0, 10) : '';
}

function formatAcademicValue(field, value) {
  if (value === null || value === undefined || value === '') return '—';
  return field.endsWith('_date') ? dateInputValue(value) : String(value);
}

function getHierarchyOptions(chain) {
  return chain.map((moduleName) => hierarchy.find((item) => item.module === moduleName));
}

function initialFormValues(record, config) {
  const values = {};
  for (const field of config.fields) values[field.name] = record?.[field.name] ?? '';
  if (config.chain) {
    for (const item of getHierarchyOptions(config.chain)) {
      values[item.id] = record?.[item.id] ? String(record[item.id]) : '';
    }
  }
  if (record?.start_date) values.start_date = dateInputValue(record.start_date);
  if (record?.end_date) values.end_date = dateInputValue(record.end_date);
  return values;
}

function AcademicFormDialog({ config, record, records, saving, error, onClose, onSubmit }) {
  const editing = Boolean(record);
  const [values, setValues] = useState(() => initialFormValues(record, config));
  const [validationError, setValidationError] = useState('');
  const chain = config.chain ? getHierarchyOptions(config.chain) : [];

  function updateField(event) {
    setValues((current) => ({ ...current, [event.target.name]: event.target.value }));
    setValidationError('');
  }

  function updateHierarchy(index, value) {
    setValues((current) => {
      const next = { ...current, [chain[index].id]: value };
      chain.slice(index + 1).forEach((item) => { next[item.id] = ''; });
      return next;
    });
    setValidationError('');
  }

  function submit(event) {
    event.preventDefault();
    if (config.singular === 'Semester' && values.end_date < values.start_date) {
      setValidationError('End date must not be earlier than start date.');
      return;
    }
    const payload = {};
    for (const field of config.fields) {
      const value = values[field.name];
      payload[field.name] = field.type === 'number' ? Number(value) : typeof value === 'string' ? value.trim() : value;
    }
    const relationField = config.chain?.length ? hierarchy.find((item) => item.module === config.chain[config.chain.length - 1]) : null;
    if (relationField) {
      const selectedId = values[relationField.id];
      if (!selectedId) {
        setValidationError(`Select a ${relationField.label.toLowerCase()}.`);
        return;
      }
      const fieldName = relationField.id;
      payload[fieldName] = Number(selectedId);
    }
    onSubmit(payload);
  }

  const context = chain.map((item) => {
    const selected = records[item.module].find((row) => String(row[item.id]) === values[item.id]);
    return selected?.name;
  }).filter(Boolean).join(' → ');

  return (
    <div className="dialog-backdrop" role="presentation">
      <section className="dialog-card" role="dialog" aria-modal="true" aria-labelledby="academic-form-title">
        <div className="dialog-heading">
          <div><span className="eyebrow">ACADEMIC STRUCTURE</span><h2 id="academic-form-title">{editing ? `Edit ${config.singular.toLowerCase()}` : `Add ${config.singular.toLowerCase()}`}</h2></div>
          <button type="button" className="icon-btn" onClick={onClose} disabled={saving} aria-label="Close form"><X size={19}/></button>
        </div>
        <form className="academic-form" onSubmit={submit}>
          {chain.map((item, index) => {
            const options = records[item.module].filter((option) => !item.parentField
              || String(option[item.parentField]) === values[chain[index - 1]?.id]);
            return <label key={item.module}>{item.label}
              <select aria-label={item.label} name={item.id} value={values[item.id] || ''} onChange={(event) => updateHierarchy(index, event.target.value)} required>
                <option value="">Select a {item.label.toLowerCase()}</option>
                {options.map((option) => <option key={option[item.id]} value={option[item.id]}>{option[item.optionName]}</option>)}
              </select>
            </label>;
          })}
          {config.fields.map((field) => <label key={field.name}>{field.label}
            <input
              name={field.name}
              type={field.type === 'number' ? 'number' : field.type}
              value={values[field.name] ?? ''}
              onChange={updateField}
              maxLength={field.maxLength}
              min={field.min}
              max={field.max}
              step={field.step}
              required
            />
          </label>)}
          {context && <p className="academic-context" aria-live="polite">Selected hierarchy: {context}</p>}
          {(validationError || error) && <div className="alert form-alert" role="alert">{validationError || error}</div>}
          <div className="dialog-actions">
            <button type="button" className="secondary-btn" onClick={onClose} disabled={saving}>Cancel</button>
            <button type="submit" className="primary-btn compact" disabled={saving}>
              {saving ? <><LoaderCircle className="spin" size={16}/> Saving…</> : editing ? 'Save changes' : `Create ${config.singular.toLowerCase()}`}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

function RecordDetailsDialog({ config, record, onClose }) {
  return (
    <div className="dialog-backdrop" role="presentation">
      <section className="dialog-card profile-dialog" role="dialog" aria-modal="true" aria-labelledby="academic-details-title">
        <div className="dialog-heading">
          <div><span className="eyebrow">ACADEMIC STRUCTURE</span><h2 id="academic-details-title">{record.name}</h2></div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close details"><X size={19}/></button>
        </div>
        <dl className="profile-details">
          {config.columns.map(([key, label]) => <div key={key}><dt>{label}</dt><dd>{formatAcademicValue(key, record[key])}</dd></div>)}
          <div><dt>Record ID</dt><dd>{record[config.id]}</dd></div>
        </dl>
        <div className="dialog-actions"><button type="button" className="secondary-btn" onClick={onClose}>Close</button></div>
      </section>
    </div>
  );
}

function DeleteConfirmation({ config, record, saving, error, onClose, onConfirm }) {
  return (
    <div className="dialog-backdrop" role="presentation">
      <section className="dialog-card confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="academic-delete-title">
        <div className="dialog-heading">
          <div><span className="eyebrow">CONFIRM DELETION</span><h2 id="academic-delete-title">Delete {config.singular.toLowerCase()}?</h2></div>
          <button type="button" className="icon-btn" onClick={onClose} disabled={saving} aria-label="Close confirmation"><X size={19}/></button>
        </div>
        <p><strong>{record.name}</strong> will be permanently deleted only if no academic records depend on it. Dependent records will not be deleted.</p>
        {error && <div className="alert" role="alert">{error}</div>}
        <div className="dialog-actions">
          <button type="button" className="secondary-btn" onClick={onClose} disabled={saving}>Cancel</button>
          <button type="button" className="danger-btn" onClick={onConfirm} disabled={saving}>
            {saving ? <><LoaderCircle className="spin" size={16}/> Deleting…</> : 'Delete record'}
          </button>
        </div>
      </section>
    </div>
  );
}

function useAcademicRecords(modules) {
  const [records, setRecords] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function load() {
    setLoading(true);
    setError('');
    try {
      const results = await Promise.all(modules.map((module) => api.get(`/admin/${module}`)));
      const next = {};
      results.forEach(({ data }, index) => {
        if (!Array.isArray(data)) throw new Error(`${moduleConfig[modules[index]].title} response was not a list`);
        next[modules[index]] = data;
      });
      setRecords((current) => ({ ...current, ...next }));
    } catch (requestError) {
      setError(messageFromError(requestError, 'Unable to load academic records.'));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, [modules.join('|')]);
  return { records, loading, error, load };
}

function StructureOverview() {
  const modules = Object.keys(moduleConfig);
  const { records, loading, error, load } = useAcademicRecords(modules);
  const countsAvailable = !loading && !error && modules.every((module) => Array.isArray(records[module]));

  function renderCampus(campus) {
    const faculties = records.faculties.filter((faculty) => faculty.campus_id === campus.campus_id);
    return <li key={campus.campus_id}><strong>{campus.name}</strong>
      {faculties.length ? <ul>{faculties.map((faculty) => {
        const departments = records.departments.filter((department) => department.faculty_id === faculty.faculty_id);
        return <li key={faculty.faculty_id}><strong>{faculty.name}</strong>
          {departments.length ? <ul>{departments.map((department) => {
            const programs = records.programs.filter((program) => program.dept_id === department.dept_id);
            return <li key={department.dept_id}><strong>{department.name} ({department.code})</strong>
              {programs.length ? <ul>{programs.map((program) => {
                const batches = records.batches.filter((batch) => batch.program_id === program.program_id);
                const semesters = records.semesters.filter((semester) => semester.program_id === program.program_id);
                return <li key={program.program_id}><strong>{program.name}</strong>
                  {batches.length > 0 && <ul>{batches.map((batch) => <li key={batch.batch_id}>{batch.name} · {batch.year}</li>)}</ul>}
                  {semesters.length > 0 && <ul>{semesters.map((semester) => <li key={semester.semester_id}>Semester: {semester.name} · {dateInputValue(semester.start_date)} – {dateInputValue(semester.end_date)}</li>)}</ul>}
                  {!batches.length && !semesters.length && <span className="academic-tree-note">No batches or semesters</span>}
                </li>;
              })}</ul> : <span className="academic-tree-note">No programs</span>}
            </li>;
          })}</ul> : <span className="academic-tree-note">No departments</span>}
        </li>;
      })}</ul> : <span className="academic-tree-note">No faculties</span>}
    </li>;
  }

  return <section className="academic-overview">
    <header className="academic-page-header">
      <div><span className="eyebrow">ADMINISTRATION</span><h1>Academic Structure</h1><p>Explore the campus-to-batch hierarchy and semester offerings.</p></div>
    </header>
    {error && <div className="alert" role="alert">{error}<button type="button" className="inline-button" onClick={load}>Retry</button></div>}
    <section className="academic-count-grid">
      {modules.map((module) => <article className="academic-count-card" key={module}>
        <span>{moduleConfig[module].title}</span>
        <strong>{countsAvailable ? records[module].length : '—'}</strong>
        {loading && <small>Loading count…</small>}
        {error && <small>Unavailable</small>}
      </article>)}
    </section>
    <article className="panel academic-hierarchy-panel">
      <div className="panel-head"><div><span>HIERARCHY</span><h3>Campus → Faculty → Department → Program → Batch</h3></div></div>
      {loading ? <div className="empty"><LoaderCircle className="spin" size={20}/> Loading academic hierarchy…</div>
        : error ? <div className="empty">Hierarchy unavailable until the request succeeds.</div>
          : records.campuses.length ? <ul className="academic-tree">{records.campuses.map(renderCampus)}</ul>
            : <div className="empty">No campus records found.</div>}
      {!loading && !error && <p className="academic-semester-note">Semesters are listed beneath their associated programs.</p>}
    </article>
  </section>;
}

export function AcademicStructureOverview() {
  return <StructureOverview />;
}

export default function AcademicStructurePage({ module }) {
  const config = moduleConfig[module];
  const recordModules = Array.from(new Set([module, ...(config.chain || [])]));
  const { records, loading, error, load } = useAcademicRecords(recordModules);
  const [query, setQuery] = useState('');
  const [filterValue, setFilterValue] = useState('');
  const [formRecord, setFormRecord] = useState(null);
  const [formOpen, setFormOpen] = useState(false);
  const [formError, setFormError] = useState('');
  const [savingForm, setSavingForm] = useState(false);
  const [details, setDetails] = useState(null);
  const [deleteRecord, setDeleteRecord] = useState(null);
  const [deleteError, setDeleteError] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [success, setSuccess] = useState('');
  const rows = records[module] || [];

  const visibleRows = useMemo(() => {
    const term = query.trim().toLocaleLowerCase();
    return rows.filter((record) => {
      const matchesTerm = !term || config.searchFields
        .some((field) => String(record[field] ?? '').toLocaleLowerCase().includes(term));
      const matchesFilter = !config.filter || !filterValue || String(record[config.filter.field]) === filterValue;
      return matchesTerm && matchesFilter;
    });
  }, [config, filterValue, query, rows]);

  async function saveRecord(values) {
    setSavingForm(true);
    setFormError('');
    try {
      if (formRecord) {
        await api.put(`/admin/${module}/${formRecord[config.id]}`, values);
        setSuccess(`${config.singular} updated successfully.`);
      } else {
        await api.post(`/admin/${module}`, values);
        setSuccess(`${config.singular} created successfully.`);
      }
      setFormOpen(false);
      await load();
    } catch (requestError) {
      setFormError(messageFromError(requestError, `Unable to save ${config.singular.toLowerCase()}.`));
    } finally {
      setSavingForm(false);
    }
  }

  async function removeRecord() {
    setDeleting(true);
    setDeleteError('');
    try {
      await api.delete(`/admin/${module}/${deleteRecord[config.id]}`);
      setSuccess(`${config.singular} deleted successfully.`);
      setDeleteRecord(null);
      await load();
    } catch (requestError) {
      setDeleteError(messageFromError(requestError, `Unable to delete ${config.singular.toLowerCase()}.`));
    } finally {
      setDeleting(false);
    }
  }

  const filterOptions = config.filter ? records[config.filter.module] || [] : [];

  return <section className="academic-module-page">
    <header className="academic-page-header">
      <div><span className="eyebrow">ADMINISTRATION</span><h1>{config.singular} Management</h1><p>Maintain academic records and their parent relationships.</p></div>
      <button type="button" className="primary-btn compact" onClick={() => {setFormRecord(null);setFormError('');setSuccess('');setFormOpen(true);}}><Plus size={17}/> Add {config.singular.toLowerCase()}</button>
    </header>
    {success && <div className="success-message" role="status">{success}</div>}
    {error && <div className="alert" role="alert">{error}<button type="button" className="inline-button" onClick={load}>Retry</button></div>}
    <article className="panel academic-list-panel">
      <div className="academic-list-toolbar">
        <div><h2>{config.title}</h2><p>{loading ? 'Loading records…' : `${rows.length} ${rows.length === 1 ? config.singular.toLowerCase() : config.plural}`}</p></div>
        <div className="academic-list-filters">
          <label className="academic-search"><Search size={17}/><input aria-label={`Search ${config.title.toLowerCase()}`} value={query} onChange={(event) => setQuery(event.target.value)} placeholder={`Search ${config.title.toLowerCase()}`} /></label>
          {config.filter && <label className="academic-filter">{config.filter.label}
            <select aria-label={`Filter by ${config.filter.label.toLowerCase()}`} value={filterValue} onChange={(event) => setFilterValue(event.target.value)}>
              <option value="">All {config.filter.module}</option>
              {filterOptions.map((option) => <option key={option[config.filter.field]} value={option[config.filter.field]}>{option.name}</option>)}
            </select>
          </label>}
        </div>
      </div>
      {loading ? <div className="empty"><LoaderCircle className="spin" size={20}/> Loading {config.title.toLowerCase()}…</div>
        : error ? null
          : visibleRows.length === 0 ? <div className="empty">{rows.length ? 'No records match your search or filter.' : `No ${config.plural} found.`}</div>
            : <div className="table-wrap academic-table-wrap"><table className="academic-table">
              <thead><tr>{config.columns.map(([, label]) => <th key={label}>{label}</th>)}<th>Actions</th></tr></thead>
              <tbody>{visibleRows.map((record) => <tr key={record[config.id]}>
                {config.columns.map(([key]) => <td key={key}>{formatAcademicValue(key, record[key])}</td>)}
                <td><div className="row-actions">
                  <button type="button" className="icon-btn" aria-label={`View ${record.name} details`} title="View details" onClick={() => setDetails(record)}><Eye size={16}/></button>
                  <button type="button" className="icon-btn" aria-label={`Edit ${record.name}`} title="Edit record" onClick={() => {setFormRecord(record);setFormError('');setSuccess('');setFormOpen(true);}}><Pencil size={16}/></button>
                  <button type="button" className="icon-btn danger-icon" aria-label={`Delete ${record.name}`} title="Delete record" onClick={() => {setDeleteRecord(record);setDeleteError('');}}><Trash2 size={16}/></button>
                </div></td>
              </tr>)}</tbody>
            </table></div>}
    </article>
    {formOpen && <AcademicFormDialog key={formRecord?.[config.id] || 'create'} config={config} record={formRecord} records={records} saving={savingForm} error={formError} onClose={() => setFormOpen(false)} onSubmit={saveRecord}/>}
    {details && <RecordDetailsDialog config={config} record={details} onClose={() => setDetails(null)}/>}
    {deleteRecord && <DeleteConfirmation config={config} record={deleteRecord} saving={deleting} error={deleteError} onClose={() => setDeleteRecord(null)} onConfirm={removeRecord}/>}
  </section>;
}
