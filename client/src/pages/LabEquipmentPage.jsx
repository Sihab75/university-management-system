import { useCallback, useEffect, useMemo, useState } from 'react';
import { LoaderCircle, Pencil, Plus, RefreshCw, Search, Trash2, X } from 'lucide-react';
import api from '../services/api';

const errorText = (error, fallback) => error.response?.data?.message || error.message || fallback;

function EquipmentTable({ rows, actions }) {
  return <div className="table-wrap">
    <table className="phase6-table">
      <thead><tr><th>Name</th><th>Total quantity</th><th>Available quantity</th><th>Condition</th>{actions && <th>Actions</th>}</tr></thead>
      <tbody>{rows.map((row) => <tr key={row.lab_equipment}>
        <td><strong>{row.name}</strong></td>
        <td>{row.total_qty}</td>
        <td><span className={`status-pill ${Number(row.available_qty)>0?'status-active':'status-inactive'}`}>{row.available_qty} available</span></td>
        <td><span className="condition-badge">{row.condition}</span></td>
        {actions && <td><div className="phase6-actions">{actions(row)}</div></td>}
      </tr>)}</tbody>
    </table>
  </div>;
}

function EquipmentDialog({ record, saving, error, onClose, onSubmit }) {
  const [values, setValues] = useState(() => ({
    name: record?.name ?? '',
    total_qty: record?.total_qty ?? '',
    available_qty: record?.available_qty ?? '',
    condition: record?.condition ?? ''
  }));
  const [validationError, setValidationError] = useState('');

  function change(event) {
    const { name, value } = event.target;
    setValues((current) => ({ ...current, [name]: value }));
    setValidationError('');
  }

  function submit(event) {
    event.preventDefault();
    const total = Number(values.total_qty);
    const available = Number(values.available_qty);
    if (!values.name.trim() || values.name.trim().length > 100) {
      setValidationError('Name is required and must be at most 100 characters.');
      return;
    }
    if (!values.condition.trim() || values.condition.trim().length > 50) {
      setValidationError('Condition is required and must be at most 50 characters.');
      return;
    }
    if (!Number.isSafeInteger(total) || total < 0 || !Number.isSafeInteger(available) || available < 0) {
      setValidationError('Quantities must be non-negative integers.');
      return;
    }
    if (available > total) {
      setValidationError('Available quantity cannot exceed total quantity.');
      return;
    }
    onSubmit({ name: values.name.trim(), total_qty: total, available_qty: available, condition: values.condition.trim() });
  }

  return <div className="dialog-backdrop" role="presentation">
    <section className="dialog-card" role="dialog" aria-modal="true" aria-labelledby="lab-equipment-dialog-title">
      <div className="dialog-heading">
        <div><span className="eyebrow">LABORATORY</span><h2 id="lab-equipment-dialog-title">{record ? 'Edit equipment' : 'Add equipment'}</h2></div>
        <button type="button" className="icon-btn" onClick={onClose} disabled={saving} aria-label="Close form"><X size={19}/></button>
      </div>
      <form className="phase4-form" onSubmit={submit}>
        <label>Name<input name="name" value={values.name} onChange={change} maxLength={100} required /></label>
        <label>Total quantity<input name="total_qty" type="number" min="0" step="1" value={values.total_qty} onChange={change} required /></label>
        <label>Available quantity<input name="available_qty" type="number" min="0" step="1" value={values.available_qty} onChange={change} required /></label>
        <label>Condition<input name="condition" value={values.condition} onChange={change} maxLength={50} required /></label>
        {(validationError || error) && <div className="alert form-alert" role="alert">{validationError || error}</div>}
        <div className="dialog-actions">
          <button type="button" className="secondary-btn" onClick={onClose} disabled={saving}>Cancel</button>
          <button type="submit" className="primary-btn compact" disabled={saving}>
            {saving ? <><LoaderCircle className="spin" size={16}/> Saving…</> : record ? 'Save changes' : 'Add equipment'}
          </button>
        </div>
      </form>
    </section>
  </div>;
}

function EquipmentDeleteDialog({ record, saving, error, onClose, onConfirm }) {
  return <div className="dialog-backdrop" role="presentation">
    <section className="dialog-card confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="lab-delete-title">
      <div className="dialog-heading">
        <div><span className="eyebrow">CONFIRM DELETION</span><h2 id="lab-delete-title">Delete equipment?</h2></div>
        <button type="button" className="icon-btn" onClick={onClose} disabled={saving} aria-label="Close confirmation"><X size={19}/></button>
      </div>
      <p><strong>{record.name}</strong> will be deleted only if it has no dependent inventory history. Existing records remain protected.</p>
      {error && <div className="alert" role="alert">{error}</div>}
      <div className="dialog-actions">
        <button type="button" className="secondary-btn" onClick={onClose} disabled={saving}>Cancel</button>
        <button type="button" className="danger-btn" onClick={onConfirm} disabled={saving}>
          {saving ? <><LoaderCircle className="spin" size={16}/> Deleting…</> : 'Delete equipment'}
        </button>
      </div>
    </section>
  </div>;
}

export default function LabEquipmentPage() {
  const [equipment, setEquipment] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [mutationError, setMutationError] = useState('');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const [dialog, setDialog] = useState(null);
  const [search, setSearch] = useState('');
  const [condition, setCondition] = useState('');
  const [retry, setRetry] = useState(0);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await api.get('/admin/lab-equipment');
      if (!Array.isArray(response.data)) throw new Error('Lab equipment API returned an unexpected response.');
      setEquipment(response.data);
    } catch (requestError) {
      setEquipment(null);
      setError(errorText(requestError, 'Unable to load lab equipment.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load, retry]);

  const conditions = useMemo(
    () => [...new Set((equipment || []).map((row) => row.condition).filter(Boolean))].sort(),
    [equipment]
  );
  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (equipment || []).filter((row) =>
      (!term || row.name.toLowerCase().includes(term)) &&
      (!condition || row.condition === condition)
    );
  }, [condition, equipment, search]);

  function start(record = null) {
    setMutationError('');
    setDialog({ record });
  }

  async function save(values) {
    if (!dialog) return;
    setSaving(true);
    setMutationError('');
    try {
      if (dialog.record) {
        await api.put(`/admin/lab-equipment/${dialog.record.lab_equipment}`, values);
        setNotice('Lab equipment updated.');
      } else {
        await api.post('/admin/lab-equipment', values);
        setNotice('Lab equipment added.');
      }
      setDialog(null);
      await load();
    } catch (requestError) {
      setMutationError(errorText(requestError, 'Unable to save lab equipment.'));
    } finally {
      setSaving(false);
    }
  }

  async function remove(record) {
    setSaving(true);
    setMutationError('');
    setNotice('');
    try {
      await api.delete(`/admin/lab-equipment/${record.lab_equipment}`);
      setNotice('Lab equipment deleted.');
      setDeleteTarget(null);
      await load();
    } catch (requestError) {
      setMutationError(errorText(requestError, 'Unable to delete lab equipment.'));
    } finally {
      setSaving(false);
    }
  }

  return <section className="phase6-page">
    <header className="academic-page-header">
      <div><span className="eyebrow">ADMINISTRATION</span><h1>Lab Equipment</h1><p>Manage laboratory inventory and equipment condition.</p></div>
      <div className="phase6-toolbar-actions">
        <button type="button" className="secondary-btn phase6-button" onClick={() => setRetry((value) => value + 1)} disabled={loading}>
          <RefreshCw size={16}/> Retry / refresh
        </button>
        <button type="button" className="primary-btn compact phase6-button" onClick={() => start()} disabled={loading}>
          <Plus size={16}/> Add equipment
        </button>
      </div>
    </header>
    {error && <div className="alert" role="alert">{error}<button type="button" className="inline-button" onClick={() => setRetry((value) => value + 1)}>Retry</button></div>}
    {mutationError && !dialog && <div className="alert" role="alert">{mutationError}</div>}
    {notice && <div className="phase6-success" role="status">{notice}<button type="button" onClick={() => setNotice('')} aria-label="Dismiss notification">×</button></div>}
    {loading ? <div className="empty"><LoaderCircle className="spin" size={20}/> Loading lab equipment…</div> :
      !error && equipment && <section className="panel phase6-list-panel">
        <div className="phase6-list-toolbar">
          <div><h2>Equipment inventory</h2><p>{filtered.length} of {equipment.length} records</p></div>
          <div className="phase6-list-controls">
            <label className="academic-search"><Search size={16}/><input aria-label="Search lab equipment" placeholder="Search equipment name…" value={search} onChange={(event) => setSearch(event.target.value)}/></label>
            <label className="academic-filter"><span>Condition</span><select aria-label="Filter by condition" value={condition} onChange={(event) => setCondition(event.target.value)}>
              <option value="">All conditions</option>{conditions.map((value) => <option key={value} value={value}>{value}</option>)}
            </select></label>
          </div>
        </div>
        {!equipment.length ? <div className="empty">No lab equipment records are available.</div> :
          !filtered.length ? <div className="empty">No equipment matches this search or condition.</div> :
            <EquipmentTable rows={filtered} actions={(record) => <>
              <button type="button" className="phase6-action" aria-label={`Edit ${record.name}`} title="Edit equipment" disabled={saving} onClick={() => start(record)}><Pencil size={15}/></button>
              <button type="button" className="phase6-action danger" aria-label={`Delete ${record.name}`} title="Delete equipment" disabled={saving} onClick={() => { setMutationError(''); setDeleteTarget(record); }}><Trash2 size={15}/></button>
            </>}/>}
      </section>}
    {dialog && <EquipmentDialog record={dialog.record} saving={saving} error={mutationError} onClose={() => { if (!saving) { setDialog(null); setMutationError(''); } }} onSubmit={save}/>}
    {deleteTarget && <EquipmentDeleteDialog record={deleteTarget} saving={saving} error={mutationError}
      onClose={() => { if (!saving) setDeleteTarget(null); }} onConfirm={() => remove(deleteTarget)}/>}
  </section>;
}

export function LabEquipmentInventory({ role }) {
  const [equipment, setEquipment] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const endpoint = role === 'Student' ? '/students/lab-equipment' : '/teachers/lab-equipment';

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    api.get(endpoint).then((response) => {
      if (!Array.isArray(response.data)) throw new Error('Lab equipment API returned an unexpected response.');
      if (active) setEquipment(response.data);
    }).catch((requestError) => {
      if (active) {
        setEquipment(null);
        setError(errorText(requestError, 'Unable to load lab equipment inventory.'));
      }
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [endpoint, retry]);

  return <section className="phase6-page">
    <header className="academic-page-header">
      <div><span className="eyebrow">LABORATORY</span><h1>Lab Equipment Inventory</h1><p>Read-only equipment availability for {role.toLowerCase()}s.</p></div>
      <button type="button" className="secondary-btn phase6-button" onClick={() => setRetry((value) => value + 1)} disabled={loading}>
        <RefreshCw size={16}/> Retry / refresh
      </button>
    </header>
    {error && <div className="alert" role="alert">{error}<button type="button" className="inline-button" onClick={() => setRetry((value) => value + 1)}>Retry</button></div>}
    {loading ? <div className="empty"><LoaderCircle className="spin" size={20}/> Loading lab equipment…</div> :
      !error && equipment && <section className="panel phase6-list-panel">
        <div className="phase6-list-toolbar"><div><h2>Equipment inventory</h2><p>{equipment.length} records</p></div></div>
        {!equipment.length ? <div className="empty">No lab equipment records are available.</div> : <EquipmentTable rows={equipment}/>}
      </section>}
  </section>;
}
