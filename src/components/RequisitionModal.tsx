import { useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, ShieldAlert, X } from 'lucide-react';
import {
  detectDuplicates,
  formatInr,
  formatManpower,
  getManpowerWeight,
  resolveApprovalRule,
  validateBudgetForRequisition,
} from '../lib/hrmsEngine.ts';
import type {
  ApprovalHistoryItem,
  EmployeeRecord,
  EmploymentCategory,
  ManpowerRequisition,
  OrgConfig,
  RequisitionStage,
  UserProfile,
} from '../types/hrms.ts';

interface RequisitionModalProps {
  orgConfig: OrgConfig;
  employees: EmployeeRecord[];
  requisitions: ManpowerRequisition[];
  currentUser: UserProfile;
  onClose: () => void;
  onSubmit: (
    payload: Omit<ManpowerRequisition, 'createdAt' | 'updatedAt'>
  ) => Promise<void>;
}

export function RequisitionModal({
  orgConfig,
  employees,
  requisitions,
  currentUser,
  onClose,
  onSubmit,
}: RequisitionModalProps) {
  const defaultStation = useMemo(() => {
    if (
      currentUser.assignedStations.length > 0 &&
      currentUser.assignedStations[0] !== 'ALL'
    ) {
      return (
        orgConfig.stations.find((s) =>
          currentUser.assignedStations.includes(s.code)
        ) || orgConfig.stations[0]
      );
    }
    return orgConfig.stations[0];
  }, [orgConfig.stations, currentUser.assignedStations]);

  const [stationCode, setStationCode] = useState(defaultStation?.code || '');
  const [department, setDepartment] = useState(
    orgConfig.tatConfig.departments?.[0] || 'Last Mile Operations'
  );
  const [designation, setDesignation] = useState(
    orgConfig.tatConfig.designations?.[0] || 'Delivery Associate'
  );
  const [category, setCategory] = useState<EmploymentCategory>('FT');
  const [proposedMonthlyCtc, setProposedMonthlyCtc] = useState<number>(28000);
  const [joiningDate, setJoiningDate] = useState<string>(() => {
    const d = new Date();
    d.setDate(d.getDate() + 7);
    return d.toISOString().slice(0, 10);
  });
  const [requestType, setRequestType] = useState<'New Addition' | 'Replacement'>(
    'New Addition'
  );
  const [replacementForEmployeeId, setReplacementForEmployeeId] = useState('');
  const [overlapDays, setOverlapDays] = useState<number>(0);

  const [candidateName, setCandidateName] = useState('');
  const [candidateEmail, setCandidateEmail] = useState('');
  const [candidateMobile, setCandidateMobile] = useState('');
  const [candidatePan, setCandidatePan] = useState('');
  const [candidateAadhaarLast4, setCandidateAadhaarLast4] = useState('');
  const [candidateBankLast4, setCandidateBankLast4] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  const selectedStation = useMemo(
    () => orgConfig.stations.find((s) => s.code === stationCode) || orgConfig.stations[0],
    [orgConfig.stations, stationCode]
  );

  const stationEmployees = useMemo(
    () =>
      employees.filter(
        (e) =>
          e.stationCode === selectedStation?.code &&
          (e.lifecycleStatus === 'Active' || e.lifecycleStatus === 'Notice Period')
      ),
    [employees, selectedStation]
  );

  const outgoingEmployee = useMemo(
    () => stationEmployees.find((e) => e.employeeId === replacementForEmployeeId),
    [stationEmployees, replacementForEmployeeId]
  );

  const overlapCtcCost = useMemo(() => {
    if (requestType !== 'Replacement' || overlapDays <= 0) return 0;
    return Math.round((proposedMonthlyCtc / 30) * overlapDays);
  }, [requestType, overlapDays, proposedMonthlyCtc]);

  const budgetValidation = useMemo(() => {
    if (!selectedStation) return null;
    return validateBudgetForRequisition({
      station: selectedStation,
      employees,
      requisitions,
      category,
      proposedMonthlyCtc: Number(proposedMonthlyCtc) || 0,
      requestType,
      replacementForEmployeeId,
      overlapDays,
    });
  }, [
    selectedStation,
    employees,
    requisitions,
    category,
    proposedMonthlyCtc,
    requestType,
    replacementForEmployeeId,
    overlapDays,
  ]);

  const duplicateCheck = useMemo(
    () =>
      detectDuplicates(
        candidatePan,
        candidateMobile,
        candidateAadhaarLast4,
        candidateBankLast4,
        employees,
        requisitions
      ),
    [
      candidatePan,
      candidateMobile,
      candidateAadhaarLast4,
      candidateBankLast4,
      employees,
      requisitions,
    ]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (!selectedStation || !budgetValidation) {
      setFormError('Select a valid station before submitting.');
      return;
    }
    if (!candidateName.trim() || !candidateEmail.trim() || !candidateMobile.trim()) {
      setFormError('Candidate name, email, and mobile number are required.');
      return;
    }
    if (requestType === 'Replacement' && !replacementForEmployeeId) {
      setFormError('Select the outgoing employee for replacement hiring.');
      return;
    }

    setSubmitting(true);
    try {
      const rule = resolveApprovalRule(
        orgConfig,
        selectedStation.vertical,
        category
      );
      const reqSeq = requisitions.length + 101;
      const requestId = `REQ-${new Date().getFullYear()}-${reqSeq}${Math.floor(10 + Math.random() * 89)}`;
      const todayIso = new Date().toISOString().slice(0, 10);
      const letterType =
        category === 'MG'
          ? 'MG Engagement Letter'
          : category === 'CT'
          ? 'Fixed-Term Contract Letter'
          : 'Offer Letter';

      const initialHistory: ApprovalHistoryItem[] = [
        {
          level: 'L1 Operations Manager',
          approverName: selectedStation.opsManagerName,
          approverDesignation: rule.l1Designation,
          status: 'Pending',
          remarks: '',
          submittedAt: todayIso,
          actionedAt: '',
          ageingHours: 0,
          escalationLevel: 0,
        },
      ];

      const initialStage: RequisitionStage = 'L1_OPS';
      const due = new Date();
      due.setDate(due.getDate() + (orgConfig.tatConfig.hrLetterTatWorkingDays || 2));

      const payload: Omit<ManpowerRequisition, 'createdAt' | 'updatedAt'> = {
        requestId,
        companyCode: 'NIKKOU',
        vertical: selectedStation.vertical,
        stationCode: selectedStation.code,
        department,
        designation,
        employmentCategory: category,
        manpowerWeight: getManpowerWeight(category),
        proposedMonthlyCtc: Number(proposedMonthlyCtc) || 0,
        joiningDate,
        requestType,
        replacementForEmployeeId:
          requestType === 'Replacement' ? replacementForEmployeeId : '',
        replacementForName:
          requestType === 'Replacement' ? outgoingEmployee?.fullName || '' : '',
        overlapDays: requestType === 'Replacement' ? overlapDays : 0,
        overlapCtcCost,
        candidateName: candidateName.trim().slice(0, 120),
        candidateEmail: candidateEmail.trim().slice(0, 160),
        candidateMobile: candidateMobile.trim().slice(0, 20),
        candidatePan: candidatePan.trim().toUpperCase().slice(0, 20),
        candidateAadhaarLast4: candidateAadhaarLast4.replace(/\D/g, '').slice(-4),
        candidateBankLast4: candidateBankLast4.replace(/\D/g, '').slice(-4),
        duplicateFlag: duplicateCheck.duplicateFlag,
        duplicateReason: duplicateCheck.duplicateReason.slice(0, 240),
        budgetValidation,
        manpowerExceptionStatus: budgetValidation.manpowerWithinLimit
          ? 'Not Required'
          : 'Pending',
        ctcExceptionStatus: budgetValidation.ctcWithinLimit
          ? 'Not Required'
          : 'Pending',
        currentStage: initialStage,
        approvalHistory: initialHistory,
        letterDetails: {
          letterType,
          releasedAt: '',
          releasedBy: '',
          version: 0,
          dueAt: due.toISOString().slice(0, 10),
          tatBreached: false,
          candidateAcceptedAt: '',
          candidateSignedName: '',
          documentsVerified: false,
          communicationLog: [],
        },
        joiningDetails: {
          stationConfirmedAt: '',
          stationConfirmedBy: '',
          hrVerifiedAt: '',
          hrVerifiedBy: '',
          actualJoiningDate: '',
          generatedEmployeeId: '',
          stationRemark: 'On Schedule',
        },
        notes: notes.trim().slice(0, 500),
        createdByUid: currentUser.uid,
        createdByName: currentUser.displayName,
      };

      await onSubmit(payload);
      onClose();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to submit request.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Add New Employee / Manpower Requisition
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Single-entry form with automatic Manpower &amp; CTC Budget Validation and Duplicate Check
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-6">
          {formError && (
            <div className="p-3 rounded-lg border border-red-200 bg-red-50 text-xs text-red-800">
              {formError}
            </div>
          )}

          {/* Section 1: Station & Position */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Station &amp; Vertical
              </label>
              <select
                value={stationCode}
                onChange={(e) => setStationCode(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900"
              >
                {orgConfig.stations.map((s) => (
                  <option key={s.code} value={s.code}>
                    {s.code} · {s.vertical} ({s.name})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Department
              </label>
              <select
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900"
              >
                {(orgConfig.tatConfig.departments || ['Last Mile Operations', 'Fleet & Delivery', 'Darkstore Fulfillment']).map(
                  (d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  )
                )}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Designation
              </label>
              <select
                value={designation}
                onChange={(e) => setDesignation(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900"
              >
                {(orgConfig.tatConfig.designations || ['Delivery Associate', 'Station Supervisor']).map(
                  (d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  )
                )}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Employment Category (FT=1 / PT=0.5)
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as EmploymentCategory)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900"
              >
                <option value="FT">FT — Full-Time On-Roll (1.0 headcount)</option>
                <option value="PT">PT — Part-Time On-Roll (0.5 headcount)</option>
                <option value="MG">MG — Minimum Guarantee (1.0 headcount)</option>
                <option value="CT">CT — Fixed-Term Contract (1.0 headcount)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Proposed Monthly CTC (INR)
              </label>
              <input
                type="number"
                min={5000}
                max={2000000}
                value={proposedMonthlyCtc}
                onChange={(e) => setProposedMonthlyCtc(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg text-slate-900"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Proposed Joining Date
              </label>
              <input
                type="date"
                value={joiningDate}
                onChange={(e) => setJoiningDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg text-slate-900"
                required
              />
            </div>
          </div>

          {/* Section 2: New Addition vs Replacement */}
          <div className="pt-4 border-t border-slate-200 grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Requisition Type
              </label>
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                {(['New Addition', 'Replacement'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setRequestType(t)}
                    className={`flex-1 px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      requestType === t
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>

            {requestType === 'Replacement' && (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Outgoing Employee (Replacement Link)
                  </label>
                  <select
                    value={replacementForEmployeeId}
                    onChange={(e) => setReplacementForEmployeeId(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900"
                  >
                    <option value="">Select outgoing employee...</option>
                    {stationEmployees.map((emp) => (
                      <option key={emp.employeeId} value={emp.employeeId}>
                        {emp.employeeId} · {emp.fullName} ({formatInr(emp.monthlyCtc)})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Handover Overlap Days (Est. {formatInr(overlapCtcCost)})
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={60}
                    value={overlapDays}
                    onChange={(e) => setOverlapDays(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg text-slate-900"
                  />
                </div>
              </>
            )}
          </div>

          {/* Live Budget Validation Engine Box */}
          {budgetValidation && (
            <div className="border border-slate-200 rounded-lg p-4 bg-slate-50 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-900">
                  Automatic Budget Validation Engine
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                    budgetValidation.decisionMatrix === 'Normal Approval'
                      ? 'text-green-700'
                      : 'text-red-700'
                  }`}
                >
                  {budgetValidation.decisionMatrix === 'Normal Approval' ? (
                    <CheckCircle2 className="w-4 h-4" />
                  ) : (
                    <ShieldAlert className="w-4 h-4" />
                  )}
                  Decision: {budgetValidation.decisionMatrix}
                </span>
              </div>

              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                <div className="bg-white border border-slate-200 rounded-lg p-2.5">
                  <p className="text-slate-500">Manpower Approved</p>
                  <p className="font-mono font-semibold text-slate-900 mt-0.5 tabular-nums">
                    {formatManpower(budgetValidation.approvedManpower)}
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-lg p-2.5">
                  <p className="text-slate-500">Manpower After Hire</p>
                  <p
                    className={`font-mono font-semibold mt-0.5 tabular-nums ${
                      budgetValidation.manpowerWithinLimit ? 'text-green-700' : 'text-red-700'
                    }`}
                  >
                    {formatManpower(budgetValidation.proposedManpowerAfter)}{' '}
                    {budgetValidation.manpowerWithinLimit ? '(Within)' : '(Exceeds)'}
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-lg p-2.5">
                  <p className="text-slate-500">Approved Monthly CTC</p>
                  <p className="font-mono font-semibold text-slate-900 mt-0.5 tabular-nums">
                    {formatInr(budgetValidation.approvedCtc)}
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-lg p-2.5">
                  <p className="text-slate-500">Revised CTC After Hire</p>
                  <p
                    className={`font-mono font-semibold mt-0.5 tabular-nums ${
                      budgetValidation.ctcWithinLimit ? 'text-green-700' : 'text-red-700'
                    }`}
                  >
                    {formatInr(budgetValidation.proposedCtcAfter)}{' '}
                    {budgetValidation.ctcWithinLimit
                      ? '(Within)'
                      : `(+${formatInr(budgetValidation.excessCtc)} Excess)`}
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Section 3: Candidate & KYC */}
          <div className="pt-4 border-t border-slate-200 space-y-4">
            <h3 className="text-xs font-semibold text-slate-900">
              Candidate Details &amp; Duplicate Detection Check
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Full Name
                </label>
                <input
                  type="text"
                  value={candidateName}
                  onChange={(e) => setCandidateName(e.target.value)}
                  placeholder="Candidate full name"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg text-slate-900"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Personal Email
                </label>
                <input
                  type="email"
                  value={candidateEmail}
                  onChange={(e) => setCandidateEmail(e.target.value)}
                  placeholder="candidate@email.com"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg text-slate-900"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Mobile Number
                </label>
                <input
                  type="text"
                  value={candidateMobile}
                  onChange={(e) => setCandidateMobile(e.target.value)}
                  placeholder="9876543210"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg text-slate-900"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  PAN Number
                </label>
                <input
                  type="text"
                  value={candidatePan}
                  onChange={(e) => setCandidatePan(e.target.value)}
                  placeholder="ABCDE1234F"
                  className="w-full px-3 py-2 text-sm font-mono uppercase border border-slate-300 rounded-lg text-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Aadhaar Last 4 Digits
                </label>
                <input
                  type="text"
                  maxLength={4}
                  value={candidateAadhaarLast4}
                  onChange={(e) => setCandidateAadhaarLast4(e.target.value)}
                  placeholder="4490"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg text-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Bank Account Last 4 Digits
                </label>
                <input
                  type="text"
                  maxLength={4}
                  value={candidateBankLast4}
                  onChange={(e) => setCandidateBankLast4(e.target.value)}
                  placeholder="8821"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg text-slate-900"
                />
              </div>
            </div>

            {duplicateCheck.duplicateFlag && (
              <div className="p-3 rounded-lg border border-amber-300 bg-amber-50 flex items-start gap-2.5 text-xs text-amber-900">
                <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <div>
                  <span className="font-semibold">Duplicate KYC Flagged for HR Review: </span>
                  {duplicateCheck.duplicateReason}
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Justification / Operational Notes
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Shift requirement, hub volume justification, or supporting notes..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg text-slate-900"
              />
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg cursor-pointer whitespace-nowrap"
            >
              {submitting ? 'Submitting...' : 'Submit for Budget & Approval Routing'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
