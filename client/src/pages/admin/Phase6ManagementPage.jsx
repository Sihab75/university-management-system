import { useEffect, useMemo, useState } from 'react';
import { LoaderCircle, Pencil, Plus, RefreshCw, Search, Trash2, X } from 'lucide-react';
import api from '../../services/api';

const moduleInfo = {
  finance: {
    title: 'Finance',
    description: 'Manage invoices, record payments, and map program-semester fees.',
    endpoints: {
      invoices: '/admin/invoices',
      payments: '/admin/payments',
      fees: '/admin/fees',
      students: '/admin/options/students',
      programs: '/admin/programs',
      semesters: '/admin/semesters'
    }
  },
  library: {
    title: 'Library',
    description: 'Manage the real book catalogue, circulation, returns, and fines.',
    endpoints: {
      books: '/admin/books',
      loans: '/admin/book-loans',
      fines: '/admin/fines',
      students: '/admin/options/students'
    }
  },
  hostels: {
    title: 'Hostels',
    description: 'Manage rooms and student allocations while preserving occupancy counts.',
    endpoints: {
      rooms: '/admin/hostel-rooms',
      allocations: '/admin/hostel-allocations',
      students: '/admin/options/students'
    }
  },
  transport: {
    title: 'Transport',
    description: 'Manage buses, routes, and student transport allocations.',
    endpoints: {
      buses: '/admin/buses',
      routes: '/admin/routes',
      allocations: '/admin/transport-allocations',
      students: '/admin/options/students'
    }
  }
};

const today = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

const errorText = (error, fallback) => error.response?.data?.message || error.message || fallback;

function ActionButton({ label, onClick, disabled, children, danger = false }) {
  return <button type="button" className={danger ? 'phase6-action danger' : 'phase6-action'} onClick={onClick} disabled={disabled} aria-label={label} title={label}>{children}</button>;
}

function tableCell(key, value) {
  if (value === null || value === undefined || value === '') return '—';
  if (key === 'status' || key === 'loan_status' || key === 'invoice_status') {
    const normalized = String(value).toLowerCase().replaceAll(' ', '-');
    return <span className={`status-pill status-${normalized}`}>{String(value)}</span>;
  }
  if (key === 'is_paid') {
    return <span className={`status-pill ${Number(value) ? 'status-paid' : 'status-unpaid'}`}>{Number(value) ? 'Paid' : 'Unpaid'}</span>;
  }
  return String(value);
}

function DataTable({ title, rows, columns, search, onSearch, actions, emptyText, filters = [], filterField, filterOptions = [], filterValue = '', onFilter }) {
  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return rows.filter((row) => {
      const matchesSearch = !term || Object.values(row).some((value) => String(value ?? '').toLowerCase().includes(term));
      return matchesSearch && (!filterField || !filterValue || String(row[filterField]) === String(filterValue)) &&
        filters.every(({ field, value }) => !value || String(row[field]) === String(value));
    });
  }, [rows, search, filters, filterField, filterValue]);

  return <section className="panel phase6-list-panel">
    <div className="phase6-list-toolbar">
      <div><h2>{title}</h2><p>{filtered.length} of {rows.length} records</p></div>
      <div className="phase6-list-controls">
        <label className="academic-search"><Search size={16}/><input aria-label={`Search ${title}`} placeholder={`Search ${title.toLowerCase()}…`} value={search} onChange={(event) => onSearch(event.target.value)} /></label>
        {filterField && <label className="academic-filter"><span>Filter</span><select value={filterValue} onChange={(event) => onFilter(event.target.value)}>
          <option value="">All</option>{filterOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select></label>}
      </div>
    </div>
    {!rows.length ? <div className="empty">{emptyText}</div> : !filtered.length ? <div className="empty">No records match this search or filter.</div> :
      <div className="table-wrap"><table className="phase6-table"><thead><tr>{columns.map(([key, label]) => <th key={key}>{label}</th>)}{actions && <th>Actions</th>}</tr></thead>
        <tbody>{filtered.map((row, index) => <tr key={row.payment_id || row.fine_id || row.transport_allocation_id || row.hostel_allocation_id || row.book_loan_id || row.invoice_id || row.book_id || row.hostel_room_id || row.buss_id || row.route_id || `${row.program_id}-${row.semester_id}-${row.fee_type}` || index}>
          {columns.map(([key]) => <td key={key}>{tableCell(key, row[key])}</td>)}
          {actions && <td><div className="phase6-actions">{actions(row)}</div></td>}
        </tr>)}</tbody>
      </table></div>}
  </section>;
}

function FormField({ field, values, onChange }) {
  const common = {
    name: field.name,
    value: values[field.name] ?? '',
    onChange,
    required: !field.optional,
    disabled: field.disabled,
    maxLength: field.maxLength
  };
  if (field.type === 'select') {
    return <label key={field.name}>{field.label}
      <select {...common}>
        <option value="">Select {field.label.toLowerCase()}</option>
        {(field.options || []).map((option) => <option key={option[field.valueKey]} value={option[field.valueKey]}>{field.labelFor(option)}</option>)}
      </select>
    </label>;
  }
  return <label key={field.name}>{field.label}
    <input {...common} type={field.type || 'text'} min={field.min} max={field.max} step={field.step} />
  </label>;
}

function ManagementDialog({ module, type, record, data, saving, error, onClose, onSubmit }) {
  const [values, setValues] = useState(() => {
    if (type === 'invoice') return { student_id: record?.student_id ?? '', issue_date: record?.issue_date || today(), due_date: record?.due_date || today(), total_amount: record?.total_amount ?? '' };
    if (type === 'payment') return { invoice_id: '', amount_paid: '', method: 'Bank' };
    if (type === 'fee') return { program_id: '', semester_id: '', fee_type: '', invoice_id: '' };
    if (type === 'book') return { title: record?.title ?? '', author: record?.author ?? '', isbn: record?.isbn ?? '', category: record?.category ?? '', total_copies: record?.total_copies ?? '' };
    if (type === 'loan') return { book_id: '', user_id: '', issue_date: today(), due_date: '' };
    if (type === 'fine') return { book_loan_id: '', amount: '' };
    if (type === 'room') return { room_number: record?.room_number ?? '', capacity: record?.capacity ?? '' };
    if (type === 'hostelAllocation') return { student_id: '', hostel_room_id: '' };
    if (type === 'bus') return { reg_number: record?.reg_number ?? '', capacity: record?.capacity ?? '', driver_name: record?.driver_name ?? '', driver_phone: record?.driver_phone ?? '' };
    if (type === 'route') return { start_point: record?.start_point ?? '', end_point: record?.end_point ?? '', fare: record?.fare ?? '' };
    if (type === 'transportAllocation') return { student_id: '', buss_id: '', route_id: '' };
    return { buss_id: record?.buss_id ?? '', route_id: record?.route_id ?? '' };
  });
  const [validationError, setValidationError] = useState('');
  const fields = [];
  const students = data.students || [];
  const studentField = (name = 'student_id') => ({
    name, label: 'Student', type: 'select', options: students, valueKey: 'student_id',
    labelFor: (student) => `${student.student_id_no} · ${student.name}`
  });
  const selectField = (name, label, list, key, labelFor, optional = false) => ({ name, label, type: 'select', options: list || [], valueKey: key, labelFor, optional });

  if (type === 'invoice') {
    fields.push(studentField(),
      { name: 'issue_date', label: 'Issue date', type: 'date' },
      { name: 'due_date', label: 'Due date', type: 'date' },
      { name: 'total_amount', label: 'Invoice amount', type: 'number', min: '0', step: '0.01' });
  } else if (type === 'payment') {
    fields.push(selectField('invoice_id', 'Invoice', (data.invoices || []).filter((invoice) => Number(invoice.outstanding_balance) > 0), 'invoice_id', (invoice) => `#${invoice.invoice_id} · ${invoice.student_name} · outstanding ${invoice.outstanding_balance}`),
      { name: 'amount_paid', label: 'Amount paid', type: 'number', min: '0.01', step: '0.01' },
      { name: 'method', label: 'Payment method', maxLength: 30 });
  } else if (type === 'fee') {
    const semesters = (data.semesters || []).filter((semester) => String(semester.program_id) === String(values.program_id));
    const invoices = data.invoices || [];
    fields.push(selectField('program_id', 'Program', data.programs, 'program_id', (program) => program.name),
      selectField('semester_id', 'Semester', semesters, 'semester_id', (semester) => semester.name),
      { name: 'fee_type', label: 'Fee type', maxLength: 50 },
      selectField('invoice_id', 'Invoice', invoices, 'invoice_id', (invoice) => `#${invoice.invoice_id} · ${invoice.student_name} · ${invoice.total_amount}`));
  } else if (type === 'book') {
    fields.push({ name: 'title', label: 'Title', maxLength: 100 }, { name: 'author', label: 'Author', maxLength: 100 },
      { name: 'isbn', label: 'ISBN', maxLength: 30, optional: true }, { name: 'category', label: 'Category', maxLength: 50, optional: true },
      { name: 'total_copies', label: 'Total copies', type: 'number', min: '1', step: '1' });
  } else if (type === 'loan') {
    fields.push(selectField('book_id', 'Available book', (data.books || []).filter((book) => Number(book.available_copies) > 0), 'book_id', (book) => `${book.title} · ${book.available_copies} available`),
      selectField('user_id', 'Student', students, 'user_id', (student) => `${student.student_id_no} · ${student.name}`),
      { name: 'issue_date', label: 'Issue date', type: 'date' }, { name: 'due_date', label: 'Due date', type: 'date' });
  } else if (type === 'fine') {
    fields.push(selectField('book_loan_id', 'Loan', data.loans, 'book_loan_id', (loan) => `#${loan.book_loan_id} · ${loan.book_title} · ${loan.borrower_name}`),
      { name: 'amount', label: 'Fine amount', type: 'number', min: '0.01', step: '0.01' });
  } else if (type === 'room') {
    fields.push({ name: 'room_number', label: 'Room number', maxLength: 20 }, { name: 'capacity', label: 'Capacity', type: 'number', min: '1', step: '1' });
  } else if (type === 'hostelAllocation') {
    fields.push(studentField(), selectField('hostel_room_id', 'Room with vacancy', (data.rooms || []).filter((room) => Number(room.available_vacancy) > 0), 'hostel_room_id', (room) => `${room.room_number} · ${room.available_vacancy} available`));
  } else if (type === 'bus') {
    fields.push({ name: 'reg_number', label: 'Registration number', maxLength: 30 }, { name: 'capacity', label: 'Capacity', type: 'number', min: '1', step: '1' },
      { name: 'driver_name', label: 'Driver name', maxLength: 100 }, { name: 'driver_phone', label: 'Driver phone', maxLength: 20 });
  } else if (type === 'route') {
    fields.push({ name: 'start_point', label: 'Start point', maxLength: 100 }, { name: 'end_point', label: 'End point', maxLength: 100 },
      { name: 'fare', label: 'Fare', type: 'number', min: '0', step: '0.01' });
  } else if (type === 'transportAllocation') {
    fields.push(studentField(),
      selectField('buss_id', 'Bus', (data.buses || []).filter((bus) => Number(bus.available_seats) > 0), 'buss_id', (bus) => `${bus.reg_number} · ${bus.available_seats} seats available`),
      selectField('route_id', 'Route', data.routes, 'route_id', (route) => `${route.start_point} → ${route.end_point} · ${route.fare}`));
  } else {
    fields.push(selectField('buss_id', 'Bus', data.buses, 'buss_id', (bus) => `${bus.reg_number} · ${bus.available_seats} seats available`),
      selectField('route_id', 'Route', data.routes, 'route_id', (route) => `${route.start_point} → ${route.end_point} · ${route.fare}`));
  }

  function change(event) {
    const { name, value } = event.target;
    setValues((current) => ({ ...current, [name]: value, ...(name === 'program_id' ? { semester_id: '' } : {}) }));
    setValidationError('');
  }

  function submit(event) {
    event.preventDefault();
    if ((type === 'invoice' || type === 'loan') && values.due_date < values.issue_date) {
      setValidationError('Due date cannot precede issue date.');
      return;
    }
    if (type === 'invoice' && Number(values.total_amount) < 0) {
      setValidationError('Invoice amount cannot be negative.');
      return;
    }
    if (type === 'payment' && Number(values.amount_paid) <= 0) {
      setValidationError('Payment must be greater than zero.');
      return;
    }
    if (type === 'fee' && !values.semester_id) {
      setValidationError('Select a semester for the chosen program.');
      return;
    }
    if (type === 'loan' && !values.due_date) {
      setValidationError('Choose a due date.');
      return;
    }
    if (type === 'fine' && Number(values.amount) <= 0) {
      setValidationError('Fine amount must be greater than zero.');
      return;
    }
    onSubmit(values);
  }

  const heading = `${record ? 'Edit' : 'Add'} ${({
    invoice: 'invoice', payment: 'payment', fee: 'fee mapping', book: 'book', loan: 'book loan',
    fine: 'fine', room: 'hostel room', hostelAllocation: 'hostel allocation', bus: 'bus',
    route: 'route', transportAllocation: 'transport allocation', transportEdit: 'transport allocation'
  })[type]}`;

  return <div className="dialog-backdrop" role="presentation">
    <section className="dialog-card" role="dialog" aria-modal="true" aria-labelledby="phase6-dialog-title">
      <div className="dialog-heading"><div><span className="eyebrow">{moduleInfo[module].title.toUpperCase()}</span><h2 id="phase6-dialog-title">{heading}</h2></div>
        <button type="button" className="icon-btn" onClick={onClose} disabled={saving} aria-label="Close form"><X size={19}/></button>
      </div>
      <form className="phase4-form" onSubmit={submit}>
        {fields.map((field) => <FormField key={field.name} field={field} values={values} onChange={change}/>)}
        {type === 'payment' && <p className="phase4-context phase4-wide">Payments are recorded as append-only financial history. The API blocks matching rapid retries, but the schema has no durable idempotency key.</p>}
        {type === 'transportAllocation' && <p className="phase4-context phase4-wide">The schema has no bus-route compatibility relationship; only existing buses, routes, and bus capacity can be validated.</p>}
        {(validationError || error) && <div className="alert form-alert" role="alert">{validationError || error}</div>}
        <div className="dialog-actions"><button type="button" className="secondary-btn" onClick={onClose} disabled={saving}>Cancel</button>
          <button type="submit" className="primary-btn compact" disabled={saving}>{saving ? <><LoaderCircle className="spin" size={16}/> Saving…</> : record ? 'Save changes' : 'Save record'}</button>
        </div>
      </form>
    </section>
  </div>;
}

function ConfirmationDialog({ confirmation, saving, error, onClose, onConfirm }) {
  return <div className="dialog-backdrop" role="presentation">
    <section className="dialog-card confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="phase6-confirm-title">
      <div className="dialog-heading">
        <div><span className="eyebrow">CONFIRM DELETION</span><h2 id="phase6-confirm-title">Delete {confirmation.label}?</h2></div>
        <button type="button" className="icon-btn" onClick={onClose} disabled={saving} aria-label="Close confirmation"><X size={19}/></button>
      </div>
      <p>This record will be deleted only if the existing database relationships permit it. Dependent records will remain unchanged.</p>
      {error && <div className="alert" role="alert">{error}</div>}
      <div className="dialog-actions">
        <button type="button" className="secondary-btn" onClick={onClose} disabled={saving}>Cancel</button>
        <button type="button" className="danger-btn" onClick={onConfirm} disabled={saving}>
          {saving ? <><LoaderCircle className="spin" size={16}/> Deleting…</> : 'Confirm deletion'}
        </button>
      </div>
    </section>
  </div>;
}

export default function Phase6ManagementPage({ module }) {
  const [data, setData] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [mutationError, setMutationError] = useState('');
  const [notice, setNotice] = useState('');
  const [dialog, setDialog] = useState(null);
  const [searches, setSearches] = useState({});
  const [filters, setFilters] = useState({});
  const [retry, setRetry] = useState(0);
  const [confirmation, setConfirmation] = useState(null);

  async function load() {
    setLoading(true);
    setError('');
    try {
      const entries = Object.entries(moduleInfo[module].endpoints);
      const responses = await Promise.all(entries.map(([, endpoint]) => api.get(endpoint)));
      const next = Object.fromEntries(entries.map(([key], index) => {
        if (!Array.isArray(responses[index].data)) throw new Error(`${key} API returned an unexpected response.`);
        return [key, responses[index].data];
      }));
      setData(next);
    } catch (requestError) {
      setData({});
      setError(errorText(requestError, `Unable to load ${moduleInfo[module].title.toLowerCase()} records.`));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, [module, retry]);

  function start(type, record = null) {
    setMutationError('');
    setDialog({ type, record });
  }

  async function reloadAfterMutation(message) {
    setDialog(null);
    setNotice(message);
    setMutationError('');
    setSaving(false);
    await load();
  }

  async function save(values) {
    if (!dialog) return;
    setSaving(true);
    setMutationError('');
    try {
      const { type, record } = dialog;
      if (type === 'invoice') {
        const payload = { ...values, student_id: Number(values.student_id), total_amount: Number(values.total_amount) };
        if (record) await api.put(`/admin/invoices/${record.invoice_id}`, payload);
        else await api.post('/admin/invoices', payload);
        await reloadAfterMutation(record ? 'Invoice updated.' : 'Invoice created.');
      } else if (type === 'payment') {
        await api.post('/admin/payments', { ...values, invoice_id: Number(values.invoice_id), amount_paid: Number(values.amount_paid) });
        await reloadAfterMutation('Payment recorded.');
      } else if (type === 'fee') {
        await api.post('/admin/fees', { ...values, program_id: Number(values.program_id), semester_id: Number(values.semester_id), invoice_id: Number(values.invoice_id) });
        await reloadAfterMutation('Fee mapping created.');
      } else if (type === 'book') {
        const payload = { ...values, total_copies: Number(values.total_copies), isbn: values.isbn || null, category: values.category || null };
        if (record) await api.put(`/admin/books/${record.book_id}`, payload);
        else await api.post('/admin/books', payload);
        await reloadAfterMutation(record ? 'Book updated.' : 'Book added.');
      } else if (type === 'loan') {
        await api.post('/admin/book-loans', { ...values, book_id: Number(values.book_id), user_id: Number(values.user_id) });
        await reloadAfterMutation('Book issued.');
      } else if (type === 'fine') {
        await api.post('/admin/fines', { book_loan_id: Number(values.book_loan_id), amount: Number(values.amount) });
        await reloadAfterMutation('Fine created.');
      } else if (type === 'room') {
        const payload = { ...values, capacity: Number(values.capacity) };
        if (record) await api.put(`/admin/hostel-rooms/${record.hostel_room_id}`, payload);
        else await api.post('/admin/hostel-rooms', payload);
        await reloadAfterMutation(record ? 'Room updated.' : 'Room created.');
      } else if (type === 'hostelAllocation') {
        await api.post('/admin/hostel-allocations', { student_id: Number(values.student_id), hostel_room_id: Number(values.hostel_room_id) });
        await reloadAfterMutation('Hostel allocation created.');
      } else if (type === 'bus') {
        const payload = { ...values, capacity: Number(values.capacity) };
        if (record) await api.put(`/admin/buses/${record.buss_id}`, payload);
        else await api.post('/admin/buses', payload);
        await reloadAfterMutation(record ? 'Bus updated.' : 'Bus created.');
      } else if (type === 'route') {
        const payload = { ...values, fare: Number(values.fare) };
        if (record) await api.put(`/admin/routes/${record.route_id}`, payload);
        else await api.post('/admin/routes', payload);
        await reloadAfterMutation(record ? 'Route updated.' : 'Route created.');
      } else if (type === 'transportAllocation') {
        await api.post('/admin/transport-allocations', {
          student_id: Number(values.student_id), buss_id: Number(values.buss_id), route_id: Number(values.route_id)
        });
        await reloadAfterMutation('Transport allocation created.');
      } else {
        await api.put(`/admin/transport-allocations/${record.transport_allocation_id}`, {
          buss_id: Number(values.buss_id), route_id: Number(values.route_id)
        });
        await reloadAfterMutation('Transport allocation updated.');
      }
    } catch (requestError) {
      setMutationError(errorText(requestError, 'Unable to save this record.'));
    } finally {
      setSaving(false);
    }
  }

  async function perform(action, message) {
    setSaving(true);
    setNotice('');
    setError('');
    setMutationError('');
    try {
      await action();
      setNotice(message);
      await load();
    } catch (requestError) {
      setMutationError(errorText(requestError, 'Unable to complete this operation.'));
    } finally {
      setSaving(false);
    }
  }

  function confirmDelete(label, action, successMessage) {
    setConfirmation({ label, action, successMessage });
  }

  async function confirmMutation() {
    if (!confirmation) return;
    setMutationError('');
    setSaving(true);
    try {
      await confirmation.action();
      setNotice(confirmation.successMessage);
      setConfirmation(null);
      await load();
    } catch (requestError) {
      setMutationError(errorText(requestError, 'Unable to complete this operation.'));
    } finally {
      setSaving(false);
    }
  }

  const search = (name) => searches[name] || '';
  const setSearch = (name) => (value) => setSearches((current) => ({ ...current, [name]: value }));
  const filter = (name) => filters[name] || '';
  const setFilter = (name) => (value) => setFilters((current) => ({ ...current, [name]: value }));
  const commonActions = (edit, remove) => (row) => <>
    {edit && <ActionButton label="Edit record" disabled={saving} onClick={() => start(edit, row)}><Pencil size={15}/></ActionButton>}
    {remove && <ActionButton label="Delete record" disabled={saving} danger onClick={() => remove(row)}><Trash2 size={15}/></ActionButton>}
  </>;

  let content = null;
  if (module === 'finance') {
    content = <>
      <div className="phase6-toolbar-actions">
        <button className="primary-btn compact" onClick={() => start('invoice')}><Plus size={16}/> New invoice</button>
        <button className="secondary-btn phase6-button" onClick={() => start('payment')} disabled={!data.invoices?.length}><Plus size={16}/> Record payment</button>
        <button className="secondary-btn phase6-button" onClick={() => start('fee')} disabled={!data.programs?.length || !data.semesters?.length}><Plus size={16}/> Map fee</button>
      </div>
      <DataTable title="Invoices" rows={data.invoices || []} search={search('invoices')} onSearch={setSearch('invoices')}
        columns={ [['invoice_id','Invoice'],['student_id_no','Student ID'],['student_name','Student'],['issue_date','Issued'],['due_date','Due'],['total_amount','Total'],['paid_amount','Paid'],['outstanding_balance','Outstanding'],['status','Status']] }
        filterField="status" filterValue={filter('invoiceStatus')} onFilter={setFilter('invoiceStatus')} filterOptions={[...new Set((data.invoices || []).map((row) => row.status).filter(Boolean))].map((value) => ({ value, label: value }))}
        actions={commonActions('invoice', (row) => confirmDelete(`invoice #${row.invoice_id}`, () => api.delete(`/admin/invoices/${row.invoice_id}`), 'Invoice deleted.'))}
        emptyText="No invoices are recorded."/>
      <DataTable title="Payment history" rows={data.payments || []} search={search('payments')} onSearch={setSearch('payments')}
        columns={ [['payment_id','Payment'],['invoice_id','Invoice'],['student_id_no','Student ID'],['student_name','Student'],['payment_date','Date'],['amount_paid','Amount'],['method','Method'],['outstanding_balance','Balance']] }
        emptyText="No payments are recorded."/>
      <DataTable title="Fee mappings" rows={data.fees || []} search={search('fees')} onSearch={setSearch('fees')}
        columns={ [['program_name','Program'],['semester_name','Semester'],['fee_type','Fee type'],['student_id_no','Student ID'],['invoice_id','Invoice'],['invoice_amount','Invoice amount'],['invoice_status','Status']] }
        actions={(row) => <ActionButton label="Remove fee mapping" disabled={saving} danger onClick={() => confirmDelete('this fee mapping', () => api.delete(`/admin/fees/${row.program_id}/${row.semester_id}/${encodeURIComponent(row.fee_type)}`), 'Fee mapping removed.')}><Trash2 size={15}/></ActionButton>}
        emptyText="No fee mappings are recorded."/>
    </>;
  } else if (module === 'library') {
    content = <>
      <div className="phase6-toolbar-actions">
        <button className="primary-btn compact" onClick={() => start('book')}><Plus size={16}/> Add book</button>
        <button className="secondary-btn phase6-button" onClick={() => start('loan')} disabled={!data.books?.length || !data.students?.length}><Plus size={16}/> Issue book</button>
        <button className="secondary-btn phase6-button" onClick={() => start('fine')} disabled={!data.loans?.length}><Plus size={16}/> Add fine</button>
      </div>
      <DataTable title="Book catalogue" rows={data.books || []} search={search('books')} onSearch={setSearch('books')}
        columns={ [['title','Title'],['author','Author'],['isbn','ISBN'],['category','Category'],['total_copies','Copies'],['available_copies','Available'],['issued_copies','Issued']] }
        actions={commonActions('book', (row) => confirmDelete(`book "${row.title}"`, () => api.delete(`/admin/books/${row.book_id}`), 'Book deleted.'))}
        emptyText="No books are in the catalogue."/>
      <DataTable title="Book loans" rows={data.loans || []} search={search('loans')} onSearch={setSearch('loans')}
        columns={ [['book_title','Book'],['student_id_no','Student ID'],['borrower_name','Borrower'],['issue_date','Issued'],['due_date','Due'],['return_date','Returned'],['status','Status']] }
        filterField="status" filterValue={filter('loanStatus')} onFilter={setFilter('loanStatus')} filterOptions={[...new Set((data.loans || []).map((row) => row.status).filter(Boolean))].map((value) => ({ value, label: value }))}
        actions={(row) => !row.return_date && <ActionButton label="Mark returned" disabled={saving} onClick={() => perform(() => api.post(`/admin/book-loans/${row.book_loan_id}/return`), 'Book returned.')}>Return</ActionButton>}
        emptyText="No book loans are recorded."/>
      <DataTable title="Fines" rows={data.fines || []} search={search('fines')} onSearch={setSearch('fines')}
        columns={ [['book_title','Book'],['student_id_no','Student ID'],['borrower_name','Borrower'],['amount','Amount'],['is_paid','Paid']] }
        actions={(row) => !Number(row.is_paid) && <ActionButton label="Mark fine paid" disabled={saving} onClick={() => perform(() => api.patch(`/admin/fines/${row.fine_id}/pay`), 'Fine marked paid.')}>Mark paid</ActionButton>}
        emptyText="No fines are recorded."/>
    </>;
  } else if (module === 'hostels') {
    content = <>
      <div className="phase6-toolbar-actions">
        <button className="primary-btn compact" onClick={() => start('room')}><Plus size={16}/> Add room</button>
        <button className="secondary-btn phase6-button" onClick={() => start('hostelAllocation')} disabled={!data.students?.length || !data.rooms?.length}><Plus size={16}/> Allocate student</button>
      </div>
      <DataTable title="Hostel rooms" rows={data.rooms || []} search={search('rooms')} onSearch={setSearch('rooms')}
        columns={ [['room_number','Room'],['capacity','Capacity'],['occupied','Occupied'],['available_vacancy','Vacancies'],['allocation_count','Allocations']] }
        actions={commonActions('room', (row) => confirmDelete(`room ${row.room_number}`, () => api.delete(`/admin/hostel-rooms/${row.hostel_room_id}`), 'Room deleted.'))}
        emptyText="No hostel rooms are configured."/>
      <DataTable title="Student allocations" rows={data.allocations || []} search={search('allocations')} onSearch={setSearch('allocations')}
        columns={ [['student_id_no','Student ID'],['student_name','Student'],['room_number','Room'],['allotment_date','Allotted'],['occupied','Room occupancy'],['available_vacancy','Vacancies']] }
        filterField="hostel_room_id" filterValue={filter('hostelRoom')} onFilter={setFilter('hostelRoom')} filterOptions={(data.rooms || []).map((room) => ({ value: room.hostel_room_id, label: room.room_number }))}
        actions={(row) => <ActionButton label="Deallocate student" danger disabled={saving} onClick={() => confirmDelete(`${row.student_name}'s room allocation`, () => api.delete(`/admin/hostel-allocations/${row.hostel_allocation_id}`), 'Student deallocated.') }><Trash2 size={15}/></ActionButton>}
        emptyText="No students are allocated to hostel rooms."/>
    </>;
  } else {
    content = <>
      <div className="phase6-toolbar-actions">
        <button className="primary-btn compact" onClick={() => start('bus')}><Plus size={16}/> Add bus</button>
        <button className="secondary-btn phase6-button" onClick={() => start('route')}><Plus size={16}/> Add route</button>
        <button className="secondary-btn phase6-button" onClick={() => start('transportAllocation')} disabled={!data.students?.length || !data.buses?.length || !data.routes?.length}><Plus size={16}/> Allocate student</button>
      </div>
      <DataTable title="Buses" rows={data.buses || []} search={search('buses')} onSearch={setSearch('buses')}
        columns={ [['reg_number','Registration'],['capacity','Capacity'],['allocated_students','Allocated'],['available_seats','Available seats'],['driver_name','Driver'],['driver_phone','Phone']] }
        actions={commonActions('bus', (row) => confirmDelete(`bus ${row.reg_number}`, () => api.delete(`/admin/buses/${row.buss_id}`), 'Bus deleted.'))}
        emptyText="No buses are configured."/>
      <DataTable title="Routes" rows={data.routes || []} search={search('routes')} onSearch={setSearch('routes')}
        columns={ [['start_point','Start'],['end_point','Destination'],['fare','Fare'],['allocated_students','Allocated students']] }
        actions={commonActions('route', (row) => confirmDelete(`route ${row.start_point} to ${row.end_point}`, () => api.delete(`/admin/routes/${row.route_id}`), 'Route deleted.'))}
        emptyText="No routes are configured."/>
      <DataTable title="Student allocations" rows={data.allocations || []} search={search('allocations')} onSearch={setSearch('allocations')}
        columns={ [['student_id_no','Student ID'],['student_name','Student'],['reg_number','Bus'],['start_point','Start'],['end_point','Destination'],['fare','Fare']] }
        filterField="route_id" filterValue={filter('transportRoute')} onFilter={setFilter('transportRoute')} filterOptions={(data.routes || []).map((route) => ({ value: route.route_id, label: `${route.start_point} → ${route.end_point}` }))}
        actions={(row) => <>
          <ActionButton label="Edit allocation" disabled={saving} onClick={() => start('transportEdit', row)}><Pencil size={15}/></ActionButton>
          <ActionButton label="Remove allocation" disabled={saving} danger onClick={() => confirmDelete(`${row.student_name}'s transport allocation`, () => api.delete(`/admin/transport-allocations/${row.transport_allocation_id}`), 'Transport allocation removed.')}><Trash2 size={15}/></ActionButton>
        </>}
        emptyText="No students are allocated to transport."/>
      <p className="phase4-context">The database has no bus-route compatibility relationship, so route-to-bus suitability cannot be validated.</p>
    </>;
  }

  if (!moduleInfo[module]) return <div className="alert">Unknown management module: {module}</div>;
  if (loading) return <div className="empty"><LoaderCircle className="spin" size={20}/> Loading {moduleInfo[module].title.toLowerCase()}…</div>;

  return <section className="phase6-page">
    <header className="academic-page-header">
      <div><span className="eyebrow">ADMINISTRATION</span><h1>{moduleInfo[module].title}</h1><p>{moduleInfo[module].description}</p></div>
      <button type="button" className="secondary-btn phase6-button" onClick={() => setRetry((value) => value + 1)} disabled={loading}><RefreshCw size={16}/> Retry / refresh</button>
    </header>
    {error && <div className="alert" role="alert">{error}<button type="button" className="inline-button" onClick={() => setRetry((value) => value + 1)}>Retry</button></div>}
    {mutationError && <div className="alert" role="alert">{mutationError}</div>}
    {notice && <div className="phase6-success" role="status">{notice}<button type="button" onClick={() => setNotice('')} aria-label="Dismiss notification">×</button></div>}
    {content}
    {dialog && <ManagementDialog module={module} type={dialog.type} record={dialog.record} data={data} saving={saving} error={mutationError}
      onClose={() => { if (!saving) { setDialog(null); setMutationError(''); } }} onSubmit={save}/>}
    {confirmation && <ConfirmationDialog confirmation={confirmation} saving={saving} error={mutationError}
      onClose={() => { if (!saving) setConfirmation(null); }} onConfirm={confirmMutation}/>}
  </section>;
}
