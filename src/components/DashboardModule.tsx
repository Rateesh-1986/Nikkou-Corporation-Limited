import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Building2,
  CheckCircle2,
  Clock,
  FileText,
  IndianRupee,
  ShieldAlert,
  Users,
} from 'lucide-react';
import {
  computeStationUtilization,
  formatInr,
  formatManpower,
  getContractAlertBucket,
  getDaysUntil,
  getStageLabel,
  IN_FLIGHT_STAGES,
} from '../lib/hrmsEngine.ts';
import {
  EMPLOYMENT_CATEGORIES,
  VERTICALS,
  type ActionAlertItem,
  type ContractRecord,
  type EmployeeRecord,
  type EmploymentCategory,
  type ExitRevocation,
  type ManpowerRequisition,
  type NavModuleId,
  type OrgConfig,
  type PortalPerspective,
  type Vertical,
} from '../types/hrms.ts';

interface DashboardModuleProps {
  orgConfig: OrgConfig;
  employees: EmployeeRecord[];
  requisitions: ManpowerRequisition[];
  contracts: ContractRecord[];
  exits: ExitRevocation[];
  alerts: ActionAlertItem[];
  perspective: PortalPerspective;
  onNavigate: (module: NavModuleId, filterHint?: string) => void;
  onOpenNewRequest: () => void;
}

type DashboardLevel = 'management' | 'hr' | 'station';

export function DashboardModule({
  orgConfig,
  employees,
  requisitions,
  contracts,
  exits,
  alerts,
  perspective,
  onNavigate,
  onOpenNewRequest,
}: DashboardModuleProps) {
  const defaultLevel: DashboardLevel =
    perspective === 'Station Manager'
      ? 'station'
      : perspective.startsWith('HR')
      ? 'hr'
      : 'management';

  const [level, setLevel] = useState<DashboardLevel>(defaultLevel);
  const [verticalFilter, setVerticalFilter] = useState<Vertical | 'ALL'>('ALL');
  const [stationFilter, setStationFilter] = useState<string>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<EmploymentCategory | 'ALL'>('ALL');
  const [dateRange, setDateRange] = useState<'Current Month' | '30 Days' | 'All Time'>(
    'Current Month'
  );

  const filteredStations = useMemo(
    () =>
      orgConfig.stations.filter((s) => {
        if (verticalFilter !== 'ALL' && s.vertical !== verticalFilter) return false;
        if (stationFilter !== 'ALL' && s.code !== stationFilter) return false;
        return true;
      }),
    [orgConfig.stations, verticalFilter, stationFilter]
  );

  const filteredEmployees = useMemo(
    () =>
      employees.filter((e) => {
        if (verticalFilter !== 'ALL' && e.vertical !== verticalFilter) return false;
        if (stationFilter !== 'ALL' && e.stationCode !== stationFilter) return false;
        if (categoryFilter !== 'ALL' && e.employmentCategory !== categoryFilter) return false;
        return true;
      }),
    [employees, verticalFilter, stationFilter, categoryFilter]
  );

  const filteredRequisitions = useMemo(
    () =>
      requisitions.filter((r) => {
        if (verticalFilter !== 'ALL' && r.vertical !== verticalFilter) return false;
        if (stationFilter !== 'ALL' && r.stationCode !== stationFilter) return false;
        if (categoryFilter !== 'ALL' && r.employmentCategory !== categoryFilter) return false;
        return true;
      }),
    [requisitions, verticalFilter, stationFilter, categoryFilter]
  );

  const filteredContracts = useMemo(
    () =>
      contracts.filter((c) => {
        if (verticalFilter !== 'ALL' && c.vertical !== verticalFilter) return false;
        if (stationFilter !== 'ALL' && c.stationCode !== stationFilter) return false;
        if (categoryFilter !== 'ALL' && c.category !== categoryFilter) return false;
        return true;
      }),
    [contracts, verticalFilter, stationFilter, categoryFilter]
  );

  const filteredExits = useMemo(
    () =>
      exits.filter((ex) => {
        if (verticalFilter !== 'ALL' && ex.vertical !== verticalFilter) return false;
        if (stationFilter !== 'ALL' && ex.stationCode !== stationFilter) return false;
        return true;
      }),
    [exits, verticalFilter, stationFilter]
  );

  const metrics = useMemo(() => {
    const activeEmps = filteredEmployees.filter(
      (e) => e.lifecycleStatus === 'Active' || e.lifecycleStatus === 'Notice Period'
    );
    const activeHeadcountWeighted = activeEmps.reduce((s, e) => s + e.manpowerWeight, 0);
    const approvedManpower = filteredStations.reduce((s, st) => s + st.approvedManpower, 0);
    const inFlightReqs = filteredRequisitions.filter((r) =>
      IN_FLIGHT_STAGES.includes(r.currentStage)
    );
    const proposedManpower = inFlightReqs.reduce((s, r) => s + r.manpowerWeight, 0);
    const availableVacancies = approvedManpower - (activeHeadcountWeighted + proposedManpower);

    const approvedCtc = filteredStations.reduce((s, st) => s + st.approvedMonthlyCtc, 0);
    const utilizedCtc = activeEmps.reduce((s, e) => s + e.monthlyCtc, 0);
    const proposedCtc = inFlightReqs.reduce((s, r) => s + r.proposedMonthlyCtc, 0);
    const excessCtc = Math.max(0, utilizedCtc + proposedCtc - approvedCtc);

    const approvalPending = filteredRequisitions.filter((r) =>
      ['L1_OPS', 'L2_REGIONAL', 'L3_EXCEPTION', 'HR_VERIFICATION'].includes(r.currentStage)
    ).length;
    const exceptionPending = filteredRequisitions.filter(
      (r) => r.currentStage === 'L3_EXCEPTION'
    ).length;
    const lettersPending = filteredRequisitions.filter(
      (r) => r.currentStage === 'LETTER_PENDING'
    ).length;
    const lettersReleased = filteredRequisitions.filter(
      (r) => Boolean(r.letterDetails.releasedAt) && r.currentStage !== 'REVOKED'
    ).length;
    const acceptancePending = filteredRequisitions.filter(
      (r) => r.currentStage === 'CANDIDATE_ACCEPTANCE'
    ).length;
    const joiningPending = filteredRequisitions.filter(
      (r) => r.currentStage === 'JOINING_CONFIRMATION'
    ).length;
    const joiningOverdue = filteredRequisitions.filter(
      (r) => r.currentStage === 'JOINING_CONFIRMATION' && getDaysUntil(r.joiningDate) < 0
    ).length;
    const idsPending = filteredRequisitions.filter(
      (r) => r.currentStage === 'ID_READY' || r.currentStage === 'JOINING_CONFIRMATION'
    ).length;
    const revocationPending = filteredExits.filter(
      (ex) =>
        ex.type === 'Non-Joining Revocation' &&
        !['Completed', 'Revoked'].includes(ex.clearanceStatus)
    ).length;

    const expiring30 = filteredContracts.filter(
      (c) => c.renewalStatus !== 'Closed' && getDaysUntil(c.lwdDate) <= 30
    ).length;
    const extensionsPending = filteredContracts.filter(
      (c) => c.renewalStatus === 'Renewal Due' || c.renewalStatus === 'Extension Requested'
    ).length;
    const exitPending = filteredExits.filter(
      (ex) => !['Completed', 'Revoked'].includes(ex.clearanceStatus)
    ).length;

    const probationDue = activeEmps.filter(
      (e) => e.probationStatus === 'In Probation' && getDaysUntil(e.probationEndDate) <= 15
    ).length;

    return {
      activeRawCount: activeEmps.length,
      onRollCount: activeEmps.filter((e) => e.employmentCategory === 'FT' || e.employmentCategory === 'PT').length,
      mgCount: activeEmps.filter((e) => e.employmentCategory === 'MG').length,
      ctCount: activeEmps.filter((e) => e.employmentCategory === 'CT').length,
      activeHeadcountWeighted,
      approvedManpower,
      availableVacancies,
      pendingOnboarding: inFlightReqs.length,
      approvedCtc,
      utilizedCtc,
      proposedCtc,
      excessCtc,
      approvalPending,
      exceptionPending,
      lettersPending,
      lettersReleased,
      acceptancePending,
      joiningPending,
      joiningOverdue,
      idsPending,
      revocationPending,
      expiring30,
      extensionsPending,
      exitPending,
      probationDue,
    };
  }, [filteredEmployees, filteredStations, filteredRequisitions, filteredContracts, filteredExits]);

  const verticalRows = useMemo(() => {
    return VERTICALS.filter((v) => verticalFilter === 'ALL' || v === verticalFilter).map(
      (vertical) => {
        const stations = filteredStations.filter((s) => s.vertical === vertical);
        const approvedMp = stations.reduce((sum, s) => sum + s.approvedManpower, 0);
        const approvedCtc = stations.reduce((sum, s) => sum + s.approvedMonthlyCtc, 0);
        let actualMp = 0;
        let proposedMp = 0;
        let actualCtc = 0;
        let proposedCtc = 0;

        for (const st of stations) {
          const u = computeStationUtilization(st, employees, requisitions);
          actualMp += u.existingManpower;
          proposedMp += u.proposedManpower;
          actualCtc += u.existingCtc;
          proposedCtc += u.proposedCtc;
        }

        const totalMp = actualMp + proposedMp;
        const totalCtc = actualCtc + proposedCtc;
        return {
          vertical,
          stationCount: stations.length,
          approvedMp,
          actualMp,
          proposedMp,
          availableMp: approvedMp - totalMp,
          approvedCtc,
          totalCtc,
          availableCtc: approvedCtc - totalCtc,
        };
      }
    );
  }, [filteredStations, verticalFilter, employees, requisitions]);

  return (
    <div className="space-y-6">
      {/* Top Toolbar: Dashboard Levels + Global Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
          <button
            type="button"
            onClick={() => setLevel('management')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              level === 'management'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Management Control Centre
          </button>
          <button
            type="button"
            onClick={() => setLevel('hr')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              level === 'hr'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            HR Operations
          </button>
          <button
            type="button"
            onClick={() => setLevel('station')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              level === 'station'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Station Operations
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={verticalFilter}
            onChange={(e) => {
              setVerticalFilter(e.target.value as Vertical | 'ALL');
              setStationFilter('ALL');
            }}
            className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-800"
          >
            <option value="ALL">Vertical: All Verticals</option>
            {VERTICALS.map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>

          <select
            value={stationFilter}
            onChange={(e) => setStationFilter(e.target.value)}
            className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-800"
          >
            <option value="ALL">Station: All Stations</option>
            {orgConfig.stations
              .filter((s) => verticalFilter === 'ALL' || s.vertical === verticalFilter)
              .map((s) => (
                <option key={s.code} value={s.code}>
                  {s.code} ({s.vertical})
                </option>
              ))}
          </select>

          <select
            value={categoryFilter}
            onChange={(e) =>
              setCategoryFilter(e.target.value as EmploymentCategory | 'ALL')
            }
            className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-800"
          >
            <option value="ALL">Category: All (FT/PT/MG/CT)</option>
            {EMPLOYMENT_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            value={dateRange}
            onChange={(e) =>
              setDateRange(e.target.value as 'Current Month' | '30 Days' | 'All Time')
            }
            className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-800"
          >
            <option value="Current Month">Current Month</option>
            <option value="30 Days">Next / Last 30 Days</option>
            <option value="All Time">FY 2026-27</option>
          </select>

          <button
            type="button"
            onClick={onOpenNewRequest}
            className="px-3.5 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer whitespace-nowrap"
          >
            Add New Employee
          </button>
        </div>
      </div>

      {/* LEVEL 1: MANAGEMENT CONTROL CENTRE */}
      {level === 'management' && (
        <>
          {/* 1.1 Company Manpower & CTC Overview (Clickable KPIs) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <button
              type="button"
              onClick={() => onNavigate('employees')}
              className="text-left bg-white border border-slate-200 hover:border-blue-400 rounded-xl p-5 transition-colors cursor-pointer group"
            >
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Total Active Employees</span>
                <ArrowUpRight className="w-4 h-4 text-slate-400 group-hover:text-blue-700" />
              </div>
              <p className="font-mono text-2xl font-semibold text-slate-900 mt-2 tabular-nums">
                {metrics.activeRawCount}{' '}
                <span className="text-sm font-normal text-slate-500">
                  ({formatManpower(metrics.activeHeadcountWeighted)} wt)
                </span>
              </p>
              <p className="text-xs text-slate-500 mt-2">
                On-roll {metrics.onRollCount} · MG {metrics.mgCount} · Contract {metrics.ctCount}
              </p>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('budgets')}
              className="text-left bg-white border border-slate-200 hover:border-blue-400 rounded-xl p-5 transition-colors cursor-pointer group"
            >
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Approved Manpower vs Vacancies</span>
                <ArrowUpRight className="w-4 h-4 text-slate-400 group-hover:text-blue-700" />
              </div>
              <p className="font-mono text-2xl font-semibold text-slate-900 mt-2 tabular-nums">
                {formatManpower(metrics.approvedManpower)}{' '}
                <span
                  className={`text-sm font-medium ${
                    metrics.availableVacancies < 0 ? 'text-red-700' : 'text-green-700'
                  }`}
                >
                  ({metrics.availableVacancies >= 0 ? '+' : ''}
                  {formatManpower(metrics.availableVacancies)} avail)
                </span>
              </p>
              <p className="text-xs text-slate-500 mt-2">
                PT counted at 0.5 · {metrics.pendingOnboarding} in onboarding pipeline
              </p>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('budgets')}
              className="text-left bg-white border border-slate-200 hover:border-blue-400 rounded-xl p-5 transition-colors cursor-pointer group"
            >
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Monthly CTC Utilization</span>
                <ArrowUpRight className="w-4 h-4 text-slate-400 group-hover:text-blue-700" />
              </div>
              <p className="font-mono text-2xl font-semibold text-slate-900 mt-2 tabular-nums">
                {formatInr(metrics.utilizedCtc + metrics.proposedCtc)}
              </p>
              <p className="text-xs text-slate-500 mt-2 tabular-nums">
                Budget {formatInr(metrics.approvedCtc)} ·{' '}
                {metrics.excessCtc > 0 ? (
                  <span className="text-red-700 font-medium">
                    Excess {formatInr(metrics.excessCtc)}
                  </span>
                ) : (
                  <span className="text-green-700">Within Limit</span>
                )}
              </p>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('approvals')}
              className="text-left bg-white border border-slate-200 hover:border-blue-400 rounded-xl p-5 transition-colors cursor-pointer group"
            >
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Approvals &amp; Budget Exceptions</span>
                <ArrowUpRight className="w-4 h-4 text-slate-400 group-hover:text-blue-700" />
              </div>
              <p className="font-mono text-2xl font-semibold text-slate-900 mt-2 tabular-nums">
                {metrics.approvalPending}{' '}
                <span className="text-sm font-normal text-amber-700">
                  ({metrics.exceptionPending} exceptions)
                </span>
              </p>
              <p className="text-xs text-slate-500 mt-2">
                {alerts.filter((a) => a.severity === 'Critical').length} critical escalations active
              </p>
            </button>
          </div>

          {/* 1.2 Hiring & Onboarding + 1.3 Contract & Lifecycle Strips */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900">
                  Hiring &amp; Onboarding Pipeline
                </h2>
                <span className="text-xs text-slate-500">Click any stage to drill down</span>
              </div>
              <div className="grid grid-cols-3 gap-3">
                {[
                  { label: 'Approval Pending', val: metrics.approvalPending, target: 'approvals' as NavModuleId, warn: metrics.approvalPending > 0 },
                  { label: 'Letters Pending', val: metrics.lettersPending, target: 'letters' as NavModuleId, warn: metrics.lettersPending > 0 },
                  { label: 'Letters Released', val: metrics.lettersReleased, target: 'letters' as NavModuleId, warn: false },
                  { label: 'Joining Pending', val: metrics.joiningPending, target: 'onboarding' as NavModuleId, warn: metrics.joiningPending > 0 },
                  { label: 'Joining Overdue', val: metrics.joiningOverdue, target: 'onboarding' as NavModuleId, danger: metrics.joiningOverdue > 0 },
                  { label: 'IDs Pending', val: metrics.idsPending, target: 'onboarding' as NavModuleId, warn: metrics.idsPending > 0 },
                ].map((kpi) => (
                  <button
                    key={kpi.label}
                    type="button"
                    onClick={() => onNavigate(kpi.target)}
                    className="p-3 rounded-lg border border-slate-200 hover:border-blue-400 text-left transition-colors cursor-pointer"
                  >
                    <p className="text-xs text-slate-500 truncate">{kpi.label}</p>
                    <p
                      className={`font-mono text-lg font-semibold mt-1 tabular-nums ${
                        kpi.danger
                          ? 'text-red-700'
                          : kpi.warn
                          ? 'text-amber-700'
                          : 'text-slate-900'
                      }`}
                    >
                      {kpi.val}
                    </p>
                  </button>
                ))}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900">
                  Contract &amp; Employee Lifecycle
                </h2>
                <span className="text-xs text-slate-500">Automated LWD &amp; Exit Tracking</span>
              </div>
              <div className="grid grid-cols-3 gap-3">
                {[
                  { label: 'Expiring <= 30d', val: metrics.expiring30, target: 'contracts' as NavModuleId, warn: metrics.expiring30 > 0 },
                  { label: 'Extensions Due', val: metrics.extensionsPending, target: 'contracts' as NavModuleId, warn: metrics.extensionsPending > 0 },
                  { label: 'Revocation Pending', val: metrics.revocationPending, target: 'exits' as NavModuleId, danger: metrics.revocationPending > 0 },
                  { label: 'Exit Pending', val: metrics.exitPending, target: 'exits' as NavModuleId, warn: metrics.exitPending > 0 },
                  { label: 'Probation Due', val: metrics.probationDue, target: 'employees' as NavModuleId, warn: metrics.probationDue > 0 },
                  { label: 'Action Alerts', val: alerts.length, target: 'action-centre' as NavModuleId, danger: alerts.some((a) => a.severity === 'Critical') },
                ].map((kpi) => (
                  <button
                    key={kpi.label}
                    type="button"
                    onClick={() => onNavigate(kpi.target)}
                    className="p-3 rounded-lg border border-slate-200 hover:border-blue-400 text-left transition-colors cursor-pointer"
                  >
                    <p className="text-xs text-slate-500 truncate">{kpi.label}</p>
                    <p
                      className={`font-mono text-lg font-semibold mt-1 tabular-nums ${
                        kpi.danger
                          ? 'text-red-700'
                          : kpi.warn
                          ? 'text-amber-700'
                          : 'text-slate-900'
                      }`}
                    >
                      {kpi.val}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Vertical-wise Manpower & CTC Table */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Vertical-Wise Manpower &amp; Monthly CTC Control
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Mandatory controls across EDSP, DSP, AMXL, PRIME, DARKSTORE, SELLER FLEX, MIDDLE MILE, and HO
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('budgets')}
                className="text-xs font-medium text-blue-700 hover:underline cursor-pointer whitespace-nowrap"
              >
                Open Station Budgets
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                    <th className="py-2.5 px-4">Vertical</th>
                    <th className="py-2.5 px-4 text-right">Stations</th>
                    <th className="py-2.5 px-4 text-right">Approved MP</th>
                    <th className="py-2.5 px-4 text-right">Actual + Proposed</th>
                    <th className="py-2.5 px-4 text-right">Avail. MP</th>
                    <th className="py-2.5 px-4 text-right">Approved CTC / Mo</th>
                    <th className="py-2.5 px-4 text-right">Utilized + Proposed</th>
                    <th className="py-2.5 px-4 text-right">CTC Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {verticalRows.map((row) => {
                    const overMp = row.availableMp < 0;
                    const overCtc = row.availableCtc < 0;
                    return (
                      <tr
                        key={row.vertical}
                        onClick={() => setVerticalFilter(row.vertical)}
                        className="hover:bg-slate-50 cursor-pointer transition-colors"
                      >
                        <td className="py-2.5 px-4 font-medium text-slate-900">{row.vertical}</td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600">
                          {row.stationCount}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-900">
                          {formatManpower(row.approvedMp)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                          {formatManpower(row.actualMp)} + {formatManpower(row.proposedMp)}
                        </td>
                        <td
                          className={`py-2.5 px-4 text-right font-mono font-medium tabular-nums ${
                            overMp ? 'text-red-700' : 'text-green-700'
                          }`}
                        >
                          {formatManpower(row.availableMp)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-900">
                          {formatInr(row.approvedCtc)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                          {formatInr(row.totalCtc)}
                        </td>
                        <td
                          className={`py-2.5 px-4 text-right font-medium ${
                            overCtc ? 'text-red-700' : 'text-green-700'
                          }`}
                        >
                          {overCtc
                            ? `Excess ${formatInr(Math.abs(row.availableCtc))}`
                            : `Avail ${formatInr(row.availableCtc)}`}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* 1.4 Live Alerts & Escalations */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">
                Live Alerts &amp; Escalations (Action Required)
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('action-centre')}
                className="text-xs font-medium text-blue-700 hover:underline cursor-pointer whitespace-nowrap"
              >
                View Full Action Centre
              </button>
            </div>
            {alerts.length === 0 ? (
              <div className="p-6 text-xs text-slate-500 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-green-700" />
                All approvals, letter TATs, joinings, and contracts are within SLA.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {alerts.slice(0, 6).map((al) => (
                  <button
                    key={al.id}
                    type="button"
                    onClick={() => onNavigate(al.targetModule)}
                    className="w-full px-5 py-3 flex items-center justify-between gap-4 hover:bg-slate-50 text-left transition-colors cursor-pointer"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      {al.severity === 'Critical' ? (
                        <ShieldAlert className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-slate-900 truncate">
                          {al.title}
                        </p>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          {al.category} · {al.stationCode} ({al.vertical}) · Owner: {al.ownerRole}
                        </p>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <p
                        className={`font-mono text-xs font-medium tabular-nums ${
                          al.severity === 'Critical' ? 'text-red-700' : 'text-amber-700'
                        }`}
                      >
                        {al.ageingLabel}
                      </p>
                      <p className="text-[11px] text-slate-500 mt-0.5">Drill down</p>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </>
      )}

      {/* LEVEL 2: HR OPERATIONS DASHBOARD */}
      {level === 'hr' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { label: 'Letters Pending (2-Day TAT)', val: metrics.lettersPending, icon: FileText, target: 'letters' as NavModuleId },
              { label: 'Candidate Acceptance Pending', val: metrics.acceptancePending, icon: Clock, target: 'onboarding' as NavModuleId },
              { label: 'Joining Overdue', val: metrics.joiningOverdue, icon: AlertTriangle, target: 'onboarding' as NavModuleId },
              { label: 'Employee IDs Pending', val: metrics.idsPending, icon: Users, target: 'onboarding' as NavModuleId },
              { label: 'Contract Renewals <= 30d', val: metrics.expiring30, icon: Building2, target: 'contracts' as NavModuleId },
              { label: 'Probation Confirmations Due', val: metrics.probationDue, icon: CheckCircle2, target: 'employees' as NavModuleId },
              { label: 'Exits & Revocations Open', val: metrics.exitPending, icon: ShieldAlert, target: 'exits' as NavModuleId },
              { label: 'CTC Excess Stations', val: verticalRows.filter((v) => v.availableCtc < 0).length, icon: IndianRupee, target: 'budgets' as NavModuleId },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => onNavigate(item.target)}
                  className="bg-white border border-slate-200 hover:border-blue-400 rounded-xl p-4 text-left cursor-pointer transition-colors"
                >
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>{item.label}</span>
                    <Icon className="w-4 h-4 text-slate-400" />
                  </div>
                  <p className="font-mono text-2xl font-semibold text-slate-900 mt-2 tabular-nums">
                    {item.val}
                  </p>
                </button>
              );
            })}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200">
              <h2 className="text-sm font-semibold text-slate-900">
                Active Onboarding &amp; HR Verification Queue
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 font-semibold">
                    <th className="py-2.5 px-4">Request ID</th>
                    <th className="py-2.5 px-4">Candidate</th>
                    <th className="py-2.5 px-4">Station · Vertical</th>
                    <th className="py-2.5 px-4">Category</th>
                    <th className="py-2.5 px-4">Stage</th>
                    <th className="py-2.5 px-4">DOJ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredRequisitions
                    .filter((r) => !['ACTIVATED', 'REJECTED', 'REVOKED'].includes(r.currentStage))
                    .map((req) => (
                      <tr
                        key={req.requestId}
                        onClick={() =>
                          onNavigate(
                            req.currentStage === 'LETTER_PENDING'
                              ? 'letters'
                              : ['CANDIDATE_ACCEPTANCE', 'JOINING_CONFIRMATION', 'ID_READY'].includes(
                                  req.currentStage
                                )
                              ? 'onboarding'
                              : 'approvals'
                          )
                        }
                        className="hover:bg-slate-50 cursor-pointer"
                      >
                        <td className="py-2.5 px-4 font-mono text-blue-700 font-medium">
                          {req.requestId}
                        </td>
                        <td className="py-2.5 px-4 font-medium text-slate-900">
                          {req.candidateName}
                        </td>
                        <td className="py-2.5 px-4 text-slate-600">
                          {req.stationCode} · {req.vertical}
                        </td>
                        <td className="py-2.5 px-4 font-mono">{req.employmentCategory}</td>
                        <td className="py-2.5 px-4 text-slate-800">
                          {getStageLabel(req.currentStage)}
                        </td>
                        <td className="py-2.5 px-4 font-mono tabular-nums text-slate-600">
                          {req.joiningDate}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* LEVEL 3: STATION OPERATIONS DASHBOARD */}
      {level === 'station' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Station-Wise Approved Manpower, FT/PT Headcount &amp; CTC Availability
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Live utilization per station with FT=1.0 and PT=0.5 weighting
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenNewRequest}
              className="px-3.5 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer whitespace-nowrap"
            >
              Add New Employee
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 font-semibold">
                  <th className="py-2.5 px-4">Station</th>
                  <th className="py-2.5 px-4">Vertical</th>
                  <th className="py-2.5 px-4">Station Manager</th>
                  <th className="py-2.5 px-4 text-right">Approved MP</th>
                  <th className="py-2.5 px-4 text-right">FT / PT / MG / CT</th>
                  <th className="py-2.5 px-4 text-right">Avail. Vacancy</th>
                  <th className="py-2.5 px-4 text-right">Avail. Monthly CTC</th>
                  <th className="py-2.5 px-4 text-right">Pending Requests</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredStations.map((st) => {
                  const u = computeStationUtilization(st, employees, requisitions);
                  return (
                    <tr
                      key={st.code}
                      onClick={() => onNavigate('manpower')}
                      className="hover:bg-slate-50 cursor-pointer"
                    >
                      <td className="py-2.5 px-4">
                        <p className="font-mono font-medium text-slate-900">{st.code}</p>
                        <p className="text-[11px] text-slate-500">{st.name}</p>
                      </td>
                      <td className="py-2.5 px-4 text-slate-700">{st.vertical}</td>
                      <td className="py-2.5 px-4 text-slate-700">{st.managerName}</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                        {formatManpower(st.approvedManpower)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600">
                        {u.ftCount} / {u.ptCount} / {u.mgCount} / {u.ctCount}
                      </td>
                      <td
                        className={`py-2.5 px-4 text-right font-mono font-semibold tabular-nums ${
                          u.availableManpower < 0 ? 'text-red-700' : 'text-green-700'
                        }`}
                      >
                        {formatManpower(u.availableManpower)}
                      </td>
                      <td
                        className={`py-2.5 px-4 text-right font-mono font-medium tabular-nums ${
                          u.availableCtc < 0 ? 'text-red-700' : 'text-green-700'
                        }`}
                      >
                        {formatInr(u.availableCtc)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-900">
                        {u.inFlightCount}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Contract Quick Alert Footer Summary if any */}
      {contracts.some((c) => getContractAlertBucket(c.lwdDate) !== 'Healthy') && level !== 'management' && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between text-xs">
          <span className="text-slate-700">
            Contracts approaching LWD within 30 days require Station / HR renewal action.
          </span>
          <button
            type="button"
            onClick={() => onNavigate('contracts')}
            className="text-blue-700 font-medium hover:underline cursor-pointer"
          >
            Review Contracts
          </button>
        </div>
      )}
    </div>
  );
}
