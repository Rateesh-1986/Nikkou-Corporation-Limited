import { useMemo, useState } from 'react';
import { CheckCircle2, Edit3, ShieldAlert } from 'lucide-react';
import {
  computeStationUtilization,
  formatInr,
  formatManpower,
} from '../lib/hrmsEngine.ts';
import type {
  EmployeeRecord,
  ManpowerRequisition,
  OrgConfig,
  StationMaster,
  UserProfile,
  Vertical,
} from '../types/hrms.ts';
import { VERTICALS } from '../types/hrms.ts';

interface BudgetControlModuleProps {
  orgConfig: OrgConfig;
  employees: EmployeeRecord[];
  requisitions: ManpowerRequisition[];
  currentUser: UserProfile;
  onUpdateStationBudget: (updatedStations: StationMaster[], summary: string) => Promise<void>;
}

export function BudgetControlModule({
  orgConfig,
  employees,
  requisitions,
  currentUser,
  onUpdateStationBudget,
}: BudgetControlModuleProps) {
  const [verticalFilter, setVerticalFilter] = useState<Vertical | 'ALL'>('ALL');
  const [editingStation, setEditingStation] = useState<StationMaster | null>(null);
  const [newApprovedMp, setNewApprovedMp] = useState<number>(0);
  const [newApprovedCtc, setNewApprovedCtc] = useState<number>(0);
  const [newVersion, setNewVersion] = useState<string>('');
  const [saving, setSaving] = useState(false);

  const canEditBudgets = ['Management', 'HR Head', 'Finance', 'System Admin'].includes(
    currentUser.role
  );

  const stationRows = useMemo(() => {
    return orgConfig.stations
      .filter((s) => verticalFilter === 'ALL' || s.vertical === verticalFilter)
      .map((station) => ({
        station,
        util: computeStationUtilization(station, employees, requisitions),
      }));
  }, [orgConfig.stations, verticalFilter, employees, requisitions]);

  const totals = useMemo(() => {
    return stationRows.reduce(
      (acc, row) => {
        acc.approvedMp += row.station.approvedManpower;
        acc.existingMp += row.util.existingManpower;
        acc.proposedMp += row.util.proposedManpower;
        acc.approvedCtc += row.station.approvedMonthlyCtc;
        acc.existingCtc += row.util.existingCtc;
        acc.proposedCtc += row.util.proposedCtc;
        return acc;
      },
      {
        approvedMp: 0,
        existingMp: 0,
        proposedMp: 0,
        approvedCtc: 0,
        existingCtc: 0,
        proposedCtc: 0,
      }
    );
  }, [stationRows]);

  const startEdit = (st: StationMaster) => {
    setEditingStation(st);
    setNewApprovedMp(st.approvedManpower);
    setNewApprovedCtc(st.approvedMonthlyCtc);
    setNewVersion(`${st.budgetVersion}-rev`);
  };

  const handleSaveRevision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStation) return;
    setSaving(true);
    try {
      const updated = orgConfig.stations.map((s) =>
        s.code === editingStation.code
          ? {
              ...s,
              approvedManpower: Number(newApprovedMp),
              approvedMonthlyCtc: Number(newApprovedCtc),
              budgetVersion: newVersion.trim() || s.budgetVersion,
              effectiveDate: new Date().toISOString().slice(0, 10),
            }
          : s
      );
      await onUpdateStationBudget(
        updated,
        `Updated budget for ${editingStation.code}: MP ${editingStation.approvedManpower}→${newApprovedMp}, CTC ${formatInr(
          editingStation.approvedMonthlyCtc
        )}→${formatInr(newApprovedCtc)}`
      );
      setEditingStation(null);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-lg font-semibold text-slate-900">
            Manpower &amp; Monthly CTC Budget Control Engine
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Independent headcount (FT = 1.0, PT = 0.5) and Monthly CTC (₹) governance with historical budget versioning
          </p>
        </div>

        <select
          value={verticalFilter}
          onChange={(e) => setVerticalFilter(e.target.value as Vertical | 'ALL')}
          className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white text-slate-800 self-start"
        >
          <option value="ALL">All 8 Business Verticals</option>
          {VERTICALS.map((v) => (
            <option key={v} value={v}>
              {v}
            </option>
          ))}
        </select>
      </div>

      {/* Company Totals Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Approved Manpower</p>
          <p className="font-mono text-xl font-semibold text-slate-900 mt-1 tabular-nums">
            {formatManpower(totals.approvedMp)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            Active {formatManpower(totals.existingMp)} + Proposed {formatManpower(totals.proposedMp)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Available Manpower Balance</p>
          <p
            className={`font-mono text-xl font-semibold mt-1 tabular-nums ${
              totals.approvedMp - (totals.existingMp + totals.proposedMp) < 0
                ? 'text-red-700'
                : 'text-green-700'
            }`}
          >
            {formatManpower(totals.approvedMp - (totals.existingMp + totals.proposedMp))}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">Includes in-flight pipeline</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Approved Monthly CTC</p>
          <p className="font-mono text-xl font-semibold text-slate-900 mt-1 tabular-nums">
            {formatInr(totals.approvedCtc)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            Active {formatInr(totals.existingCtc)} + Proposed {formatInr(totals.proposedCtc)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Available Monthly CTC</p>
          <p
            className={`font-mono text-xl font-semibold mt-1 tabular-nums ${
              totals.approvedCtc - (totals.existingCtc + totals.proposedCtc) < 0
                ? 'text-red-700'
                : 'text-green-700'
            }`}
          >
            {formatInr(totals.approvedCtc - (totals.existingCtc + totals.proposedCtc))}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">Independent financial control</p>
        </div>
      </div>

      {/* Station Budget Matrix */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 font-semibold">
                <th className="py-3 px-4">Station · Vertical</th>
                <th className="py-3 px-4 text-right">Approved MP</th>
                <th className="py-3 px-4 text-right">Active (FT/PT)</th>
                <th className="py-3 px-4 text-right">Proposed MP</th>
                <th className="py-3 px-4 text-right">Avail MP</th>
                <th className="py-3 px-4 text-right">Approved CTC/Mo</th>
                <th className="py-3 px-4 text-right">Utilized + Prop. CTC</th>
                <th className="py-3 px-4">Budget Health</th>
                {canEditBudgets && <th className="py-3 px-4 text-right">Revise</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {stationRows.map(({ station, util }) => {
                const mpOk = util.availableManpower >= 0;
                const ctcOk = util.availableCtc >= 0;
                return (
                  <tr key={station.code} className="hover:bg-slate-50">
                    <td className="py-3 px-4">
                      <p className="font-mono font-medium text-slate-900">{station.code}</p>
                      <p className="text-[11px] text-slate-500">
                        {station.vertical} · {station.budgetVersion} ({station.effectiveDate})
                      </p>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-medium">
                      {formatManpower(station.approvedManpower)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      {formatManpower(util.existingManpower)} ({util.ftCount}FT/{util.ptCount}PT)
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      {formatManpower(util.proposedManpower)}
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-mono font-semibold tabular-nums ${
                        mpOk ? 'text-green-700' : 'text-red-700'
                      }`}
                    >
                      {formatManpower(util.availableManpower)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-medium">
                      {formatInr(station.approvedMonthlyCtc)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      {formatInr(util.totalCommittedCtc)}
                    </td>
                    <td className="py-3 px-4">
                      {mpOk && ctcOk ? (
                        <span className="inline-flex items-center gap-1 text-green-700 font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Within Limits
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-red-700 font-medium">
                          <ShieldAlert className="w-3.5 h-3.5" />
                          {!mpOk && !ctcOk
                            ? 'Both Exceeded'
                            : !mpOk
                            ? 'MP Exceeded'
                            : 'CTC Exceeded'}
                        </span>
                      )}
                    </td>
                    {canEditBudgets && (
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => startEdit(station)}
                          className="inline-flex items-center gap-1 text-blue-700 hover:underline cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          Revise
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Budget Revision Modal */}
      {editingStation && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveRevision}
            className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4"
          >
            <h2 className="font-display text-base font-semibold text-slate-900">
              Revise Approved Budget — {editingStation.code}
            </h2>
            <p className="text-xs text-slate-500">
              {editingStation.name} ({editingStation.vertical}) · Changes update dashboards immediately and record an immutable audit trail entry.
            </p>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Approved Manpower Limit (FT=1, PT=0.5)
              </label>
              <input
                type="number"
                step="0.5"
                min={1}
                value={newApprovedMp}
                onChange={(e) => setNewApprovedMp(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Approved Monthly CTC Budget (INR)
              </label>
              <input
                type="number"
                step="1000"
                min={10000}
                value={newApprovedCtc}
                onChange={(e) => setNewApprovedCtc(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Budget Version Tag
              </label>
              <input
                type="text"
                value={newVersion}
                onChange={(e) => setNewVersion(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                required
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingStation(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer"
              >
                {saving ? 'Saving...' : 'Save Budget Revision'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
