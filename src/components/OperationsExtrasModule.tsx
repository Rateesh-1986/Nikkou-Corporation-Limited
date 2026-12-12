import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Download,
  FileText,
  Plus,
  Printer,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import {
  computeStationUtilization,
  formatInr,
  formatManpower,
} from '../lib/hrmsEngine.ts';
import type {
  ActionAlertItem,
  AuditLogEntry,
  ContractRecord,
  EmployeeRecord,
  ExitRevocation,
  ManpowerRequisition,
  NavModuleId,
  OrgConfig,
  StationMaster,
  UserProfile,
  UserRole,
  Vertical,
} from '../types/hrms.ts';
import { USER_ROLES, VERTICALS } from '../types/hrms.ts';

interface OperationsExtrasModuleProps {
  mode: 'action-centre' | 'reports' | 'ess' | 'admin';
  orgConfig: OrgConfig;
  employees: EmployeeRecord[];
  requisitions: ManpowerRequisition[];
  contracts: ContractRecord[];
  exits: ExitRevocation[];
  alerts: ActionAlertItem[];
  auditLogs: AuditLogEntry[];
  users: UserProfile[];
  currentUser: UserProfile;
  onNavigate: (module: NavModuleId) => void;
  onSaveOrgConfig: (config: OrgConfig, summary: string) => Promise<void>;
  onUpdateUserRole: (
    uid: string,
    updates: Pick<UserProfile, 'role' | 'assignedVerticals' | 'assignedStations' | 'status'>
  ) => Promise<void>;
}

export function OperationsExtrasModule({
  mode,
  orgConfig,
  employees,
  requisitions,
  contracts,
  exits,
  alerts,
  auditLogs,
  users,
  currentUser,
  onNavigate,
  onSaveOrgConfig,
  onUpdateUserRole,
}: OperationsExtrasModuleProps) {
  const [adminTab, setAdminTab] = useState<'stations' | 'matrix' | 'catalog' | 'users' | 'audit'>(
    'stations'
  );
  const [newStationCode, setNewStationCode] = useState('');
  const [newStationName, setNewStationName] = useState('');
  const [newStationVertical, setNewStationVertical] = useState<Vertical>('EDSP');
  const [newStationMp, setNewStationMp] = useState(10);
  const [newStationCtc, setNewStationCtc] = useState(250000);
  const [savingAdmin, setSavingAdmin] = useState(false);

  // ESS State
  const [leaveType, setLeaveType] = useState('Casual Leave');
  const [leaveFrom, setLeaveFrom] = useState(() => new Date().toISOString().slice(0, 10));
  const [leaveTo, setLeaveTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [leaveSubmitted, setLeaveSubmitted] = useState(false);

  const reportRows = useMemo(() => {
    return orgConfig.stations.map((st) => {
      const u = computeStationUtilization(st, employees, requisitions);
      const revCount = exits.filter(
        (ex) => ex.stationCode === st.code && ex.type === 'Non-Joining Revocation'
      ).length;
      const exitCount = exits.filter(
        (ex) => ex.stationCode === st.code && ex.type !== 'Non-Joining Revocation'
      ).length;
      const expContracts = contracts.filter((c) => c.stationCode === st.code).length;
      return {
        stationCode: st.code,
        stationName: st.name,
        vertical: st.vertical,
        approvedMp: st.approvedManpower,
        actualMp: u.existingManpower,
        proposedMp: u.proposedManpower,
        availableMp: u.availableManpower,
        approvedCtc: st.approvedMonthlyCtc,
        committedCtc: u.totalCommittedCtc,
        ctcVariance: st.approvedMonthlyCtc - u.totalCommittedCtc,
        expContracts,
        revCount,
        exitCount,
      };
    });
  }, [orgConfig.stations, employees, requisitions, exits, contracts]);

  const handleExportCsv = () => {
    const headers = [
      'Station Code',
      'Station Name',
      'Vertical',
      'Approved MP',
      'Actual MP',
      'Proposed MP',
      'Available MP',
      'Approved Monthly CTC',
      'Committed CTC',
      'CTC Variance',
      'Contracts',
      'Revocations',
      'Exits',
    ];
    const lines = [
      headers.join(','),
      ...reportRows.map((r) =>
        [
          r.stationCode,
          `"${r.stationName}"`,
          r.vertical,
          r.approvedMp,
          r.actualMp,
          r.proposedMp,
          r.availableMp,
          r.approvedCtc,
          r.committedCtc,
          r.ctcVariance,
          r.expContracts,
          r.revCount,
          r.exitCount,
        ].join(',')
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nikkou-hrms-mis-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleAddStation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newStationCode.trim() || !newStationName.trim()) return;
    setSavingAdmin(true);
    try {
      const station: StationMaster = {
        code: newStationCode.trim().toUpperCase(),
        name: newStationName.trim(),
        vertical: newStationVertical,
        region: 'Pan-India',
        managerName: 'Assigned Station Manager',
        opsManagerName: 'Assigned Operations Manager',
        regionalManagerName: 'Assigned Regional Manager',
        approvedManpower: Number(newStationMp),
        approvedMonthlyCtc: Number(newStationCtc),
        budgetVersion: 'FY26-Q3-v1',
        effectiveDate: new Date().toISOString().slice(0, 10),
      };
      await onSaveOrgConfig(
        {
          ...orgConfig,
          stations: [...orgConfig.stations, station],
        },
        `Added station ${station.code} (${station.vertical}) with MP ${station.approvedManpower}`
      );
      setNewStationCode('');
      setNewStationName('');
    } finally {
      setSavingAdmin(false);
    }
  };

  if (mode === 'action-centre') {
    return (
      <div className="space-y-6">
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex items-center justify-between">
          <div>
            <h1 className="font-display text-lg font-semibold text-slate-900">
              HR Action Centre &amp; Automated TAT Escalations
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              Nothing leaves the queue until the responsible owner completes the action
            </p>
          </div>
          <span className="font-mono text-xs font-semibold text-slate-900">
            Open Actions: {alerts.length}
          </span>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {alerts.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">
              No overdue approvals, letter TAT warnings, or contract LWD escalations.
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 font-semibold">
                  <th className="py-3 px-4">Severity</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4">Task &amp; Reference</th>
                  <th className="py-3 px-4">Station · Vertical</th>
                  <th className="py-3 px-4">Owner</th>
                  <th className="py-3 px-4">Ageing / SLA</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {alerts.map((al) => (
                  <tr key={al.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4">
                      <span
                        className={`inline-flex items-center gap-1 font-medium ${
                          al.severity === 'Critical'
                            ? 'text-red-700'
                            : al.severity === 'Warning'
                            ? 'text-amber-700'
                            : 'text-blue-700'
                        }`}
                      >
                        {al.severity === 'Critical' ? (
                          <ShieldAlert className="w-3.5 h-3.5" />
                        ) : (
                          <AlertTriangle className="w-3.5 h-3.5" />
                        )}
                        {al.severity}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-medium text-slate-800">{al.category}</td>
                    <td className="py-3 px-4">
                      <p className="font-medium text-slate-900">{al.title}</p>
                      <p className="font-mono text-[11px] text-slate-500">{al.entityId}</p>
                    </td>
                    <td className="py-3 px-4 text-slate-700">
                      {al.stationCode} · {al.vertical}
                    </td>
                    <td className="py-3 px-4 text-slate-700">{al.ownerRole}</td>
                    <td className="py-3 px-4 font-mono text-slate-800">{al.ageingLabel}</td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => onNavigate(al.targetModule)}
                        className="text-blue-700 font-medium hover:underline cursor-pointer"
                      >
                        Resolve
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    );
  }

  if (mode === 'reports') {
    return (
      <div className="space-y-6">
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-lg font-semibold text-slate-900">
              Monthly MIS &amp; Station-Wise Variance Reports
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              Real-time vertical and station manpower, CTC, replacement overlap, contract expiry, and exit MIS
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV / Excel
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Print PDF MIS
            </button>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 font-semibold">
                  <th className="py-3 px-4">Station</th>
                  <th className="py-3 px-4">Vertical</th>
                  <th className="py-3 px-4 text-right">Approved MP</th>
                  <th className="py-3 px-4 text-right">Actual + Prop MP</th>
                  <th className="py-3 px-4 text-right">Avail MP</th>
                  <th className="py-3 px-4 text-right">Approved CTC</th>
                  <th className="py-3 px-4 text-right">Committed CTC</th>
                  <th className="py-3 px-4 text-right">CTC Variance</th>
                  <th className="py-3 px-4 text-right">Contracts / Exits</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {reportRows.map((r) => (
                  <tr key={r.stationCode} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4">
                      <p className="font-mono font-medium text-slate-900">{r.stationCode}</p>
                      <p className="text-[11px] text-slate-500">{r.stationName}</p>
                    </td>
                    <td className="py-2.5 px-4 text-slate-700">{r.vertical}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                      {formatManpower(r.approvedMp)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                      {formatManpower(r.actualMp)} + {formatManpower(r.proposedMp)}
                    </td>
                    <td
                      className={`py-2.5 px-4 text-right font-mono font-semibold tabular-nums ${
                        r.availableMp < 0 ? 'text-red-700' : 'text-green-700'
                      }`}
                    >
                      {formatManpower(r.availableMp)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                      {formatInr(r.approvedCtc)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                      {formatInr(r.committedCtc)}
                    </td>
                    <td
                      className={`py-2.5 px-4 text-right font-mono font-semibold tabular-nums ${
                        r.ctcVariance < 0 ? 'text-red-700' : 'text-green-700'
                      }`}
                    >
                      {formatInr(r.ctcVariance)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                      {r.expContracts} / {r.exitCount + r.revCount}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  if (mode === 'ess') {
    const myEmp =
      employees.find((e) => e.email.toLowerCase() === currentUser.email.toLowerCase()) ||
      employees[0] ||
      null;

    return (
      <div className="space-y-6">
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex items-center justify-between">
          <div>
            <h1 className="font-display text-lg font-semibold text-slate-900">
              Employee Self-Service Portal
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              Personal profile, leave requests, policy repository, and GreytHR payroll sync status
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center gap-3">
              <img
                src="/src/assets/images/avatar_corporate_lead_1797077496922.jpg"
                alt={myEmp?.fullName || currentUser.displayName}
                referrerPolicy="no-referrer"
                className="w-12 h-12 rounded-full object-cover border border-slate-200"
              />
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900">
                  {myEmp?.fullName || currentUser.displayName}
                </h2>
                <p className="text-xs text-slate-500 font-mono">
                  {myEmp ? `${myEmp.employeeId} · ${myEmp.stationCode}` : currentUser.email}
                </p>
              </div>
            </div>

            {myEmp && (
              <div className="pt-3 border-t border-slate-100 grid grid-cols-2 gap-3 text-xs">
                <div>
                  <p className="text-slate-500">Designation</p>
                  <p className="font-medium text-slate-900 mt-0.5">{myEmp.designation}</p>
                </div>
                <div>
                  <p className="text-slate-500">Vertical</p>
                  <p className="font-medium text-slate-900 mt-0.5">{myEmp.vertical}</p>
                </div>
                <div>
                  <p className="text-slate-500">Monthly CTC</p>
                  <p className="font-mono font-medium text-slate-900 mt-0.5">
                    {formatInr(myEmp.monthlyCtc)}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">GreytHR Payroll Sync</p>
                  <p className="font-medium text-green-700 mt-0.5">{myEmp.greytHrSyncStatus}</p>
                </div>
              </div>
            )}
          </div>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center gap-2">
              <Calendar className="w-4 h-4 text-blue-700" />
              <h2 className="text-sm font-semibold text-slate-900">
                Leave &amp; Attendance Regularization Request
              </h2>
            </div>

            {leaveSubmitted ? (
              <div className="p-4 rounded-lg border border-green-200 bg-green-50 text-xs text-green-800 space-y-2">
                <p className="font-semibold">
                  Leave request submitted to Station Manager &amp; GreytHR Queue.
                </p>
                <p>
                  {leaveType}: {leaveFrom} to {leaveTo}
                </p>
                <button
                  type="button"
                  onClick={() => setLeaveSubmitted(false)}
                  className="text-blue-700 font-medium hover:underline cursor-pointer"
                >
                  Submit Another Request
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div>
                  <label className="block text-slate-600 mb-1">Request Type</label>
                  <select
                    value={leaveType}
                    onChange={(e) => setLeaveType(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Casual Leave">Casual Leave</option>
                    <option value="Sick Leave">Sick Leave</option>
                    <option value="Attendance Regularization">Attendance Regularization</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">From Date</label>
                  <input
                    type="date"
                    value={leaveFrom}
                    onChange={(e) => setLeaveFrom(e.target.value)}
                    className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">To Date</label>
                  <input
                    type="date"
                    value={leaveTo}
                    onChange={(e) => setLeaveTo(e.target.value)}
                    className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="sm:col-span-3 flex justify-end pt-2">
                  <button
                    type="button"
                    onClick={() => setLeaveSubmitted(true)}
                    className="px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer"
                  >
                    Submit Leave Request
                  </button>
                </div>
              </div>
            )}

            <div className="pt-4 border-t border-slate-200 space-y-2">
              <p className="text-xs font-semibold text-slate-900">
                Signed Induction &amp; Policy Repository
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                {(orgConfig.tatConfig.letterTemplates || []).map((tpl) => (
                  <div
                    key={tpl.id}
                    className="p-2.5 border border-slate-200 rounded-lg flex items-center justify-between"
                  >
                    <span className="flex items-center gap-2 text-slate-800">
                      <FileText className="w-3.5 h-3.5 text-slate-400" />
                      {tpl.name}
                    </span>
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="text-blue-700 hover:underline cursor-pointer"
                    >
                      View
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // mode === 'admin'
  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-lg font-semibold text-slate-900">
            Administration, Master Data &amp; Audit Trail
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Self-service configuration of stations, approval matrix, salary/holiday catalogs, user RBAC, and immutable audit history
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {[
            { id: 'stations' as const, label: 'Stations & Verticals' },
            { id: 'matrix' as const, label: 'Approval Matrix' },
            { id: 'catalog' as const, label: 'Salaries, Holidays & Templates' },
            { id: 'users' as const, label: 'User Roles' },
            { id: 'audit' as const, label: 'Audit Trail' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setAdminTab(t.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                adminTab === t.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {adminTab === 'stations' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleAddStation}
            className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-4 self-start"
          >
            <h2 className="text-sm font-semibold text-slate-900">Add New Station Master</h2>
            <div>
              <label className="block text-xs text-slate-600 mb-1">Station Code</label>
              <input
                type="text"
                value={newStationCode}
                onChange={(e) => setNewStationCode(e.target.value)}
                placeholder="AHM-DSP-03"
                className="w-full px-3 py-2 text-xs font-mono uppercase border border-slate-300 rounded-lg"
                required
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">Station Name</label>
              <input
                type="text"
                value={newStationName}
                onChange={(e) => setNewStationName(e.target.value)}
                placeholder="Sanand DSP Hub"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                required
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">Business Vertical</label>
              <select
                value={newStationVertical}
                onChange={(e) => setNewStationVertical(e.target.value as Vertical)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                {VERTICALS.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-600 mb-1">Approved MP</label>
                <input
                  type="number"
                  value={newStationMp}
                  onChange={(e) => setNewStationMp(Number(e.target.value))}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">Approved CTC</label>
                <input
                  type="number"
                  value={newStationCtc}
                  onChange={(e) => setNewStationCtc(Number(e.target.value))}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={savingAdmin}
              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Station to Master
            </button>
          </form>

          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 font-semibold">
                  <th className="py-2.5 px-4">Code</th>
                  <th className="py-2.5 px-4">Station Name</th>
                  <th className="py-2.5 px-4">Vertical</th>
                  <th className="py-2.5 px-4 text-right">Approved MP</th>
                  <th className="py-2.5 px-4 text-right">Approved CTC</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {orgConfig.stations.map((s) => (
                  <tr key={s.code}>
                    <td className="py-2.5 px-4 font-mono font-semibold text-slate-900">{s.code}</td>
                    <td className="py-2.5 px-4 text-slate-700">{s.name}</td>
                    <td className="py-2.5 px-4 text-slate-700">{s.vertical}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">{s.approvedManpower}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                      {formatInr(s.approvedMonthlyCtc)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {adminTab === 'matrix' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">
              Configurable Approval Matrix &amp; TAT Rules
            </h2>
            <span className="font-mono text-xs text-slate-600">
              Approval TAT: {orgConfig.tatConfig.approvalTatHours}h · HR Letter SLA:{' '}
              {orgConfig.tatConfig.hrLetterTatWorkingDays} working days
            </span>
          </div>
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 font-semibold">
                <th className="py-2.5 px-4">Rule ID</th>
                <th className="py-2.5 px-4">Vertical / Cat</th>
                <th className="py-2.5 px-4 text-right">CTC Threshold</th>
                <th className="py-2.5 px-4">L1</th>
                <th className="py-2.5 px-4">L2</th>
                <th className="py-2.5 px-4">L3 Exception</th>
                <th className="py-2.5 px-4">Final HR</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {orgConfig.approvalMatrix.map((m) => (
                <tr key={m.id}>
                  <td className="py-2.5 px-4 font-mono font-medium text-blue-700">{m.id}</td>
                  <td className="py-2.5 px-4">
                    {m.vertical} · {m.category}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                    {formatInr(m.ctcThreshold)}
                  </td>
                  <td className="py-2.5 px-4 text-slate-700">{m.l1Designation}</td>
                  <td className="py-2.5 px-4 text-slate-700">
                    {m.requiresL2 ? m.l2Designation : 'Skipped unless >= CTC threshold'}
                  </td>
                  <td className="py-2.5 px-4 text-slate-700">{m.l3ExceptionDesignation}</td>
                  <td className="py-2.5 px-4 text-slate-700">{m.finalHrDesignation}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {adminTab === 'catalog' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900">
              Salary Structures &amp; CTC Components
            </h2>
            <div className="divide-y divide-slate-100 text-xs">
              {(orgConfig.tatConfig.salaryStructures || []).map((sal) => (
                <div key={sal.id} className="py-2.5 flex items-center justify-between">
                  <div>
                    <p className="font-medium text-slate-900">{sal.name}</p>
                    <p className="text-slate-500 font-mono">
                      Basic {sal.basicPct}% · HRA {sal.hraPct}% · Special {sal.specialAllowancePct}% · PF {sal.employerPfPct}%
                    </p>
                  </div>
                  <span className="font-mono text-blue-700">{sal.category}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900">Holiday Calendar (2026)</h2>
            <div className="divide-y divide-slate-100 text-xs">
              {(orgConfig.tatConfig.holidays || []).map((h) => (
                <div key={h.date} className="py-2.5 flex items-center justify-between">
                  <span className="font-medium text-slate-900">{h.name}</span>
                  <span className="font-mono text-slate-600">
                    {h.date} · {h.region}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {adminTab === 'users' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 font-semibold">
                <th className="py-3 px-4">User</th>
                <th className="py-3 px-4">Email</th>
                <th className="py-3 px-4">Assigned Role</th>
                <th className="py-3 px-4">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((u) => (
                <tr key={u.uid}>
                  <td className="py-3 px-4 font-medium text-slate-900">{u.displayName}</td>
                  <td className="py-3 px-4 font-mono text-slate-600">{u.email}</td>
                  <td className="py-3 px-4">
                    <select
                      value={u.role}
                      onChange={(e) =>
                        onUpdateUserRole(u.uid, {
                          role: e.target.value as UserRole,
                          assignedVerticals: u.assignedVerticals,
                          assignedStations: u.assignedStations,
                          status: u.status,
                        })
                      }
                      className="px-2.5 py-1 border border-slate-300 rounded-lg bg-white text-xs"
                    >
                      {USER_ROLES.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="py-3 px-4 text-green-700 font-medium">{u.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {adminTab === 'audit' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-blue-700" />
            <h2 className="text-sm font-semibold text-slate-900">
              Immutable Compliance &amp; Workflow Audit Trail
            </h2>
          </div>
          <div className="divide-y divide-slate-100 text-xs">
            {auditLogs.length === 0 ? (
              <div className="p-8 text-center text-slate-500">
                Audit entries appear automatically as requisitions, approvals, PII views, and master updates occur.
              </div>
            ) : (
              auditLogs.map((log, i) => (
                <div key={log.id || i} className="px-5 py-3 flex items-start justify-between gap-4">
                  <div>
                    <p className="font-medium text-slate-900">{log.summary}</p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      {log.entityType} ({log.entityId}) · Actor: {log.actorName} ({log.actorRole})
                    </p>
                  </div>
                  <span className="font-mono text-[11px] text-slate-600 shrink-0">{log.action}</span>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
