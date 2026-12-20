import { Component, useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import api from './services/api';
import AdminStudentsPage from './pages/admin/StudentsPage';
import AdminTeachersPage from './pages/admin/TeachersPage';
import AcademicStructurePage, { AcademicStructureOverview } from './pages/admin/AcademicStructurePage';
import AcademicOperationsPage from './pages/admin/AcademicOperationsPage';
import AssessmentManagementPage from './pages/admin/AssessmentManagementPage';
import Phase6ManagementPage from './pages/admin/Phase6ManagementPage';
import StudentServicesPage from './pages/student/StudentServicesPage';
import TeacherAttendancePage from './pages/teacher/AttendancePage';
import TeacherMarksEntryPage from './pages/teacher/MarksEntryPage';
import LabEquipmentPage, { LabEquipmentInventory } from './pages/LabEquipmentPage';
import {
  LayoutDashboard, Users, GraduationCap, BookOpen, CalendarDays, ClipboardCheck,
  FileText, WalletCards, Library, Building2, Bus, FlaskConical, LogOut, Bell,
  Search, ChevronRight, Menu, X, UserRound, Award, Landmark, LoaderCircle, RefreshCw,
  PanelLeftClose, PanelLeftOpen, Settings, ShieldCheck, ChevronDown, KeyRound, CalendarCheck, Plus
} from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

class AppErrorBoundary extends Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error('Application render error:', error, info.componentStack);
  }

  render() {
    if (this.state.error) {
      return (
        <main className="error-screen" role="alert">
          <h1>This page could not be displayed</h1>
          <p>{this.state.error.message}</p>
          <button className="primary-btn compact" onClick={() => window.location.reload()}>Reload page</button>
        </main>
      );
    }
    return this.props.children;
  }
}

function formatColumnLabel(key) {
  return key.replace(/_/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function Login() {
  const [email,setEmail] = useState('');
  const [password,setPassword] = useState('');
  const [error,setError] = useState('');
  const [loading,setLoading] = useState(false);
  const navigate = useNavigate();

  async function submit(event) {
    event.preventDefault();
    if (!email.trim() || !password) {
      setError('Email and password are required');
      return;
    }
    setError(''); setLoading(true);
    try {
      const { data } = await api.post('/auth/login',{email,password});
      localStorage.setItem('ums_token',data.token);
      localStorage.setItem('ums_user',JSON.stringify(data.user));
      navigate(`/${data.user.role.toLowerCase()}`);
    } catch (e) {
      setError(e.response?.data?.message || 'Unable to sign in');
    } finally { setLoading(false); }
  }

  return (
    <main className="login-page">
      <section className="login-brand">
        <div className="brand-mark"><GraduationCap size={34}/></div>
        <div><p>Green University</p><h1>University<br/>Management System</h1></div>
        <div className="login-brand-footer">Academic Excellence • Digital Campus</div>
      </section>
      <section className="login-panel">
        <form className="login-card" onSubmit={submit}>
          <span className="eyebrow">WELCOME BACK</span>
          <h2>Sign in to your account</h2>
          <p className="muted">Access your academic and administrative workspace.</p>
          <label>Email address<input type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="name@university.edu" required /></label>
          <label>Password<input type="password" value={password} onChange={e=>setPassword(e.target.value)} placeholder="Enter your password" required /></label>
          {error && <div className="alert">{error}</div>}
          <button className="primary-btn" disabled={loading}>{loading?'Signing in…':'Sign in'}</button>
        </form>
      </section>
    </main>
  );
}

function Protected({ role, children }) {
  const token = localStorage.getItem('ums_token');
  const user = JSON.parse(localStorage.getItem('ums_user') || 'null');
  if (!token) return <Navigate to="/login" replace />;
  if (role && user?.role !== role) return <Navigate to={`/${user?.role?.toLowerCase() || 'login'}`} replace />;
  return children;
}

const navByRole = {
  Admin: [
    ['Overview',LayoutDashboard],['Students',Users],['Teachers',UserRound],['Teacher Assignments',ClipboardCheck],['Departments',Landmark],
    ['Academic Structure',Building2],['Campuses',Building2],['Faculties',Landmark],['Courses',BookOpen],['Course Offerings',CalendarCheck],['Curriculum',BookOpen],
    ['Sections',BookOpen],['Class Schedules',CalendarDays],['Programs',GraduationCap],['Batches',GraduationCap],['Semesters',CalendarDays],
    ['Attendance',ClipboardCheck],
    ['Examinations',FileText],['Marks Management',ClipboardCheck],['Grades',Award],['Transcripts',FileText],
    ['Finance',WalletCards],['Library',Library],
    ['Hostels',Building2],['Transport',Bus],['Laboratory',FlaskConical],['Account Settings',KeyRound]
  ],
  Student: [['Overview',LayoutDashboard],['Profile',UserRound],['Course Offerings',CalendarCheck],['Course Registration',BookOpen],['Courses',BookOpen],['Schedule',CalendarDays],['Attendance',ClipboardCheck],['Examination Schedule',CalendarDays],['Results',Award],['Finance',WalletCards],['Library',Library],['Hostel',Building2],['Transport',Bus],['Laboratory',FlaskConical],['Account Settings',KeyRound]],
  Teacher: [['Overview',LayoutDashboard],['My Teaching',BookOpen],['Attendance',ClipboardCheck],['Marks Entry',Award],['Profile',UserRound],['Department Courses',BookOpen],['Department Schedule',CalendarDays],['Department Sections',BookOpen],['Laboratory',FlaskConical],['Account Settings',KeyRound]]
};

const academicModuleByNav = {
  Campuses: 'campuses',
  Faculties: 'faculties',
  Departments: 'departments',
  Programs: 'programs',
  Batches: 'batches',
  Semesters: 'semesters'
};

const academicOperationsByNav = {
  Courses: 'courses',
  Curriculum: 'curricula',
  Sections: 'sections',
  'Class Schedules': 'schedules'
};

const assessmentModuleByNav = {
  Examinations: 'examinations',
  'Marks Management': 'marks',
  Grades: 'grades',
  Transcripts: 'transcripts'
};

const phase6ModuleByNav = {
  Finance: 'finance',
  Library: 'library',
  Hostels: 'hostels',
  Transport: 'transport'
};

const navSectionsByRole = {
  Admin: [
    { label: 'Workspace', items: ['Overview', 'Students', 'Teachers', 'Teacher Assignments'] },
    { label: 'Academic', items: ['Academic Structure', 'Campuses', 'Faculties', 'Departments', 'Courses', 'Course Offerings', 'Curriculum', 'Sections', 'Class Schedules', 'Programs', 'Batches', 'Semesters'] },
    { label: 'Assessment', items: ['Examinations', 'Marks Management', 'Grades', 'Transcripts'] },
    { label: 'Campus Services', items: ['Finance', 'Library', 'Hostels', 'Transport', 'Laboratory', 'Attendance'] },
    { label: 'System', items: ['Account Settings'] }
  ],
  Student: [
    { label: 'Student Workspace', items: ['Overview', 'Profile', 'Course Offerings', 'Course Registration', 'Courses', 'Schedule', 'Attendance', 'Examination Schedule', 'Results'] },
    { label: 'Campus Services', items: ['Finance', 'Library', 'Hostel', 'Transport', 'Laboratory'] },
    { label: 'System', items: ['Account Settings'] }
  ],
  Teacher: [
    { label: 'Teaching Workspace', items: ['Overview', 'My Teaching', 'Attendance', 'Marks Entry', 'Profile'] },
    { label: 'Department Information', items: ['Department Courses', 'Department Schedule', 'Department Sections'] },
    { label: 'Campus Services', items: ['Laboratory'] },
    { label: 'System', items: ['Account Settings'] }
  ]
};

function Shell({ role, children }) {
  const [open,setOpen] = useState(() => window.innerWidth > 900);
  const [mobileOpen,setMobileOpen] = useState(false);
  const [active,setActive] = useState('Overview');
  const [navSearch,setNavSearch] = useState('');
  const navigate = useNavigate();
  const user = JSON.parse(localStorage.getItem('ums_user') || 'null');
  function logout() { localStorage.removeItem('ums_token'); localStorage.removeItem('ums_user'); navigate('/login'); }
  function selectNav(label) {
    setActive(label);
    setNavSearch('');
    setMobileOpen(false);
  }
  const filteredSections = navSectionsByRole[role].map((section) => ({
    ...section,
    items: section.items.filter((label) =>
      !navSearch.trim() || label.toLowerCase().includes(navSearch.trim().toLowerCase())
    )
  })).filter((section) => section.items.length);
  const today = new Date().toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  return (
    <div className={`app-shell ${open ? '' : 'sidebar-collapsed'}`}>
      {mobileOpen && <button type="button" className="sidebar-scrim" aria-label="Close navigation" onClick={() => setMobileOpen(false)} />}
      <aside className={`sidebar ${open ? '' : 'collapsed'} ${mobileOpen ? 'mobile-open' : ''}`}>
        <div className="sidebar-brand">
          <div className="mini-mark"><GraduationCap size={21}/></div>
          {open && <div className="brand-copy"><strong>University ERP</strong><span>Green University</span></div>}
          <button type="button" className="sidebar-mobile-close" onClick={() => setMobileOpen(false)} aria-label="Close navigation"><X size={18}/></button>
        </div>
        {open && <div className="sidebar-search">
          <Search size={15}/>
          <input value={navSearch} onChange={(event) => setNavSearch(event.target.value)} placeholder="Search navigation" aria-label="Search navigation"/>
        </div>}
        <nav className="sidebar-nav" aria-label={`${role} navigation`}>
          {filteredSections.map((section) => (
            <div className="nav-section" key={section.label}>
              {open && <span className="nav-section-label">{section.label}</span>}
              {section.items.map((label) => {
                const item = navByRole[role].find(([navLabel]) => navLabel === label);
                const Icon = item?.[1] || LayoutDashboard;
                return (
                  <button key={label} type="button" className={active===label?'nav-item active':'nav-item'} onClick={() => selectNav(label)} title={open ? undefined : label}>
                    <Icon size={18}/>{open && <span>{label}</span>}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>
        <div className="sidebar-footer">
          <button type="button" className="nav-item" onClick={() => setOpen(!open)} title={open ? 'Collapse sidebar' : 'Expand sidebar'}>
            {open ? <PanelLeftClose size={18}/> : <PanelLeftOpen size={18}/>} {open && <span>Collapse</span>}
          </button>
          <button type="button" className="nav-item logout" onClick={logout}>
            <LogOut size={18}/>{open && <span>Sign out</span>}
          </button>
        </div>
      </aside>
      <section className="workspace">
        <header className="topbar">
          <button type="button" className="icon-btn mobile-menu" onClick={() => setMobileOpen(true)} aria-label="Open navigation"><Menu size={20}/></button>
          <button type="button" className="icon-btn desktop-sidebar-toggle" onClick={() => setOpen(!open)} aria-label={open ? 'Collapse sidebar' : 'Expand sidebar'}>
            {open ? <PanelLeftClose size={19}/> : <PanelLeftOpen size={19}/>}
          </button>
          <div className="topbar-context">
            <span>{role} portal</span>
            <strong>{active}</strong>
          </div>
          <div className="topbar-actions">
            <span className="topbar-date">{today}</span>
            <button type="button" className="icon-btn" aria-label="Notifications"><Bell size={18}/></button>
            <div className="topbar-profile">
              <div className="avatar">{user?.name?.split(' ').map(x=>x[0]).join('').slice(0,2)}</div>
              <div className="user-meta"><strong>{user?.name}</strong><span>{role}</span></div>
              <ChevronDown size={14} className="profile-chevron"/>
            </div>
          </div>
        </header>
        <main className="content">{children({active,setActive})}</main>
      </section>
    </div>
  );
}

function PageHeader({title,subtitle}) {
  return <div className="page-header"><div className="breadcrumb" aria-label="Breadcrumb"><span>University ERP</span><ChevronRight size={12}/><strong>{title}</strong></div><div><span className="eyebrow">UNIVERSITY MANAGEMENT</span><h1>{title}</h1><p>{subtitle}</p></div></div>;
}

function Table({columns,rows}) {
  if (!rows?.length) return <div className="empty">No records found.</div>;
  return <div className="table-wrap"><table><thead><tr>{columns.map(c=><th key={c.key}>{c.label}</th>)}</tr></thead>
    <tbody>{rows.map((row,i)=><tr key={i}>{columns.map(c=><td key={c.key}>{row[c.key] ?? '—'}</td>)}</tr>)}</tbody></table></div>;
}

function DistributionList({ rows }) {
  const max = Math.max(...rows.map((row) => row.value), 1);
  return <div className="distribution-list">{rows.map((row) => (
    <div className="distribution-row" key={row.label}>
      <div><span>{row.label}</span><strong>{row.value.toLocaleString()}</strong></div>
      <div className="distribution-track"><span style={{ width: `${Math.max((row.value / max) * 100, 4)}%` }}/></div>
    </div>
  ))}</div>;
}

function AdminDashboard() {
  const [stats,setStats]=useState(null); const [students,setStudents]=useState([]); const [loading,setLoading]=useState(true); const [error,setError]=useState('');
  useEffect(()=>{
    setLoading(true); setError('');
    Promise.all([api.get('/admin/dashboard'),api.get('/admin/students')])
      .then(([dashboard,studentRows])=>{setStats(dashboard.data);setStudents(studentRows.data);})
      .catch((e)=>setError(e.response?.data?.message||'Unable to load admin dashboard'))
      .finally(()=>setLoading(false));
  },[]);
  return <Shell role="Admin">{({active,setActive})=><>
    {active==='Overview' ? <>
      <PageHeader title="Institutional Overview" subtitle="Monitor academic operations, people, and finance across the university."/>
      {loading && <div className="dashboard-loading" aria-label="Loading dashboard"><span/><span/><span/><span/></div>}
      {error && <div className="alert" role="alert">{error}<button type="button" className="inline-button" onClick={() => window.location.reload()}>Retry</button></div>}
      {!loading && !error && stats && <>
        <section className="dashboard-kpi-group">
          <div className="kpi-group-head"><span>People</span><h2>University community</h2></div>
          <div className="dashboard-kpi-grid">
            {[['Students',stats.students,Users],['Teachers',stats.teachers,UserRound],['Departments',stats.departments,Landmark]].map(([label,value,Icon])=><article className="kpi-card" key={label}><div className="stat-icon"><Icon size={20}/></div><div><span>{label}</span><strong>{value?.toLocaleString() ?? '—'}</strong></div></article>)}
          </div>
        </section>
        <section className="dashboard-kpi-group">
          <div className="kpi-group-head"><span>Academics</span><h2>Academic structure</h2></div>
          <div className="dashboard-kpi-grid academic-kpis">
            {[['Programs',stats.programs,GraduationCap],['Courses',stats.courses,BookOpen],['Semesters',stats.semesters,CalendarDays],['Course offerings',stats.courseOfferings,CalendarCheck]].map(([label,value,Icon])=><article className="kpi-card" key={label}><div className="stat-icon tone-1"><Icon size={20}/></div><div><span>{label}</span><strong>{value?.toLocaleString() ?? '—'}</strong></div></article>)}
          </div>
        </section>
        <section className="dashboard-kpi-group">
          <div className="kpi-group-head"><span>Finance</span><h2>Invoice status</h2></div>
          <div className="dashboard-kpi-grid finance-kpis">
            <article className="kpi-card"><div className="stat-icon tone-2"><FileText size={20}/></div><div><span>Total invoices</span><strong>{stats.totalInvoiceAmount !== undefined ? `৳ ${Number(stats.totalInvoiceAmount).toLocaleString(undefined,{maximumFractionDigits:2})}` : '—'}</strong><small>{stats.totalInvoices?.toLocaleString() ?? 0} invoices</small></div></article>
            <article className="kpi-card"><div className="stat-icon tone-1"><WalletCards size={20}/></div><div><span>Amount paid</span><strong>{stats.totalPaid !== undefined ? `৳ ${Number(stats.totalPaid).toLocaleString(undefined,{maximumFractionDigits:2})}` : '—'}</strong></div></article>
            <article className="kpi-card"><div className="stat-icon tone-3"><WalletCards size={20}/></div><div><span>Outstanding balance</span><strong>{stats.outstandingPayments !== undefined ? `৳ ${Number(stats.outstandingPayments).toLocaleString(undefined,{maximumFractionDigits:2})}` : '—'}</strong></div></article>
          </div>
        </section>
        <section className="analytics-grid">
          <article className="panel analytics-panel"><div className="panel-head"><div><span>Distribution</span><h3>Students by department</h3></div></div>
            {stats.studentsByDepartment?.length ? <DistributionList rows={stats.studentsByDepartment}/> : <div className="empty">No department distribution is available.</div>}
          </article>
          <article className="panel analytics-panel"><div className="panel-head"><div><span>Distribution</span><h3>Courses by department</h3></div></div>
            {stats.coursesByDepartment?.length ? <DistributionList rows={stats.coursesByDepartment}/> : <div className="empty">No course distribution is available.</div>}
          </article>
          <article className="panel analytics-panel"><div className="panel-head"><div><span>Registration</span><h3>Registrations by semester</h3></div></div>
            {stats.registrationsBySemester?.length ? <DistributionList rows={stats.registrationsBySemester}/> : <div className="empty">No registration distribution is available.</div>}
          </article>
        </section>
      </>}
      <section className="quick-actions-panel">
        <div className="section-heading"><div><span>Administration</span><h2>Quick actions</h2></div></div>
        <div className="quick-actions">
          {[['Students','Add Student',Users],['Teachers','Add Teacher',UserRound],['Courses','Add Course',BookOpen],['Course Offerings','Create Course Offering',CalendarCheck],['Examinations','Create Examination',ClipboardCheck],['Marks Management','Manage Results',Award],['Finance','Create Invoice',WalletCards]].map(([label,title,Icon]) => (
            <button type="button" className="quick-action" key={label} onClick={() => setActive(label)}>
              <span className="quick-action-icon"><Icon size={18}/></span><span><strong>{title}</strong><small>Open module</small></span><ChevronRight size={16}/>
            </button>
          ))}
        </div>
      </section>
      <article className="panel directory-panel"><div className="panel-head"><div><span>Directory</span><h3>Current students</h3></div><span className="record-count">{students.length} records</span></div><Table columns={[{key:'student_id_no',label:'Student ID'},{key:'name',label:'Name'},{key:'department',label:'Department'},{key:'program',label:'Program'},{key:'status',label:'Status'}]} rows={students}/></article>
    </>:active==='Students'?<AdminStudentsPage/>:active==='Teachers'?<AdminTeachersPage/>:active==='Teacher Assignments'?<TeacherAssignmentPage/>:active==='Laboratory'?<LabEquipmentPage/>:active==='Course Offerings'?<CourseOfferingPage/>:active==='Account Settings'?<AccountSettings/>:active==='Academic Structure'?<AcademicStructureOverview/>:academicModuleByNav[active]?<AcademicStructurePage module={academicModuleByNav[active]}/>:academicOperationsByNav[active]?<AcademicOperationsPage key={academicOperationsByNav[active]} module={academicOperationsByNav[active]}/>:assessmentModuleByNav[active]?<AssessmentManagementPage key={assessmentModuleByNav[active]} module={assessmentModuleByNav[active]}/>:phase6ModuleByNav[active]?<Phase6ManagementPage key={phase6ModuleByNav[active]} module={phase6ModuleByNav[active]}/>:<AdminSection name={active}/>}
  </>}</Shell>
}

const adminEndpoint={
  Departments:'departments',Faculties:'faculties',Teachers:'teachers',Courses:'courses',Programs:'programs',Batches:'batches',Semesters:'semesters',Students:'students',
  'Schedules':'schedules','Attendance':'attendance','Finance':'invoices',
  Library:'library','Hostels':'hostels','Transport':'transport'
};
function AdminSection({name}) {
  const [rows,setRows]=useState([]); const [loading,setLoading]=useState(true); const [error,setError]=useState('');
  useEffect(()=>{setLoading(true);setError('');api.get(`/admin/${adminEndpoint[name]||name.toLowerCase()}`).then(r=>setRows(r.data)).catch((e)=>{setRows([]);setError(e.response?.data?.message||`Unable to load ${name.toLowerCase()}`);}).finally(()=>setLoading(false));},[name]);
  const keys=rows[0]?Object.keys(rows[0]).filter(k=>!k.toLowerCase().includes('_id')).slice(0,6):[];
  return <><PageHeader title={name} subtitle={`View and manage ${name.toLowerCase()} records.`}/>{loading?<div className="empty">Loading records…</div>:error?<div className="alert">{error}</div>:<article className="panel"><Table columns={keys.map(k=>({key:k,label:formatColumnLabel(k)}))} rows={rows}/></article>}</>;
}

function StudentDashboard() {
  const [profile,setProfile]=useState(null);const [courses,setCourses]=useState(null);const [finance,setFinance]=useState(null);const [loading,setLoading]=useState(true);const [error,setError]=useState('');
  useEffect(()=>{setLoading(true);setError('');Promise.all([api.get('/students/profile'),api.get('/students/courses'),api.get('/students/finance')]).then(([p,c,f])=>{setProfile(p.data);setCourses(c.data);setFinance(f.data);}).catch((e)=>setError(e.response?.data?.message||'Unable to load student dashboard')).finally(()=>setLoading(false));},[]);
  const outstanding = finance?.invoices
    ? finance.invoices.reduce((total, invoice) => total + Number(invoice.outstanding_balance ?? (Number(invoice.total_amount) - Number(invoice.paid_amount))), 0)
    : null;
  return <Shell role="Student">{({active})=>{
    if(active==='Overview') return <>
      <PageHeader title="Student Workspace" subtitle={`Welcome back, ${profile?.name||'Student'}`}/>
      {loading && <div className="dashboard-loading" aria-label="Loading student dashboard"><span/><span/><span/><span/></div>}
      {error && <div className="alert" role="alert">{error}</div>}
      <section className="student-overview-hero">
        <div className="student-identity">
          <div className="avatar large">{profile?.name?.split(' ').map(x=>x[0]).join('').slice(0,2)}</div>
          <div><span className="identity-label">{profile?.student_id_no || 'Student account'}</span><h2>{profile?.name || 'Student'}</h2><p>{profile?.department || 'Department'} · {profile?.program || 'Program'}</p></div>
        </div>
        <div className="identity-meta"><span>Batch</span><strong>{profile?.batch || '—'}</strong></div>
      </section>
      <section className="stat-grid enterprise-stat-grid">
        <div className="stat-card"><div className="stat-icon tone-0"><BookOpen size={20}/></div><div className="stat-copy"><span>Registered courses</span><strong>{courses === null ? '—' : courses.length}</strong></div></div>
        <div className="stat-card"><div className="stat-icon tone-1"><WalletCards size={20}/></div><div className="stat-copy"><span>Outstanding balance</span><strong>{outstanding === null ? '—' : `৳ ${outstanding.toLocaleString()}`}</strong></div></div>
        <div className="stat-card"><div className="stat-icon tone-2"><CalendarDays size={20}/></div><div className="stat-copy"><span>Batch</span><strong>{profile?.batch || '—'}</strong></div></div>
      </section>
      <article className="panel directory-panel"><div className="panel-head"><div><span>Academics</span><h3>Registered courses</h3></div><span className="record-count">{courses?.length || 0} records</span></div><Table columns={[{key:'code',label:'Code'},{key:'title',label:'Course'},{key:'credit',label:'Credit'},{key:'semester',label:'Semester'}]} rows={courses || []}/></article>
    </>;
    if(active==='Profile') return <StudentProfilePage/>;
    if(active==='Results') return <StudentResultsPage/>;
    if(active==='Course Offerings') return <StudentCourseRegistration mode="offerings"/>;
    if(active==='Course Registration') return <StudentCourseRegistration />;
    if(active==='Examination Schedule') return <ExaminationSchedule />;
    if(active==='Account Settings') return <AccountSettings />;
    if(active==='Laboratory') return <LabEquipmentInventory role="Student"/>;
    const serviceModule={Finance:'finance',Library:'library',Hostel:'hostel',Transport:'transport'}[active];
    if(serviceModule) return <StudentServicesPage key={serviceModule} module={serviceModule}/>;
    const endpoint={Profile:'profile',Courses:'courses',Schedule:'schedule',Attendance:'attendance',Finance:'finance',Library:'library',Hostel:'hostel',Transport:'transport'}[active];
    return endpoint?<StudentSection name={active} endpoint={endpoint}/>:<StudentSection name={active} endpoint="transcript"/>;
  }}</Shell>;
}

function StudentProfilePage() {
  const [profile,setProfile]=useState(null);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  async function loadProfile() {
    setLoading(true);
    setError('');
    try {
      const response=await api.get('/students/profile');
      if (!response.data || typeof response.data !== 'object' || Array.isArray(response.data)) {
        throw new Error('Student profile API returned an unexpected response.');
      }
      setProfile(response.data);
    } catch (requestError) {
      setProfile(null);
      setError(requestError.response?.data?.message||requestError.message||'Unable to load your profile.');
    } finally {
      setLoading(false);
    }
  }
  useEffect(()=>{loadProfile();},[]);
  return <>
    <PageHeader title="Student Profile" subtitle="Your personal, contact, and academic information."/>
    {loading&&<div className="empty" role="status">Loading your profile…</div>}
    {error&&<div className="alert" role="alert">{error}<button type="button" className="inline-button" onClick={loadProfile}>Retry</button></div>}
    {!loading&&!error&&profile&&<>
      <section className="student-overview-hero">
        <div className="student-identity">
          <div className="avatar large">{profile.name?.split(' ').map((part)=>part[0]).join('').slice(0,2)}</div>
          <div><span className="identity-label">{profile.student_id_no||'Student account'}</span><h2>{profile.name||'Student'}</h2><p>{profile.department||'Department'} · {profile.program||'Program'}</p></div>
        </div>
        <div className="identity-meta"><span>Account status</span><strong>{profile.status||'—'}</strong></div>
      </section>
      <div className="student-profile-grid">
        <article className="panel"><div className="panel-head"><div><span>Personal information</span><h3>Contact details</h3></div></div><dl className="profile-details">
          <div><dt>Email address</dt><dd>{profile.email||'—'}</dd></div>
          <div><dt>Phone</dt><dd>{profile.phone||'Not provided'}</dd></div>
          <div><dt>Admission date</dt><dd>{profile.admission_date||'—'}</dd></div>
        </dl></article>
        <article className="panel"><div className="panel-head"><div><span>Academic information</span><h3>Current program</h3></div></div><dl className="profile-details">
          <div><dt>Student ID</dt><dd>{profile.student_id_no||'—'}</dd></div>
          <div><dt>Department</dt><dd>{profile.department||'—'}</dd></div>
          <div><dt>Program</dt><dd>{profile.program||'—'}</dd></div>
          <div><dt>Batch</dt><dd>{profile.batch||'—'}</dd></div>
          <div><dt>Admission year</dt><dd>{profile.year||'—'}</dd></div>
          <div><dt>Program duration</dt><dd>{profile.duration_year ? `${profile.duration_year} years` : '—'}</dd></div>
        </dl></article>
      </div>
    </>}
  </>;
}

function StudentResultsPage() {
  const [data,setData]=useState(null);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');

  async function load() {
    setLoading(true);
    setError('');
    try {
      const response=await api.get('/students/results');
      if(!response.data || !Array.isArray(response.data.results) || !Array.isArray(response.data.grades) || !Array.isArray(response.data.transcripts)) {
        throw new Error('Student results API returned an unexpected response.');
      }
      setData(response.data);
    } catch(requestError) {
      setData(null);
      setError(requestError.response?.data?.message||requestError.message||'Unable to load your results.');
    } finally {setLoading(false);}
  }

  useEffect(()=>{load();},[]);
  const registeredCourses=data?.results
    ? new Map(data.results.map((row)=>[`${row.course_id}-${row.semester_id}`,row])).size
    : null;
  const recordedExams=data?.results?.filter((row)=>row.exam_type && row.obtained_marks!==null).length;
  const latestTranscript=data?.transcripts?.[0];
  const columns=[
    {key:'code',label:'Course'}, {key:'semester',label:'Semester'}, {key:'exam_type',label:'Exam'},
    {key:'total_marks',label:'Total marks'}, {key:'obtained_marks',label:'Obtained'},
    {key:'percentage',label:'Percentage'}, {key:'grade_letter',label:'Grade'}, {key:'grade_point',label:'Grade point'}
  ];
  return <section className="student-results-page">
    <header className="academic-page-header">
      <div><span className="eyebrow">MY ACADEMIC RECORD</span><h1>Results &amp; Transcript</h1><p>Registered-course marks, grades, GPA, and transcript records associated with your account.</p></div>
      <button type="button" className="secondary-btn" onClick={load} disabled={loading}><RefreshCw size={16}/> Retry / refresh</button>
    </header>
    {error&&<div className="alert" role="alert">{error}<button type="button" className="inline-button" onClick={load}>Retry</button></div>}
    {loading&&<div className="empty"><LoaderCircle className="spin" size={20}/> Loading your academic results…</div>}
    {!loading&&!error&&data&&<>
      <section className="stat-grid">
        <article className="stat-card"><div className="stat-icon"><BookOpen size={19}/></div><div><span>Registered courses</span><strong>{registeredCourses}</strong></div></article>
        <article className="stat-card"><div className="stat-icon"><ClipboardCheck size={19}/></div><div><span>Marks recorded</span><strong>{recordedExams}</strong></div></article>
        <article className="stat-card"><div className="stat-icon"><Award size={19}/></div><div><span>Latest semester GPA</span><strong>{latestTranscript?.gpa ?? '—'}</strong></div></article>
        <article className="stat-card"><div className="stat-icon"><FileText size={19}/></div><div><span>Latest CGPA</span><strong>{latestTranscript?.cgpa ?? '—'}</strong></div></article>
      </section>
      <article className="panel academic-list-panel">
        <div className="academic-list-toolbar"><div><h2>Exam-wise results</h2><p>Only your registered course records are shown.</p></div></div>
        {data.results.length===0
          ? <div className="empty">No course registrations or result records are available.</div>
          : <div className="table-wrap academic-table-wrap"><table className="academic-table phase5-table"><thead><tr>{columns.map((column)=><th key={column.key}>{column.label}</th>)}</tr></thead>
            <tbody>{data.results.map((row,index)=><tr key={`${row.course_id}-${row.semester_id}-${row.exam_type||'no-exam'}-${index}`}>
              <td>{row.code} · {row.title}</td><td>{row.semester}</td><td>{row.exam_type||'—'}</td>
              <td>{row.total_marks??'—'}</td><td>{row.obtained_marks??'—'}</td>
              <td>{row.percentage===null?'—':`${Number(row.percentage).toFixed(2)}%`}</td>
              <td>{row.grade_letter??'—'}</td><td>{row.grade_point??'—'}</td>
            </tr>)}</tbody></table></div>}
      </article>
      <div className="dashboard-grid">
        <article className="panel academic-list-panel">
          <div className="academic-list-toolbar"><div><h2>Course grade summary</h2><p>Grades are shown only for your registered courses.</p></div></div>
          {data.grades.length===0?<div className="empty">No complete grades are available yet.</div>:<div className="table-wrap"><Table columns={[
            {key:'code',label:'Course'}, {key:'title',label:'Title'}, {key:'semester',label:'Semester'},
            {key:'grade_letter',label:'Grade'}, {key:'grade_point',label:'Grade point'}
          ]} rows={data.grades}/></div>}
        </article>
        <article className="panel academic-list-panel">
          <div className="academic-list-toolbar"><div><h2>Transcripts</h2><p>GPA and CGPA reflect generated academic records.</p></div></div>
          {data.transcripts.length===0?<div className="empty">No transcript has been generated yet.</div>:<div className="table-wrap"><Table columns={[
            {key:'semester',label:'Semester'}, {key:'gpa',label:'GPA'}, {key:'cgpa',label:'CGPA'}, {key:'generated_at',label:'Generated'}
          ]} rows={data.transcripts}/></div>}
        </article>
      </div>
    </>}
  </section>;
}

function StudentSection({name,endpoint}) {
  const [data,setData]=useState(null); const [loading,setLoading]=useState(true); const [error,setError]=useState('');
  useEffect(()=>{setLoading(true);setError('');api.get(`/students/${endpoint}`).then(r=>setData(r.data)).catch((e)=>{setData(null);setError(e.response?.data?.message||`Unable to load ${name.toLowerCase()}`);}).finally(()=>setLoading(false));},[endpoint,name]);
  let rows=Array.isArray(data)?data:(data?.grades||data?.invoices||[]);
  if(endpoint==='finance') rows=data?.invoices||[];
  if(endpoint==='transcript') rows=data?.transcripts||[];
  const keys=rows[0]?Object.keys(rows[0]).slice(0,7):[];
  return <><PageHeader title={name} subtitle={`Your personal ${name.toLowerCase()} information.`}/>{loading?<div className="empty">Loading records…</div>:error?<div className="alert">{error}</div>:<article className="panel"><Table columns={keys.map(k=>({key:k,label:formatColumnLabel(k)}))} rows={rows}/></article>}</>;
}

function TeacherDashboard() {
  const [profile,setProfile]=useState(null); const [courses,setCourses]=useState([]); const [schedules,setSchedules]=useState([]); const [loading,setLoading]=useState(true); const [error,setError]=useState('');
  async function loadWorkspace() {
    setLoading(true);
    setError('');
    try {
      const [profileResponse,coursesResponse,schedulesResponse]=await Promise.all([
        api.get('/teachers/profile'),
        api.get('/teachers/department/courses'),
        api.get('/teachers/department/schedules')
      ]);
      setProfile(profileResponse.data);
      setCourses(coursesResponse.data);
      setSchedules(schedulesResponse.data);
    } catch (requestError) {
      setError(requestError.response?.data?.message||'Unable to load teacher workspace');
    } finally {
      setLoading(false);
    }
  }
  useEffect(()=>{loadWorkspace();},[]);
  return <Shell role="Teacher">{({active})=>{
    if(active==='Overview') return <>
      <PageHeader title="Teacher Workspace" subtitle={`Welcome back, ${profile?.name||'Teacher'}`}/>
      {loading && <div className="dashboard-loading" aria-label="Loading teacher dashboard"><span/><span/><span/><span/></div>}
      {error && <div className="alert" role="alert">{error}<button type="button" className="inline-button" onClick={loadWorkspace}>Retry</button></div>}
      <section className="student-overview-hero">
        <div className="student-identity"><div className="avatar large">{profile?.name?.split(' ').map(x=>x[0]).join('').slice(0,2)}</div><div><span className="identity-label">{profile?.designation || 'Faculty member'}</span><h2>{profile?.name || 'Teacher'}</h2><p>{profile?.department || 'Department'}</p></div></div>
        <div className="identity-meta"><span>Account status</span><strong>{profile?.status || '—'}</strong></div>
      </section>
      <section className="teacher-summary-grid">
        <article className="teacher-summary-card"><span>Department course directory</span><strong>{loading?'—':courses.length}</strong><small>Department-level information, not teaching assignments</small></article>
        <article className="teacher-summary-card"><span>Department schedule entries</span><strong>{loading?'—':schedules.length}</strong><small>General schedule information, not assigned workload</small></article>
      </section>
      <TeachingAssignmentNotice compact/>
      <article className="panel directory-panel"><div className="panel-head"><div><span>Department information</span><h3>Department course directory</h3></div><span className="record-count">{courses.length} records</span></div><Table columns={[{key:'code',label:'Course code'},{key:'title',label:'Course title'},{key:'credit',label:'Credits'},{key:'department',label:'Department'}]} rows={courses}/></article>
    </>;
    if(active==='Laboratory') return <LabEquipmentInventory role="Teacher"/>;
    if(active==='Account Settings') return <AccountSettings/>;
    if(active==='My Teaching') return <TeachingAssignmentNotice/>;
    if(active==='Attendance') return <TeacherAttendancePage/>;
    if(active==='Marks Entry') return <TeacherMarksEntryPage/>;
    if(active==='Profile') return <TeacherProfilePage/>;
    if(active==='Department Courses') return <TeacherDirectoryPage name={active} endpoint="department/courses"/>;
    if(active==='Department Schedule') return <TeacherDirectoryPage name={active} endpoint="department/schedules"/>;
    if(active==='Department Sections') return <TeacherDirectoryPage name={active} endpoint="sections"/>;
    return <TeacherDirectoryPage name={active} endpoint="department/courses"/>;
  }}</Shell>;
}

function TeachingAssignmentNotice({compact=false}) {
  const [rows,setRows]=useState([]);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  async function load() {
    setLoading(true); setError('');
    try {
      const response=await api.get('/teachers/sections');
      setRows(response.data);
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to load assigned sections.');
    } finally { setLoading(false); }
  }
  useEffect(()=>{load();},[]);
  return <article className={`teacher-assignment-notice ${compact?'compact':''}`} role="status">
    <div className="limitation-icon"><ShieldCheck size={22}/></div>
    <div><span>Assigned teaching sections</span><h2>{loading?'Loading assignments…':rows.length?`${rows.length} section(s) assigned`:'No assigned sections'}</h2>
      {error&&<p>{error}</p>}
      {!error&&!loading&&rows.length===0&&<p>No explicit Teacher–Section assignment is currently recorded.</p>}
      {!error&&!loading&&rows.length>0&&<div className="table-wrap"><table><thead><tr><th>Course</th><th>Semester</th><th>Capacity</th></tr></thead><tbody>{rows.map((row)=><tr key={`${row.course_id}-${row.semester_id}`}><td><strong>{row.code}</strong> · {row.title}</td><td>{row.semester}</td><td>{row.capacity}</td></tr>)}</tbody></table></div>}
    </div>
  </article>;
}

function TeacherProfilePage() {
  const [profile,setProfile]=useState(null);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  async function loadProfile() {
    setLoading(true);
    setError('');
    try {
      const response=await api.get('/teachers/profile');
      setProfile(response.data);
    } catch (requestError) {
      setError(requestError.response?.data?.message||'Unable to load teacher profile');
    } finally {
      setLoading(false);
    }
  }
  useEffect(()=>{loadProfile();},[]);
  return <>
    <PageHeader title="Teacher Profile" subtitle="Your account and department information."/>
    {loading&&<div className="empty">Loading profile…</div>}
    {error&&<div className="alert" role="alert">{error}<button type="button" className="inline-button" onClick={loadProfile}>Retry</button></div>}
    {!loading&&!error&&profile&&<>
      <section className="teacher-profile-hero">
        <div className="avatar large">{profile.name?.split(' ').map((part)=>part[0]).join('').slice(0,2)}</div>
        <div><span className="eyebrow">TEACHER ACCOUNT</span><h2>{profile.name}</h2><p>{profile.designation} · {profile.department}</p></div>
      </section>
      <div className="teacher-profile-grid">
        <article className="panel"><div className="panel-head"><div><span>Personal information</span><h3>Contact details</h3></div></div><dl className="teacher-profile-details">
          <div><dt>Email</dt><dd>{profile.email||'—'}</dd></div>
          <div><dt>Phone</dt><dd>{profile.phone||'Not provided'}</dd></div>
          <div><dt>Account status</dt><dd>{profile.status||'—'}</dd></div>
        </dl></article>
        <article className="panel"><div className="panel-head"><div><span>University information</span><h3>Department appointment</h3></div></div><dl className="teacher-profile-details">
          <div><dt>Department</dt><dd>{profile.department||'—'}</dd></div>
          <div><dt>Designation</dt><dd>{profile.designation||'—'}</dd></div>
          <div><dt>Joining date</dt><dd>{profile.joining_date||'—'}</dd></div>
        </dl></article>
      </div>
      <TeachingAssignmentNotice compact/>
    </>}
  </>;
}

function TeacherDirectoryPage({name,endpoint}) {
  const [rows,setRows]=useState([]);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  async function loadDirectory() {
    setLoading(true);
    setError('');
    try {
      const response=await api.get(`/teachers/${endpoint}`);
      if(!Array.isArray(response.data)) throw new Error('The directory response was not a list.');
      setRows(response.data);
    } catch (requestError) {
      setRows([]);
      setError(requestError.response?.data?.message||requestError.message||`Unable to load ${name.toLowerCase()}`);
    } finally {
      setLoading(false);
    }
  }
  useEffect(()=>{loadDirectory();},[endpoint,name]);
  const isSchedule=endpoint==='department/schedules';
  const isSections=endpoint==='sections';
  const columns=isSchedule
    ? [{key:'code',label:'Course code'},{key:'title',label:'Course title'},{key:'semester',label:'Semester'},{key:'start_time',label:'Start time'},{key:'end_time',label:'End time'},{key:'room_no',label:'Room'}]
    : isSections
      ? [{key:'code',label:'Course code'},{key:'title',label:'Course title'},{key:'semester',label:'Semester'},{key:'capacity',label:'Section capacity'}]
      : [{key:'code',label:'Course code'},{key:'title',label:'Course title'},{key:'credit',label:'Credits'},{key:'department',label:'Department'}];
  const subtitle=isSchedule
    ? 'General department class schedule directory. Entries are not assigned teaching responsibilities.'
    : isSections
      ? 'Department section directory for reference only; these sections are not assigned to you.'
      : 'Department course catalog for reference only; these courses are not assigned to you.';
  return <>
    <PageHeader title={isSchedule?'Department Class Schedule Directory':isSections?'Department Sections': 'Department Course Directory'} subtitle={subtitle}/>
    <article className="teacher-directory-note" role="note"><ShieldCheck size={18}/><span>Department-level information only — this directory does not indicate your teaching assignments.</span></article>
    {loading?<div className="empty">Loading department information…</div>
      :error?<div className="alert" role="alert">{error}<button type="button" className="inline-button" onClick={loadDirectory}>Retry</button></div>
        :<article className="panel directory-panel"><div className="panel-head"><div><span>Department directory</span><h3>{isSchedule?'Class schedule entries':isSections?'Section listings':'Course catalog'}</h3></div><span className="record-count">{rows.length} records</span></div><Table columns={columns} rows={rows}/></article>}
  </>;
}

function AccountSettings() {
  const [currentPassword,setCurrentPassword] = useState('');
  const [newPassword,setNewPassword] = useState('');
  const [confirmPassword,setConfirmPassword] = useState('');
  const [message,setMessage] = useState('');
  const [error,setError] = useState('');
  const [saving,setSaving] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setMessage('');
    setError('');
    if (newPassword.length < 8) {
      setError('New password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('New password and confirmation must match.');
      return;
    }
    setSaving(true);
    try {
      await api.put('/auth/change-password', { currentPassword, newPassword, confirmPassword });
      setMessage('Password changed successfully.');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to change password.');
    } finally {
      setSaving(false);
    }
  }

  return <section className="account-settings-page">
    <PageHeader title="Account Settings" subtitle="Manage your secure account credentials."/>
    <article className="panel account-settings-card">
      <div className="panel-head"><div><span>Security</span><h3>Change password</h3></div></div>
      <form className="account-form" onSubmit={submit}>
        <label>Current password<input type="password" value={currentPassword} onChange={(event)=>setCurrentPassword(event.target.value)} autoComplete="current-password" required/></label>
        <label>New password<input type="password" value={newPassword} onChange={(event)=>setNewPassword(event.target.value)} minLength={8} maxLength={72} autoComplete="new-password" required/></label>
        <label>Confirm new password<input type="password" value={confirmPassword} onChange={(event)=>setConfirmPassword(event.target.value)} minLength={8} maxLength={72} autoComplete="new-password" required/></label>
        {error && <div className="alert form-alert" role="alert">{error}</div>}
        {message && <div className="success-message" role="status">{message}</div>}
        <div className="dialog-actions"><button type="submit" className="primary-btn compact" disabled={saving}>{saving ? 'Updating…' : 'Change password'}</button></div>
      </form>
    </article>
  </section>;
}

function TeacherAssignmentPage() {
  const [options,setOptions]=useState({sections:[],teachers:[]});
  const [assignments,setAssignments]=useState([]);
  const [courseId,setCourseId]=useState('');
  const [semesterId,setSemesterId]=useState('');
  const [teacherId,setTeacherId]=useState('');
  const [loading,setLoading]=useState(true);
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState('');
  const [success,setSuccess]=useState('');

  async function load() {
    setLoading(true); setError('');
    try {
      const [optionResponse,assignmentResponse] = await Promise.all([
        api.get('/admin/section-assignment-options'),
        api.get('/admin/section-assignments')
      ]);
      setOptions(optionResponse.data);
      setAssignments(assignmentResponse.data);
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to load teacher assignments.');
    } finally { setLoading(false); }
  }

  useEffect(()=>{load();},[]);

  async function assign(event) {
    event.preventDefault();
    if (!courseId || !semesterId || !teacherId) return;
    setSaving(true); setError(''); setSuccess('');
    try {
      await api.post('/admin/section-assignments',{course_id:Number(courseId),semester_id:Number(semesterId),teacher_id:Number(teacherId)});
      setSuccess('Teacher assigned successfully.');
      setTeacherId('');
      await load();
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to assign teacher.');
    } finally { setSaving(false); }
  }

  async function reassign(assignment) {
    const selected=window.prompt('Enter the Teacher ID to reassign this section:',String(assignment.teacher_id));
    if (!selected) return;
    setSaving(true); setError(''); setSuccess('');
    try {
      await api.put(`/admin/section-assignments/${assignment.course_id}/${assignment.semester_id}`,{teacher_id:Number(selected)});
      setSuccess('Teacher reassigned successfully.');
      await load();
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to reassign teacher.');
    } finally { setSaving(false); }
  }

  async function remove(assignment) {
    if (!window.confirm(`Remove the Teacher from ${assignment.course_code} / ${assignment.semester_name}?`)) return;
    setSaving(true); setError(''); setSuccess('');
    try {
      await api.delete(`/admin/section-assignments/${assignment.course_id}/${assignment.semester_id}`);
      setSuccess('Teacher assignment removed.');
      await load();
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to remove assignment.');
    } finally { setSaving(false); }
  }

  const eligibleTeachers=options.teachers.filter((teacher)=>{
    const section=options.sections.find((item)=>String(item.course_id)==courseId && String(item.semester_id)==semesterId);
    return section ? Number(teacher.dept_id)==Number(section.course_dept_id) : true;
  });

  return <section>
    <PageHeader title="Teacher Assignments" subtitle="Assign one real Teacher to an existing Course+Semester section."/>
    {error&&<div className="alert" role="alert">{error}</div>}
    {success&&<div className="success-message" role="status">{success}</div>}
    <article className="panel course-offering-form-panel">
      <div className="panel-head"><div><span>Section assignment</span><h3>Create or replace assignment</h3></div></div>
      {loading?<div className="empty">Loading assignment options…</div>:<form className="course-offering-form" onSubmit={assign}>
        <label>Section<select value={courseId&&semesterId?`${courseId}:${semesterId}`:''} onChange={(event)=>{
          const [nextCourse,nextSemester]=(event.target.value||':').split(':');
          setCourseId(nextCourse||''); setSemesterId(nextSemester||''); setTeacherId('');
        }} required>
          <option value="">Select section</option>
          {options.sections.map((section)=><option key={`${section.course_id}-${section.semester_id}`} value={`${section.course_id}:${section.semester_id}`}>{section.course_code} · {section.course_title} · {section.semester_name}</option>)}
        </select></label>
        <label>Eligible Teacher<select value={teacherId} onChange={(event)=>setTeacherId(event.target.value)} disabled={!courseId||!semesterId} required>
          <option value="">Select same-department teacher</option>
          {eligibleTeachers.map((teacher)=><option key={teacher.teacher_id} value={teacher.teacher_id}>{teacher.name} · {teacher.department_name}</option>)}
        </select></label>
        <div className="dialog-actions"><button type="submit" className="primary-btn compact" disabled={saving||!courseId||!semesterId||!teacherId}>{saving?'Assigning…':'Assign Teacher'}</button></div>
      </form>}
    </article>
    <article className="panel directory-panel">
      <div className="panel-head"><div><span>Current assignments</span><h3>Course section assignments</h3></div><span className="record-count">{assignments.length} records</span></div>
      {loading?<div className="empty">Loading assignments…</div>:assignments.length===0?<div className="empty">No Teacher assignments have been created.</div>:
      <div className="table-wrap"><table><thead><tr><th>Course</th><th>Semester</th><th>Department</th><th>Teacher</th><th>Actions</th></tr></thead><tbody>
        {assignments.map((assignment)=><tr key={`${assignment.course_id}-${assignment.semester_id}`}>
          <td><strong>{assignment.course_code}</strong><br/><span>{assignment.course_title}</span></td>
          <td>{assignment.semester_name}</td><td>{assignment.department_name||'—'}</td>
          <td><strong>{assignment.teacher_name}</strong><br/><span>{assignment.teacher_email}</span></td>
          <td><button type="button" className="secondary-btn compact" disabled={saving} onClick={()=>reassign(assignment)}>Reassign</button>{' '}<button type="button" className="phase6-action danger" disabled={saving} onClick={()=>remove(assignment)}>Remove</button></td>
        </tr>)}
      </tbody></table></div>}
    </article>
  </section>;
}

function CourseOfferingPage() {
  const [programs,setPrograms] = useState([]);
  const [semesters,setSemesters] = useState([]);
  const [courses,setCourses] = useState([]);
  const [offerings,setOfferings] = useState([]);
  const [assignmentOptions,setAssignmentOptions] = useState({sections:[],teachers:[]});
  const [teacherId,setTeacherId] = useState('');
  const [programId,setProgramId] = useState('');
  const [semesterId,setSemesterId] = useState('');
  const [courseId,setCourseId] = useState('');
  const [capacity,setCapacity] = useState('40');
  const [loading,setLoading] = useState(true);
  const [saving,setSaving] = useState(false);
  const [error,setError] = useState('');
  const [success,setSuccess] = useState('');

  async function load() {
    setLoading(true);
    setError('');
    try {
      const [programRes,semesterRes,courseRes,offeringRes,assignmentRes] = await Promise.all([
        api.get('/admin/programs'),api.get('/admin/semesters'),api.get('/admin/courses'),api.get('/admin/offerings'),api.get('/admin/section-assignment-options')
      ]);
      setPrograms(programRes.data); setSemesters(semesterRes.data); setCourses(courseRes.data); setOfferings(offeringRes.data);
      setAssignmentOptions(assignmentRes.data);
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to load course offerings.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(()=>{load();},[]);

  const semestersForProgram = semesters.filter((semester)=>!programId || String(semester.program_id)===programId);
  const coursesForProgram = courses.filter((course)=>{
    if (!programId) return true;
    const program=programs.find((item)=>String(item.program_id)==programId);
    return !program || !course.department_name || !program.department_name || course.department_name===program.department_name;
  });
  const existingSection = assignmentOptions.sections.find((section)=>
    String(section.course_id)===courseId && String(section.semester_id)===semesterId
  );
  const eligibleTeachers = existingSection
    ? assignmentOptions.teachers.filter((teacher)=>Number(teacher.dept_id)==Number(existingSection.course_dept_id))
    : [];
  const selectedTeacher = eligibleTeachers.find((teacher)=>String(teacher.teacher_id)===teacherId);

  async function createOffering(event) {
    event.preventDefault();
    setSaving(true); setError(''); setSuccess('');
    try {
      await api.post('/admin/offerings',{program_id:Number(programId),semester_id:Number(semesterId),course_id:Number(courseId),capacity:Number(capacity),teacher_id:Number(teacherId)});
      setSuccess(`Course offering and Teacher assignment created${selectedTeacher ? ` for ${selectedTeacher.name}` : ''}.`);
      setCourseId('');
      await load();
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to create course offering.');
    } finally {
      setSaving(false);
    }
  }

  async function removeOffering(offering) {
    setSaving(true); setError(''); setSuccess('');
    try {
      await api.delete(`/admin/offerings/${offering.program_id}/${offering.course_id}/${offering.semester_id}`);
      setSuccess('Course offering removed.');
      await load();
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to remove course offering.');
    } finally {
      setSaving(false);
    }
  }

  return <section className="course-offerings-page">
    <PageHeader title="Course Offerings" subtitle="Create valid curriculum and section combinations for Student registration."/>
    {error && <div className="alert" role="alert">{error}</div>}
    {success && <div className="success-message" role="status">{success}</div>}
    <article className="panel course-offering-form-panel">
      <div className="panel-head"><div><span>Offering setup</span><h3>Create course offering</h3></div></div>
      <form className="course-offering-form" onSubmit={createOffering}>
        <label>Program<select value={programId} onChange={(event)=>{setProgramId(event.target.value);setSemesterId('');setCourseId('');}} required>
          <option value="">Select program</option>{programs.map((program)=><option key={program.program_id} value={program.program_id}>{program.name}</option>)}
        </select></label>
        <label>Semester<select value={semesterId} onChange={(event)=>{setSemesterId(event.target.value);setTeacherId('');}} disabled={!programId} required>
          <option value="">Select semester</option>{semestersForProgram.map((semester)=><option key={semester.semester_id} value={semester.semester_id}>{semester.name}</option>)}
        </select></label>
        <label>Course<select value={courseId} onChange={(event)=>{setCourseId(event.target.value);setTeacherId('');}} disabled={!programId} required>
          <option value="">Select course</option>{coursesForProgram.map((course)=><option key={course.course_id} value={course.course_id}>{course.code} · {course.title}</option>)}
        </select></label>
        <label>Existing Section<select value={existingSection?`${existingSection.course_id}:${existingSection.semester_id}`:''} disabled required>
          <option value="">No matching section</option>
          {existingSection&&<option value={`${existingSection.course_id}:${existingSection.semester_id}`}>{existingSection.course_code} · {existingSection.semester_name} · Capacity {existingSection.capacity}</option>}
        </select></label>
        <label>Assign Teacher<select value={teacherId} onChange={(event)=>setTeacherId(event.target.value)} disabled={!existingSection} required>
          <option value="">Select eligible Teacher</option>
          {eligibleTeachers.map((teacher)=><option key={teacher.teacher_id} value={teacher.teacher_id}>{teacher.name} · {teacher.designation} · {teacher.department_name}</option>)}
        </select></label>
        {courseId&&semesterId&&!existingSection&&<div className="alert">No existing Section found for this Course and Semester. Create it in Sections first.</div>}
        {existingSection&&eligibleTeachers.length===0&&<div className="alert">No active Teacher is available in this course's department.</div>}
        {selectedTeacher&&<div className="assignment-selection"><strong>{selectedTeacher.name}</strong><span>{selectedTeacher.department_name} · {selectedTeacher.designation}</span></div>}
        <label>Section capacity<input type="number" min="1" step="1" value={capacity} onChange={(event)=>setCapacity(event.target.value)} required/></label>
        <div className="dialog-actions"><button type="submit" className="primary-btn compact" disabled={saving || !programId || !semesterId || !courseId || !existingSection || !teacherId}><Plus size={16}/>{saving?'Creating…':'Create offering'}</button></div>
      </form>
    </article>
    <article className="panel directory-panel">
      <div className="panel-head"><div><span>Current offerings</span><h3>Program course sections</h3></div><span className="record-count">{offerings.length} records</span></div>
      {loading?<div className="empty"><LoaderCircle className="spin" size={20}/> Loading course offerings…</div>:offerings.length===0?<div className="empty">No course offerings found.</div>:
        <div className="table-wrap"><table><thead><tr><th>Program</th><th>Semester</th><th>Course</th><th>Title</th><th>Assigned Teacher</th><th>Capacity</th><th>Registered</th><th>Actions</th></tr></thead><tbody>{offerings.map((offering)=>
          <tr key={`${offering.program_id}-${offering.course_id}-${offering.semester_id}`}>
            <td>{offering.program_name}</td><td>{offering.semester_name}</td><td>{offering.course_code}</td><td><strong>{offering.course_title}</strong></td><td>{offering.teacher_name ? <><strong>{offering.teacher_name}</strong><br/><span>{offering.teacher_department_name||'Department unavailable'}</span></> : 'Not assigned'}</td><td>{offering.capacity ?? '—'}</td><td>{offering.registered_count ?? 0}</td>
            <td><button type="button" className="phase6-action danger" disabled={saving || Number(offering.registered_count)>0} title={Number(offering.registered_count)>0?'Offering has registered students':'Remove offering'} onClick={()=>removeOffering(offering)}>Remove</button></td>
          </tr>)}</tbody></table></div>}
    </article>
  </section>;
}

function StudentCourseRegistration({ mode = 'registration' }) {
  const [offerings,setOfferings] = useState([]);
  const [registrations,setRegistrations] = useState([]);
  const [loading,setLoading] = useState(true);
  const [saving,setSaving] = useState(false);
  const [error,setError] = useState('');
  const [success,setSuccess] = useState('');

  async function load() {
    setLoading(true); setError('');
    try {
      const [offerRes,regRes]=await Promise.all([api.get('/students/offerings'),api.get('/students/registrations')]);
      setOfferings(offerRes.data); setRegistrations(regRes.data);
    } catch(requestError) {
      setError(requestError.response?.data?.message || 'Unable to load course registration data.');
    } finally { setLoading(false); }
  }

  useEffect(()=>{load();},[]);

  async function register(offering) {
    setSaving(true); setError(''); setSuccess('');
    try {
      await api.post('/students/registrations',{course_id:offering.course_id,semester_id:offering.semester_id});
      setSuccess(`${offering.code} registered successfully.`);
      await load();
    } catch(requestError) {
      setError(requestError.response?.data?.message || 'Unable to register for this course.');
    } finally { setSaving(false); }
  }

  async function withdraw(registration) {
    setSaving(true); setError(''); setSuccess('');
    try {
      await api.delete(`/students/registrations/${registration.course_id}/${registration.semester_id}`);
      setSuccess(`${registration.code} registration withdrawn.`);
      await load();
    } catch(requestError) {
      setError(requestError.response?.data?.message || 'Unable to withdraw this registration.');
    } finally { setSaving(false); }
  }

  return (
    <section className="course-registration-page">
      <PageHeader
        title={mode==='offerings'?'Course Offerings':'Course Registration'}
        subtitle={mode==='offerings'?'Review courses offered in your program curriculum.':'Register only for courses offered in your program curriculum.'}
      />
      {error && <div className="alert" role="alert">{error}</div>}
      {success && <div className="success-message" role="status">{success}</div>}
      {loading ? (
        <div className="empty"><LoaderCircle className="spin" size={20}/> Loading offerings…</div>
      ) : (
        <>
          <article className="panel directory-panel">
            <div className="panel-head">
              <div><span>Available courses</span><h3>Course offerings</h3></div>
              <span className="record-count">{offerings.length} records</span>
            </div>
            {offerings.length === 0 ? (
              <div className="empty">No eligible course offerings are available.</div>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead><tr><th>Code</th><th>Course</th><th>Instructor</th><th>Semester</th><th>Seats</th><th>{mode==='offerings'?'Availability':'Action'}</th></tr></thead>
                  <tbody>
                    {offerings.map((offering) => (
                      <tr key={`${offering.course_id}-${offering.semester_id}`}>
                        <td>{offering.code}</td>
                        <td><strong>{offering.title}</strong></td>
                        <td>{offering.instructor_name||'Not assigned'}</td>
                        <td>{offering.semester}</td>
                        <td>{offering.available_seats} available</td>
                        {mode==='offerings' ? (
                          <td><span className={`status-pill ${Number(offering.available_seats)>0?'status-active':'status-inactive'}`}>{Number(offering.available_seats)>0?'Available':'Full'}</span></td>
                        ) : (
                          <td><button type="button" className="secondary-btn" disabled={saving||Number(offering.already_registered)||Number(offering.available_seats)<=0} onClick={() => register(offering)}>{Number(offering.already_registered)?'Registered':Number(offering.available_seats)<=0?'Section full':'Register'}</button></td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </article>
          {mode==='registration' && (
            <article className="panel directory-panel">
              <div className="panel-head">
                <div><span>My academics</span><h3>Current registrations</h3></div>
                <span className="record-count">{registrations.length} records</span>
              </div>
              {registrations.length === 0 ? (
                <div className="empty">No registered courses.</div>
              ) : (
                <div className="table-wrap">
                  <table>
                    <thead><tr><th>Code</th><th>Course</th><th>Instructor</th><th>Semester</th><th>Status</th><th>Action</th></tr></thead>
                    <tbody>
                      {registrations.map((registration) => (
                        <tr key={`${registration.course_id}-${registration.semester_id}`}>
                          <td>{registration.code}</td>
                          <td><strong>{registration.title}</strong></td>
                          <td>{registration.instructor_name||'Not assigned'}</td>
                          <td>{registration.semester}</td>
                          <td><span className="status-pill status-active">{registration.status}</span></td>
                          <td><button type="button" className="secondary-btn" disabled={saving} onClick={() => withdraw(registration)}>Withdraw</button></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </article>
          )}
        </>
      )}
    </section>
  );
}

function ExaminationSchedule() {
  const [rows,setRows]=useState([]); const [loading,setLoading]=useState(true); const [error,setError]=useState('');
  async function load(){setLoading(true);setError('');try{const response=await api.get('/students/exam-schedule');setRows(response.data);}catch(requestError){setError(requestError.response?.data?.message||'Unable to load exam schedule');}finally{setLoading(false)}}
  useEffect(()=>{load();},[]);
  return (
    <section>
      <PageHeader title="Examination Schedule" subtitle="Exams associated with your registered courses."/>
      {error && <div className="alert" role="alert">{error}<button type="button" className="inline-button" onClick={load}>Retry</button></div>}
      <article className="panel directory-panel">
        <div className="panel-head"><div><span>Academic schedule</span><h3>Upcoming exam records</h3></div><span className="record-count">{rows.length} records</span></div>
        {loading ? (
          <div className="empty">Loading examination schedule…</div>
        ) : rows.length === 0 ? (
          <div className="empty">No examination records are available for your registered courses.</div>
        ) : (
          <Table columns={[
            {key:'exam_date',label:'Date'},
            {key:'code',label:'Course'},
            {key:'title',label:'Title'},
            {key:'semester',label:'Semester'},
            {key:'exam_type',label:'Exam'},
            {key:'total_marks',label:'Total marks'}
          ]} rows={rows}/>
        )}
      </article>
    </section>
  );
}

export default function App() {
  return <AppErrorBoundary><BrowserRouter><Routes>
    <Route path="/login" element={<Login/>}/>
    <Route path="/admin/*" element={<Protected role="Admin"><AdminDashboard/></Protected>}/>
    <Route path="/student/*" element={<Protected role="Student"><StudentDashboard/></Protected>}/>
    <Route path="/teacher/*" element={<Protected role="Teacher"><TeacherDashboard/></Protected>}/>
    <Route path="*" element={<Navigate to="/login" replace/>}/>
  </Routes></BrowserRouter></AppErrorBoundary>;
}