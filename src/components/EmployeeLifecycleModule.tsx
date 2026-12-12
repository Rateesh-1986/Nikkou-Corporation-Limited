import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  RefreshCw,
  ShieldCheck,
  UserMinus,
} from 'lucide-react';
import {
  formatInr,
  formatManpower,
  getContractAlertBucket,
  getDaysUntil,
} from '../lib/hrmsEngine.ts';
import type {
  ContractRecord,
  EmployeeRecord,
  ExitRevocation,
  OrgConfig,
  UserProfile,
} from '../types/hrms.ts';

interface EmployeeLifecycleModuleProps {
  mode: 'employees' | 'contracts' | 'exits';
  orgConfig: OrgConfig;
  employees: EmployeeRecord[];
  contracts: ContractRecord[];
  exits: ExitRevocation[];
  currentUser: UserProfile;
  onUpdateEmployee: (
    employeeId: string,
    updates: Partial<EmployeeRecord>,
    auditSummary: string
  ) => Promise<void>;
  onUpdateContract: (
    contractCode: string,
    updates: Partial<ContractRecord>,
    auditSummary: string
  ) => Promise<void>;
  onCreateExit: (
    exitDoc: Omit<ExitRevocation, 'createdAt' | 'updatedAt'>
  ) => Promise<void>;
  onUpdateExit: (
    exitDoc: ExitRevocation,
    updates: Partial<ExitRevocation>,
    auditSummary: string
  ) => Promise<void>;
  onAuditPiiView: (employeeId: string) => Promise<void>;
}

export function EmployeeLifecycleModule({
  mode,
  orgConfig,
  employees,
  contracts,
  exits,
  currentUser,
  onUpdateEmployee,
  onUpdateContract,
  onCreateExit,
  onUpdateExit,
  onAuditPiiView,
}: EmployeeLifecycleModuleProps) {
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [selectedEmp, setSelectedEmp] = useState<EmployeeRecord | null>(null);
  const [transferStation, setTransferStation] = useState('');
  const [revisedCtc, setRevisedCtc] = useState<number>(0);

  const [extendingContract, setExtendingContract] = useState<ContractRecord | null>(null);
  const [newLwd, setNewLwd] = useState('');
  const [extCtc, setExtCtc] = useState<number>(0);
  const [extRemarks, setExtRemarks] = useState('');

  const [showNewExit, setShowNewExit] = useState(false);
  const [exitEmpId, setExitEmpId] = useState('');
  const [exitType, setExitType] = useState<'Resignation' | 'Termination' | 'Contract Expiry'>(
    'Resignation'
  );
  const [exitLwd, setExitLwd] = useState(() => new Date().toISOString().slice(0, 10));
  const [exitReason, setExitReason] = useState('');

  const [busy, setBusy] = useState(false);

  const canRevealPii = ['Management', 'HR Head', 'HR Manager', 'Finance', 'System Admin'].includes(
    currentUser.role
  );

  const toggleReveal = async (empId: string) => {
    if (!canRevealPii) return;
    const next = !revealedIds[empId];
    setRevealedIds((prev) => ({ ...prev, [empId]: next }));
    if (next) {
      await onAuditPiiView(empId);
    }
  };

  const handleLifecycleUpdate = async (emp: EmployeeRecord, action: 'confirm' | 'transfer' | 'ctc') => {
    setBusy(true);
    try {
      if (action === 'confirm') {
        await onUpdateEmployee(
          emp.employeeId,
          { probationStatus: 'Confirmed' },
          `Confirmed probation for ${emp.employeeId} (${emp.fullName})`
        );
      } else if (action === 'transfer' && transferStation) {
        const st = orgConfig.stations.find((s) => s.code === transferStation);
        if (st) {
          await onUpdateEmployee(
            emp.employeeId,
            { stationCode: st.code, vertical: st.vertical },
            `Transferred ${emp.employeeId} from ${emp.stationCode} to ${st.code}`
          );
        }
      } else if (action === 'ctc' && revisedCtc > 0) {
        await onUpdateEmployee(
          emp.employeeId,
          { monthlyCtc: Number(revisedCtc) },
          `Revised monthly CTC for ${emp.employeeId}: ${formatInr(emp.monthlyCtc)} → ${formatInr(revisedCtc)}`
        );
      }
      setSelectedEmp(null);
    } finally {
      setBusy(false);
    }
  };

  const handleGreytHrSync = async (emp: EmployeeRecord) => {
    setBusy(true);
    try {
      const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
      await onUpdateEmployee(
        emp.employeeId,
        { greytHrSyncStatus: 'Synced', greytHrLastSyncedAt: stamp },
        `Reconciled & synced ${emp.employeeId} with GreytHR`
      );
    } finally {
      setBusy(false);
    }
  };

  const handleExtendContract = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!extendingContract || !newLwd) return;
    setBusy(true);
    try {
      const nextHistory = [
        ...extendingContract.extensionHistory,
        {
          version: extendingContract.extensionHistory.length + 1,
          previousLwd: extendingContract.lwdDate,
          newLwd,
          revisedCtc: Number(extCtc) || extendingContract.monthlyCtc,
          approvedBy: currentUser.displayName,
          approvedAt: new Date().toISOString().slice(0, 10),
          remarks: extRemarks.trim() || 'Approved contract extension',
        },
      ];
      await onUpdateContract(
        extendingContract.contractCode,
        {
          lwdDate: newLwd,
          monthlyCtc: Number(extCtc) || extendingContract.monthlyCtc,
          renewalStatus: 'Renewed',
          extensionHistory: nextHistory,
        },
        `Extended contract ${extendingContract.contractCode} (${extendingContract.employeeId}) LWD to ${newLwd}`
      );
      setExtendingContract(null);
    } finally {
      setBusy(false);
    }
  };

  const handleCreateExitSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const emp = employees.find((item) => item.employeeId === exitEmpId);
    if (!emp || !exitReason.trim()) return;
    setBusy(true);
    try {
      const exitCode = `EXIT-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 899)}`;
      await onCreateExit({
        exitCode,
        companyCode: 'NIKKOU',
        type: exitType,
        employeeId: emp.employeeId,
        requestId: emp.requestId,
        personName: emp.fullName,
        vertical: emp.vertical,
        stationCode: emp.stationCode,
        lastWorkingDate: exitLwd,
        reason: exitReason.trim().slice(0, 300),
        clearanceStatus: 'Initiated',
        clearanceChecklist: {
          itAssets: false,
          stationHandover: false,
          financeRecovery: false,
          hrSignoff: false,
        },
        budgetReleased: false,
        createdByUid: currentUser.uid,
      });
      setShowNewExit(false);
      setExitReason('');
    } finally {
      setBusy(false);
    }
  };

  const contractBuckets = useMemo(() => {
    return {
      urgent: contracts.filter((c) => ['Overdue', '3-day', '7-day'].includes(getContractAlertBucket(c.lwdDate))).length,
      days15: contracts.filter((c) => getContractAlertBucket(c.lwdDate) === '15-day').length,
      days30: contracts.filter((c) => getContractAlertBucket(c.lwdDate) === '30-day').length,
    };
  }, [contracts]);

  if (mode === 'employees') {
    return (
      <div className="space-y-6">
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-lg font-semibold text-slate-900">
              Central Employee Master &amp; GreytHR Reconciliation
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              Unified NK (On-roll), MG, and CT (Contract) records with PII masking, lifecycle changes, and GreytHR sync status
            </p>
          </div>
          <div className="text-xs text-slate-600 font-mono">
            Total Records: {employees.length} · Sync Exceptions:{' '}
            <span className="text-red-700 font-semibold">
              {employees.filter((e) => e.greytHrSyncStatus === 'Sync Exception').length}
            </span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 font-semibold">
                  <th className="py-3 px-4">Employee ID</th>
                  <th className="py-3 px-4">Name &amp; Role</th>
                  <th className="py-3 px-4">Station · Vertical</th>
                  <th className="py-3 px-4">KYC (Masked)</th>
                  <th className="py-3 px-4 text-right">Monthly CTC</th>
                  <th className="py-3 px-4">Probation / Status</th>
                  <th className="py-3 px-4">GreytHR</th>
                  <th className="py-3 px-4 text-right">Lifecycle</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {employees.map((emp) => {
                  const revealed = Boolean(revealedIds[emp.employeeId]);
                  return (
                    <tr key={emp.employeeId} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-mono font-semibold text-blue-700">
                        {emp.employeeId}
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-medium text-slate-900">{emp.fullName}</p>
                        <p className="text-[11px] text-slate-500">
                          {emp.designation} · {emp.employmentCategory} ({formatManpower(emp.manpowerWeight)})
                        </p>
                      </td>
                      <td className="py-3 px-4 text-slate-700">
                        {emp.stationCode} · {emp.vertical}
                      </td>
                      <td className="py-3 px-4 font-mono text-[11px] text-slate-600">
                        <div>
                          PAN: {revealed ? emp.panMasked : 'XXXXXX****'} · UID:{' '}
                          {revealed ? emp.aadhaarMasked : 'XXXX-XXXX-****'}
                        </div>
                        {canRevealPii && (
                          <button
                            type="button"
                            onClick={() => toggleReveal(emp.employeeId)}
                            className="inline-flex items-center gap-1 text-blue-700 hover:underline mt-0.5 cursor-pointer"
                          >
                            <Eye className="w-3 h-3" />
                            {revealed ? 'Mask' : 'Audited Reveal'}
                          </button>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-slate-900">
                        {formatInr(emp.monthlyCtc)}
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-medium text-slate-800">{emp.lifecycleStatus}</p>
                        <p className="text-[11px] text-slate-500">{emp.probationStatus}</p>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2">
                          <span
                            className={`font-medium ${
                              emp.greytHrSyncStatus === 'Synced'
                                ? 'text-green-700'
                                : emp.greytHrSyncStatus === 'Sync Exception'
                                ? 'text-red-700'
                                : 'text-amber-700'
                            }`}
                          >
                            {emp.greytHrSyncStatus}
                          </span>
                          {emp.greytHrSyncStatus !== 'Synced' && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleGreytHrSync(emp)}
                              className="text-blue-700 hover:underline cursor-pointer inline-flex items-center gap-1"
                            >
                              <RefreshCw className="w-3 h-3" />
                              Sync
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedEmp(emp);
                            setTransferStation(emp.stationCode);
                            setRevisedCtc(emp.monthlyCtc);
                          }}
                          className="text-blue-700 font-medium hover:underline cursor-pointer"
                        >
                          Manage
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Lifecycle Action Modal */}
        {selectedEmp && (
          <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
            <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 space-y-5">
              <div className="flex items-start justify-between">
                <div>
                  <p className="font-mono text-xs text-blue-700">{selectedEmp.employeeId}</p>
                  <h2 className="font-display text-base font-semibold text-slate-900">
                    Lifecycle Actions — {selectedEmp.fullName}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedEmp(null)}
                  className="text-xs text-slate-500 hover:text-slate-900 cursor-pointer"
                >
                  Close
                </button>
              </div>

              {selectedEmp.probationStatus === 'In Probation' && (
                <div className="p-3.5 rounded-lg border border-slate-200 flex items-center justify-between text-xs">
                  <div>
                    <p className="font-medium text-slate-900">Probation Confirmation</p>
                    <p className="text-slate-500">Ends {selectedEmp.probationEndDate}</p>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleLifecycleUpdate(selectedEmp, 'confirm')}
                    className="px-3 py-1.5 bg-green-700 text-white rounded-lg cursor-pointer"
                  >
                    Confirm Employee
                  </button>
                </div>
              )}

              <div className="p-3.5 rounded-lg border border-slate-200 space-y-2 text-xs">
                <p className="font-medium text-slate-900">Station Transfer</p>
                <div className="flex gap-2">
                  <select
                    value={transferStation}
                    onChange={(e) => setTransferStation(e.target.value)}
                    className="flex-1 px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                  >
                    {orgConfig.stations.map((s) => (
                      <option key={s.code} value={s.code}>
                        {s.code} ({s.vertical})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={busy || transferStation === selectedEmp.stationCode}
                    onClick={() => handleLifecycleUpdate(selectedEmp, 'transfer')}
                    className="px-3 py-1.5 bg-blue-700 text-white rounded-lg disabled:opacity-50 cursor-pointer"
                  >
                    Transfer
                  </button>
                </div>
              </div>

              <div className="p-3.5 rounded-lg border border-slate-200 space-y-2 text-xs">
                <p className="font-medium text-slate-900">Salary / Monthly CTC Revision</p>
                <div className="flex gap-2">
                  <input
                    type="number"
                    value={revisedCtc}
                    onChange={(e) => setRevisedCtc(Number(e.target.value))}
                    className="flex-1 px-2.5 py-1.5 font-mono border border-slate-300 rounded-lg"
                  />
                  <button
                    type="button"
                    disabled={busy || revisedCtc === selectedEmp.monthlyCtc}
                    onClick={() => handleLifecycleUpdate(selectedEmp, 'ctc')}
                    className="px-3 py-1.5 bg-slate-900 text-white rounded-lg disabled:opacity-50 cursor-pointer"
                  >
                    Update CTC
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  if (mode === 'contracts') {
    return (
      <div className="space-y-6">
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-lg font-semibold text-slate-900">
              Contract &amp; MG Last Working Day (LWD) Management
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              Automated 30, 15, 7, and 3-day expiry alerts with controlled extension approvals that restart reminder schedules
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs font-mono">
            <span className="text-red-700 font-semibold">Critical &lt;=7d: {contractBuckets.urgent}</span>
            <span className="text-amber-700 font-semibold">15-day: {contractBuckets.days15}</span>
            <span className="text-slate-700">30-day: {contractBuckets.days30}</span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 font-semibold">
                  <th className="py-3 px-4">Contract · Emp ID</th>
                  <th className="py-3 px-4">Employee</th>
                  <th className="py-3 px-4">Station · Vertical</th>
                  <th className="py-3 px-4">Start → LWD</th>
                  <th className="py-3 px-4">Alert Bucket</th>
                  <th className="py-3 px-4 text-right">Monthly CTC</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {contracts.map((c) => {
                  const bucket = getContractAlertBucket(c.lwdDate);
                  const days = getDaysUntil(c.lwdDate);
                  return (
                    <tr key={c.contractCode} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-mono">
                        <p className="font-semibold text-blue-700">{c.contractCode}</p>
                        <p className="text-[11px] text-slate-500">{c.employeeId} ({c.category})</p>
                      </td>
                      <td className="py-3 px-4 font-medium text-slate-900">{c.employeeName}</td>
                      <td className="py-3 px-4 text-slate-700">
                        {c.stationCode} · {c.vertical}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-700">
                        {c.startDate} → {c.lwdDate}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex items-center gap-1 font-medium ${
                            bucket === 'Overdue' || bucket === '3-day' || bucket === '7-day'
                              ? 'text-red-700'
                              : bucket === '15-day' || bucket === '30-day'
                              ? 'text-amber-700'
                              : 'text-green-700'
                          }`}
                        >
                          {bucket !== 'Healthy' && <AlertTriangle className="w-3.5 h-3.5" />}
                          {bucket} ({days}d)
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {formatInr(c.monthlyCtc)}
                      </td>
                      <td className="py-3 px-4 text-slate-800">{c.renewalStatus}</td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setExtendingContract(c);
                            const d = new Date(c.lwdDate);
                            d.setMonth(d.getMonth() + 6);
                            setNewLwd(d.toISOString().slice(0, 10));
                            setExtCtc(c.monthlyCtc);
                            setExtRemarks('');
                          }}
                          className="text-blue-700 font-medium hover:underline cursor-pointer"
                        >
                          Extend / Renew
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {extendingContract && (
          <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
            <form
              onSubmit={handleExtendContract}
              className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4"
            >
              <h2 className="font-display text-base font-semibold text-slate-900">
                Extend Contract — {extendingContract.employeeName}
              </h2>
              <p className="text-xs text-slate-500">
                Current LWD: {extendingContract.lwdDate}. Extending automatically restarts 30/15/7/3-day reminders.
              </p>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Revised Last Working Day (LWD)
                </label>
                <input
                  type="date"
                  value={newLwd}
                  onChange={(e) => setNewLwd(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Revised Monthly CTC (INR)
                </label>
                <input
                  type="number"
                  value={extCtc}
                  onChange={(e) => setExtCtc(Number(e.target.value))}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Extension Approval Remarks
                </label>
                <input
                  type="text"
                  value={extRemarks}
                  onChange={(e) => setExtRemarks(e.target.value)}
                  placeholder="Performance verified by Station & Ops Manager"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setExtendingContract(null)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer"
                >
                  Approve Extension
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  // mode === 'exits'
  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-lg font-semibold text-slate-900">
            Non-Joining Revocation &amp; Employee Exit Clearance
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Vacancy &amp; reserved CTC are released ONLY upon final HR approval of revocation or exit completion
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setExitEmpId(employees.find((e) => e.lifecycleStatus === 'Active')?.employeeId || '');
            setShowNewExit(true);
          }}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer whitespace-nowrap"
        >
          <UserMinus className="w-4 h-4" />
          Initiate Employee Exit
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 font-semibold">
                <th className="py-3 px-4">Exit / Revocation ID</th>
                <th className="py-3 px-4">Person &amp; Ref</th>
                <th className="py-3 px-4">Type</th>
                <th className="py-3 px-4">Station · Vertical</th>
                <th className="py-3 px-4">LWD</th>
                <th className="py-3 px-4">Clearance &amp; Budget</th>
                <th className="py-3 px-4 text-right">HR Approval</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {exits.map((ex) => {
                const isClosed = ['Completed', 'Revoked'].includes(ex.clearanceStatus);
                return (
                  <tr key={ex.exitCode} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-mono font-semibold text-blue-700">
                      {ex.exitCode}
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-medium text-slate-900">{ex.personName}</p>
                      <p className="text-[11px] font-mono text-slate-500">
                        {ex.employeeId || ex.requestId}
                      </p>
                    </td>
                    <td className="py-3 px-4 text-slate-800">{ex.type}</td>
                    <td className="py-3 px-4 text-slate-700">
                      {ex.stationCode} · {ex.vertical}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums">{ex.lastWorkingDate}</td>
                    <td className="py-3 px-4">
                      <p
                        className={`font-medium ${
                          isClosed ? 'text-green-700' : 'text-amber-700'
                        }`}
                      >
                        {ex.clearanceStatus}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {ex.budgetReleased ? 'Budget Released to Station' : 'Budget Still Reserved'}
                      </p>
                    </td>
                    <td className="py-3 px-4 text-right">
                      {isClosed ? (
                        <span className="inline-flex items-center gap-1 text-green-700 font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Closed
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={async () => {
                            setBusy(true);
                            try {
                              const nextStatus =
                                ex.type === 'Non-Joining Revocation' ? 'Revoked' : 'Completed';
                              await onUpdateExit(
                                ex,
                                {
                                  clearanceStatus: nextStatus,
                                  budgetReleased: true,
                                  clearanceChecklist: {
                                    itAssets: true,
                                    stationHandover: true,
                                    financeRecovery: true,
                                    hrSignoff: true,
                                  },
                                },
                                `Final HR ${nextStatus} & budget release for ${ex.exitCode} (${ex.personName})`
                              );
                            } finally {
                              setBusy(false);
                            }
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-red-700 hover:bg-red-800 rounded-lg cursor-pointer"
                        >
                          <ShieldCheck className="w-3.5 h-3.5" />
                          Final HR Approve &amp; Release Budget
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {showNewExit && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateExitSubmit}
            className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4"
          >
            <h2 className="font-display text-base font-semibold text-slate-900">
              Initiate Employee Exit
            </h2>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Active Employee
              </label>
              <select
                value={exitEmpId}
                onChange={(e) => setExitEmpId(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                required
              >
                {employees
                  .filter((e) => e.lifecycleStatus === 'Active')
                  .map((e) => (
                    <option key={e.employeeId} value={e.employeeId}>
                      {e.employeeId} · {e.fullName} ({e.stationCode})
                    </option>
                  ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Exit Type</label>
                <select
                  value={exitType}
                  onChange={(e) =>
                    setExitType(
                      e.target.value as 'Resignation' | 'Termination' | 'Contract Expiry'
                    )
                  }
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="Resignation">Resignation</option>
                  <option value="Termination">Termination</option>
                  <option value="Contract Expiry">Contract Expiry</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Last Working Date
                </label>
                <input
                  type="date"
                  value={exitLwd}
                  onChange={(e) => setExitLwd(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                  required
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Exit Reason &amp; Handover Notes
              </label>
              <textarea
                rows={2}
                value={exitReason}
                onChange={(e) => setExitReason(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                required
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowNewExit(false)}
                className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
              >
                Initiate Clearance
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
