import { useMemo, useState } from 'react';
import { AlertCircle, Plus, Search, UserPlus } from 'lucide-react';
import {
  formatInr,
  formatManpower,
  getStageLabel,
} from '../lib/hrmsEngine.ts';
import type {
  EmployeeRecord,
  ManpowerRequisition,
  NavModuleId,
  OrgConfig,
  Vertical,
} from '../types/hrms.ts';
import { VERTICALS } from '../types/hrms.ts';

interface ManpowerModuleProps {
  orgConfig: OrgConfig;
  requisitions: ManpowerRequisition[];
  employees: EmployeeRecord[];
  onOpenNewRequest: () => void;
  onNavigate: (module: NavModuleId) => void;
}

type StationTab =
  | 'requests'
  | 'employees'
  | 'approvals'
  | 'letters'
  | 'joining'
  | 'replacement';

export function ManpowerModule({
  orgConfig,
  requisitions,
  employees,
  onOpenNewRequest,
  onNavigate,
}: ManpowerModuleProps) {
  const [tab, setTab] = useState<StationTab>('requests');
  const [searchTerm, setSearchTerm] = useState('');
  const [verticalFilter, setVerticalFilter] = useState<Vertical | 'ALL'>('ALL');
  const [selectedReq, setSelectedReq] = useState<ManpowerRequisition | null>(null);

  const filteredReqs = useMemo(() => {
    return requisitions.filter((r) => {
      if (verticalFilter !== 'ALL' && r.vertical !== verticalFilter) return false;
      if (tab === 'approvals') {
        if (!['L1_OPS', 'L2_REGIONAL', 'L3_EXCEPTION', 'HR_VERIFICATION', 'SENT_BACK'].includes(r.currentStage))
          return false;
      } else if (tab === 'letters') {
        if (!['LETTER_PENDING', 'CANDIDATE_ACCEPTANCE'].includes(r.currentStage)) return false;
      } else if (tab === 'joining') {
        if (!['JOINING_CONFIRMATION', 'ID_READY'].includes(r.currentStage)) return false;
      } else if (tab === 'replacement') {
        if (r.requestType !== 'Replacement' && r.currentStage !== 'REVOKED') return false;
      }
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        return (
          r.requestId.toLowerCase().includes(q) ||
          r.candidateName.toLowerCase().includes(q) ||
          r.stationCode.toLowerCase().includes(q) ||
          r.designation.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [requisitions, verticalFilter, tab, searchTerm]);

  const filteredEmployees = useMemo(() => {
    return employees.filter((e) => {
      if (verticalFilter !== 'ALL' && e.vertical !== verticalFilter) return false;
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        return (
          e.employeeId.toLowerCase().includes(q) ||
          e.fullName.toLowerCase().includes(q) ||
          e.stationCode.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [employees, verticalFilter, searchTerm]);

  return (
    <div className="space-y-6">
      {/* Header & Station Manager Primary Action */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-lg font-semibold text-slate-900">
            Manpower Requests &amp; Station Manager Portal
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Single-entry employee requisition with live Manpower &amp; CTC validation across {orgConfig.stations.length} stations
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenNewRequest}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
        >
          <UserPlus className="w-4 h-4" />
          Add New Employee
        </button>
      </div>

      {/* Station Manager Portal Tabs + Search */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {[
              { id: 'requests' as const, label: 'All Requests' },
              { id: 'employees' as const, label: 'Employee List' },
              { id: 'approvals' as const, label: 'Approval Status' },
              { id: 'letters' as const, label: 'Letter Status' },
              { id: 'joining' as const, label: 'Joining Tracker' },
              { id: 'replacement' as const, label: 'Non-Joining & Replacement' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  tab === t.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search ID, name, station..."
                className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-900 w-52"
              />
            </div>
            <select
              value={verticalFilter}
              onChange={(e) => setVerticalFilter(e.target.value as Vertical | 'ALL')}
              className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-800"
            >
              <option value="ALL">All Verticals</option>
              {VERTICALS.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Table Content */}
        {tab === 'employees' ? (
          <div className="overflow-x-auto">
            {filteredEmployees.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500">
                No employees match the current filter.
              </div>
            ) : (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 font-semibold">
                    <th className="py-2.5 px-4">Employee ID</th>
                    <th className="py-2.5 px-4">Name</th>
                    <th className="py-2.5 px-4">Station · Vertical</th>
                    <th className="py-2.5 px-4">Designation</th>
                    <th className="py-2.5 px-4">Category (Wt)</th>
                    <th className="py-2.5 px-4 text-right">Monthly CTC</th>
                    <th className="py-2.5 px-4">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredEmployees.map((emp) => (
                    <tr key={emp.employeeId} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4 font-mono font-medium text-blue-700">
                        {emp.employeeId}
                      </td>
                      <td className="py-2.5 px-4 font-medium text-slate-900">
                        {emp.fullName}
                      </td>
                      <td className="py-2.5 px-4 text-slate-600">
                        {emp.stationCode} · {emp.vertical}
                      </td>
                      <td className="py-2.5 px-4 text-slate-700">{emp.designation}</td>
                      <td className="py-2.5 px-4 font-mono tabular-nums">
                        {emp.employmentCategory} ({formatManpower(emp.manpowerWeight)})
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-900">
                        {formatInr(emp.monthlyCtc)}
                      </td>
                      <td className="py-2.5 px-4 text-green-700 font-medium">
                        {emp.lifecycleStatus}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            {filteredReqs.length === 0 ? (
              <div className="py-10 text-center space-y-3">
                <p className="text-xs text-slate-500">
                  No manpower requisitions match this view.
                </p>
                <button
                  type="button"
                  onClick={onOpenNewRequest}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Create Manpower Requisition
                </button>
              </div>
            ) : (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 font-semibold">
                    <th className="py-2.5 px-4">Request ID</th>
                    <th className="py-2.5 px-4">Candidate</th>
                    <th className="py-2.5 px-4">Station · Vertical</th>
                    <th className="py-2.5 px-4">Type / Replacement</th>
                    <th className="py-2.5 px-4 text-right">Proposed CTC</th>
                    <th className="py-2.5 px-4">Budget Validation</th>
                    <th className="py-2.5 px-4">Workflow Stage</th>
                    <th className="py-2.5 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredReqs.map((req) => (
                    <tr
                      key={req.requestId}
                      onClick={() => setSelectedReq(req)}
                      className="hover:bg-slate-50 cursor-pointer"
                    >
                      <td className="py-2.5 px-4 font-mono font-medium text-blue-700">
                        {req.requestId}
                      </td>
                      <td className="py-2.5 px-4">
                        <p className="font-medium text-slate-900">{req.candidateName}</p>
                        <p className="text-[11px] text-slate-500">
                          {req.designation} · {req.employmentCategory} ({formatManpower(req.manpowerWeight)})
                        </p>
                      </td>
                      <td className="py-2.5 px-4 text-slate-600">
                        {req.stationCode} · {req.vertical}
                      </td>
                      <td className="py-2.5 px-4 text-slate-700">
                        {req.requestType === 'Replacement' ? (
                          <span>
                            Repl: <span className="font-mono">{req.replacementForEmployeeId}</span>{' '}
                            {req.overlapDays > 0 && `(${req.overlapDays}d overlap)`}
                          </span>
                        ) : (
                          'New Addition'
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-900">
                        {formatInr(req.proposedMonthlyCtc)}
                      </td>
                      <td
                        className={`py-2.5 px-4 font-medium ${
                          req.budgetValidation.decisionMatrix === 'Normal Approval'
                            ? 'text-green-700'
                            : 'text-red-700'
                        }`}
                      >
                        {req.budgetValidation.decisionMatrix}
                      </td>
                      <td className="py-2.5 px-4 text-slate-800">
                        {getStageLabel(req.currentStage)}
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (['L1_OPS', 'L2_REGIONAL', 'L3_EXCEPTION', 'HR_VERIFICATION'].includes(req.currentStage)) {
                              onNavigate('approvals');
                            } else if (req.currentStage === 'LETTER_PENDING') {
                              onNavigate('letters');
                            } else {
                              onNavigate('onboarding');
                            }
                          }}
                          className="text-blue-700 font-medium hover:underline cursor-pointer"
                        >
                          Open
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>

      {/* Selected Requisition Inspection Drawer */}
      {selectedReq && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-xs text-slate-500 font-mono">
                {selectedReq.requestId} · {selectedReq.stationCode} · {selectedReq.vertical}
              </p>
              <h3 className="font-display text-base font-semibold text-slate-900 mt-0.5">
                {selectedReq.candidateName} — {selectedReq.designation}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setSelectedReq(null)}
              className="text-xs text-slate-500 hover:text-slate-900 cursor-pointer"
            >
              Close Details
            </button>
          </div>

          {selectedReq.duplicateFlag && (
            <div className="p-3 rounded-lg border border-amber-300 bg-amber-50 flex items-center gap-2 text-xs text-amber-900">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>Duplicate Detection Alert: {selectedReq.duplicateReason}</span>
            </div>
          )}

          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-xs pt-2 border-t border-slate-100">
            <div>
              <p className="text-slate-500">Manpower Impact</p>
              <p className="font-mono font-medium text-slate-900 mt-0.5 tabular-nums">
                {formatManpower(selectedReq.budgetValidation.existingManpower)} →{' '}
                {formatManpower(selectedReq.budgetValidation.proposedManpowerAfter)} /{' '}
                {formatManpower(selectedReq.budgetValidation.approvedManpower)}
              </p>
            </div>
            <div>
              <p className="text-slate-500">CTC Impact</p>
              <p className="font-mono font-medium text-slate-900 mt-0.5 tabular-nums">
                {formatInr(selectedReq.budgetValidation.proposedCtcAfter)} /{' '}
                {formatInr(selectedReq.budgetValidation.approvedCtc)}
              </p>
            </div>
            <div>
              <p className="text-slate-500">Exception Statuses</p>
              <p className="text-slate-900 mt-0.5">
                MP: {selectedReq.manpowerExceptionStatus} · CTC: {selectedReq.ctcExceptionStatus}
              </p>
            </div>
            <div>
              <p className="text-slate-500">Replacement / Overlap</p>
              <p className="text-slate-900 mt-0.5">
                {selectedReq.requestType === 'Replacement'
                  ? `${selectedReq.replacementForName} (${selectedReq.overlapDays}d · ${formatInr(
                      selectedReq.overlapCtcCost
                    )})`
                  : 'New Addition'}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
