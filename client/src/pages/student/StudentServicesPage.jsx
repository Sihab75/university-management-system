import { useEffect, useState } from 'react';
import { LoaderCircle, RefreshCw } from 'lucide-react';
import api from '../../services/api';

const services = {
  finance: {
    title: 'My Finance',
    endpoint: '/students/finance',
    description: 'Your invoices, outstanding balances, payment history, and fee mappings.'
  },
  library: {
    title: 'My Library',
    endpoint: '/students/library',
    description: 'Your book loans, due dates, returns, and fines.'
  },
  hostel: {
    title: 'My Hostel',
    endpoint: '/students/hostel',
    description: 'Your current room allocation and room vacancy information.'
  },
  transport: {
    title: 'My Transport',
    endpoint: '/students/transport',
    description: 'Your bus, route, fare, and current seat allocation.'
  }
};

function Table({ title, rows, columns, empty }) {
  return <article className="panel phase6-list-panel">
    <div className="phase6-list-toolbar"><div><h2>{title}</h2><p>{rows.length} records</p></div></div>
    {!rows.length ? <div className="empty">{empty}</div> :
      <div className="table-wrap"><table className="phase6-table"><thead><tr>{columns.map(([key, label]) => <th key={key}>{label}</th>)}</tr></thead>
        <tbody>{rows.map((row, index) => <tr key={row.payment_id || row.book_loan_id || row.hostel_allocation_id || row.transport_allocation_id || row.invoice_id || `${row.program_id}-${row.semester_id}-${row.fee_type}` || index}>
          {columns.map(([key]) => <td key={key}>{row[key] === null || row[key] === undefined || row[key] === '' ? '—' : String(row[key])}</td>)}
        </tr>)}</tbody>
      </table></div>}
  </article>;
}

export default function StudentServicesPage({ module }) {
  const service = services[module] || null;
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (!service) {
      setLoading(false);
      setError('Unknown student service.');
      return undefined;
    }
    let active = true;
    setLoading(true);
    setError('');
    api.get(service.endpoint).then((response) => {
      if (module === 'finance') {
        if (!response.data || !Array.isArray(response.data.invoices) || !Array.isArray(response.data.payments) || !Array.isArray(response.data.fees)) {
          throw new Error('Finance API returned an unexpected response.');
        }
      } else if (!Array.isArray(response.data)) {
        throw new Error(`${service.title} API returned an unexpected response.`);
      }
      if (active) setData(response.data);
    }).catch((requestError) => {
      if (active) {
        setData(null);
        setError(requestError.response?.data?.message || requestError.message || `Unable to load ${service.title.toLowerCase()}.`);
      }
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [module, retry, service?.endpoint, service?.title]);

  if (!service) return <div className="alert" role="alert">Unknown student service.</div>;
  const invoices = data?.invoices || [];
  const invoiceTotal = invoices.reduce((sum, item) => sum + Number(item.total_amount || 0), 0);
  const totalOutstanding = invoices.reduce((sum, invoice) => sum + Number(invoice.outstanding_balance || 0), 0);
  const totalPaid = invoices.reduce((sum, invoice) => sum + Number(invoice.paid_amount || 0), 0);
  const formatTaka = (amount) => `৳ ${Number(amount).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  return <section className="student-services-page">
    <header className="academic-page-header">
      <div><span className="eyebrow">MY STUDENT RECORDS</span><h1>{service.title}</h1><p>{service.description}</p></div>
      <button type="button" className="secondary-btn phase6-button" onClick={() => setRetry((value) => value + 1)} disabled={loading}><RefreshCw size={16}/> Retry / refresh</button>
    </header>
    {error && <div className="alert" role="alert">{error}<button type="button" className="inline-button" onClick={() => setRetry((value) => value + 1)}>Retry</button></div>}
    {loading && <div className="empty"><LoaderCircle className="spin" size={20}/> Loading your records…</div>}
    {!loading && !error && module === 'finance' && <>
      <section className="stat-grid">
        <article className="stat-card"><div className="stat-icon">৳</div><div className="stat-copy"><span>Invoice total</span><strong>{formatTaka(invoiceTotal)}</strong></div></article>
        <article className="stat-card"><div className="stat-icon">✓</div><div className="stat-copy"><span>Paid</span><strong>{formatTaka(totalPaid)}</strong></div></article>
        <article className="stat-card"><div className="stat-icon">!</div><div className="stat-copy"><span>Outstanding</span><strong>{formatTaka(totalOutstanding)}</strong></div></article>
      </section>
      <Table title="Invoices" rows={data.invoices} columns={ [['invoice_id','Invoice'],['issue_date','Issued'],['due_date','Due'],['total_amount','Total'],['paid_amount','Paid'],['outstanding_balance','Outstanding'],['status','Status']] } empty="No invoices are associated with your account."/>
      <Table title="Payment history" rows={data.payments} columns={ [['invoice_id','Invoice'],['payment_date','Date'],['amount_paid','Amount'],['method','Method']] } empty="No payments are recorded."/>
      <Table title="Program fee mappings" rows={data.fees} columns={ [['program_name','Program'],['semester_name','Semester'],['fee_type','Fee type'],['invoice_amount','Invoice amount'],['invoice_status','Invoice status']] } empty="No fee mappings are associated with your account."/>
    </>}
    {!loading && !error && module === 'library' && <Table title="My loans and fines" rows={data || []}
      columns={ [['title','Book'],['author','Author'],['issue_date','Issued'],['due_date','Due'],['return_date','Returned'],['status','Status'],['overdue','Overdue'],['fine_count','Fines'],['fine_amount','Fine total'],['unpaid_fine_amount','Unpaid fines']] }
      empty="You have no book loans."/>}
    {!loading && !error && module === 'hostel' && <Table title="My room allocations" rows={data || []}
      columns={ [['room_number','Room'],['allotment_date','Allotted'],['capacity','Capacity'],['occupied','Occupied'],['available_vacancy','Vacancies']] }
      empty="You do not have a hostel allocation."/>}
    {!loading && !error && module === 'transport' && <Table title="My transport allocation" rows={data || []}
      columns={ [['reg_number','Bus'],['driver_name','Driver'],['driver_phone','Driver phone'],['start_point','Start'],['end_point','Destination'],['fare','Fare'],['allocated_students','Bus allocations']] }
      empty="You do not have a transport allocation."/>}
  </section>;
}
