import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  CornerUpLeft,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import {
  formatInr,
  formatManpower,
  getStageLabel,
  resolveApprovalRule,
} from '../lib/hrmsEngine.ts';
import type {
  ApprovalHistoryItem,
  ExceptionStatus,
  ManpowerRequisition,
  OrgConfig,
  RequisitionStage,
  UserProfile,
} from '../types/hrms.ts';

interface ApprovalModuleProps {
  orgConfig: OrgConfig;
  requisitions: ManpowerRequisition[];
  currentUser: UserProfile;
  onActionApproval: (
    requestId: string,
    updates: Partial<ManpowerRequisition>,
    auditSummary: string
  ) => Promise<void>;
}

export function ApprovalModule({
  orgConfig,
  requisitions,
  currentUser,
  onActionApproval,
}: ApprovalModuleProps) {
  const [filterMode, setFilterMode] = useState<'pending' | 'all'>('pending');
  const [selectedId, setSelectedId] = useState<string>('');
  const [remarks, setRemarks] = useState('');
  const [processing, setProcessing] = useState(false);

  const visibleReqs = useMemo(() => {
    return requisitions.filter((r) => {
      if (filterMode === 'pending') {
        return ['L1_OPS', 'L2_REGIONAL', 'L3_EXCEPTION', 'HR_VERIFICATION'].includes(
          r.currentStage
        );
      }
      return true;
    });
  }, [requisitions, filterMode]);

  const activeReq = useMemo(
    () => visibleReqs.find((r) => r.requestId === selectedId) || visibleReqs[0] || null,
    [visibleReqs, selectedId]
  );

  const isMakerSameAsChecker =
    activeReq &&
    activeReq.currentStage === 'HR_VERIFICATION' &&
    activeReq.createdByUid === currentUser.uid &&
    !['Management', 'System Admin'].includes(currentUser.role);

  const handleDecision = async (
    decision: 'Approve' | 'Reject' | 'Send Back',
    exceptionTarget?: 'manpower' | 'ctc'
  ) => {
    if (!activeReq) return;
    if ((decision === 'Reject' || decision === 'Send Back') && !remarks.trim()) {
      return;
    }

    setProcessing(true);
    try {
      const todayIso = new Date().toISOString().slice(0, 10);
      const rule = resolveApprovalRule(
        orgConfig,
        activeReq.vertical,
        activeReq.employmentCategory
      );
      const station = orgConfig.stations.find((s) => s.code === activeReq.stationCode);

      const history = [...activeReq.approvalHistory];
      const pendingIdx = history.findIndex((h) => h.status === 'Pending');
      if (pendingIdx >= 0) {
        history[pendingIdx] = {
          ...history[pendingIdx],
          status:
            decision === 'Approve'
              ? 'Approved'
              : decision === 'Reject'
              ? 'Rejected'
              : 'Sent Back',
          approverName: currentUser.displayName,
          remarks: remarks.trim() || `${decision} recorded by ${currentUser.role}`,
          actionedAt: todayIso,
        };
      } else {
        history.push({
          level: getStageLabel(activeReq.currentStage),
          approverName: currentUser.displayName,
          approverDesignation: currentUser.role,
          status:
            decision === 'Approve'
              ? 'Approved'
              : decision === 'Reject'
              ? 'Rejected'
              : 'Sent Back',
          remarks: remarks.trim() || `${decision} recorded`,
          submittedAt: todayIso,
          actionedAt: todayIso,
          ageingHours: 0,
          escalationLevel: 0,
        });
      }

      let nextStage: RequisitionStage = activeReq.currentStage;
      let mpStatus: ExceptionStatus = activeReq.manpowerExceptionStatus;
      let ctcStatus: ExceptionStatus = activeReq.ctcExceptionStatus;

      if (decision === 'Reject') {
        nextStage = 'REJECTED';
        if (activeReq.currentStage === 'L3_EXCEPTION') {
          if (mpStatus === 'Pending') mpStatus = 'Rejected';
          if (ctcStatus === 'Pending') ctcStatus = 'Rejected';
        }
      } else if (decision === 'Send Back') {
        nextStage = 'SENT_BACK';
      } else {
        // Approval progression
        const needsException =
          mpStatus === 'Pending' || ctcStatus === 'Pending';

        if (activeReq.currentStage === 'L1_OPS') {
          if (rule.requiresL2 || activeReq.proposedMonthlyCtc >= rule.ctcThreshold) {
            nextStage = 'L2_REGIONAL';
            history.push({
              level: 'L2 Regional Manager',
              approverName: station?.regionalManagerName || rule.l2Designation,
              approverDesignation: rule.l2Designation,
              status: 'Pending',
              remarks: '',
              submittedAt: todayIso,
              actionedAt: '',
              ageingHours: 0,
              escalationLevel: 0,
            });
          } else if (needsException) {
            nextStage = 'L3_EXCEPTION';
            history.push({
              level: `L3 ${activeReq.budgetValidation.decisionMatrix}`,
              approverName: rule.l3ExceptionDesignation,
              approverDesignation: 'Management / Finance',
              status: 'Pending',
              remarks: '',
              submittedAt: todayIso,
              actionedAt: '',
              ageingHours: 0,
              escalationLevel: 0,
            });
          } else {
            nextStage = 'HR_VERIFICATION';
            history.push({
              level: 'Final HR Verification',
              approverName: rule.finalHrDesignation,
              approverDesignation: rule.finalHrDesignation,
              status: 'Pending',
              remarks: '',
              submittedAt: todayIso,
              actionedAt: '',
              ageingHours: 0,
              escalationLevel: 0,
            });
          }
        } else if (activeReq.currentStage === 'L2_REGIONAL') {
          if (needsException) {
            nextStage = 'L3_EXCEPTION';
            history.push({
              level: `L3 ${activeReq.budgetValidation.decisionMatrix}`,
              approverName: rule.l3ExceptionDesignation,
              approverDesignation: 'Management / Finance',
              status: 'Pending',
              remarks: '',
              submittedAt: todayIso,
              actionedAt: '',
              ageingHours: 0,
              escalationLevel: 0,
            });
          } else {
            nextStage = 'HR_VERIFICATION';
            history.push({
              level: 'Final HR Verification',
              approverName: rule.finalHrDesignation,
              approverDesignation: rule.finalHrDesignation,
              status: 'Pending',
              remarks: '',
              submittedAt: todayIso,
              actionedAt: '',
              ageingHours: 0,
              escalationLevel: 0,
            });
          }
        } else if (activeReq.currentStage === 'L3_EXCEPTION') {
          if (exceptionTarget === 'manpower') {
            mpStatus = 'Approved';
          } else if (exceptionTarget === 'ctc') {
            ctcStatus = 'Approved';
          } else {
            if (mpStatus === 'Pending') mpStatus = 'Approved';
            if (ctcStatus === 'Pending') ctcStatus = 'Approved';
          }

          // Only advance to Final HR Verification when BOTH exceptions are cleared
          if (mpStatus !== 'Pending' && ctcStatus !== 'Pending') {
            nextStage = 'HR_VERIFICATION';
            history.push({
              level: 'Final HR Verification',
              approverName: rule.finalHrDesignation,
              approverDesignation: rule.finalHrDesignation,
              status: 'Pending',
              remarks: '',
              submittedAt: todayIso,
              actionedAt: '',
              ageingHours: 0,
              escalationLevel: 0,
            });
          }
        } else if (activeReq.currentStage === 'HR_VERIFICATION') {
          // Enforce rule: Rejected excess requests cannot proceed to Final HR approval
          if (mpStatus === 'Rejected' || ctcStatus === 'Rejected') {
            return;
          }
          nextStage = 'LETTER_PENDING';
        }
      }

      const nextHistory: ApprovalHistoryItem[] = history.slice(0, 20);
      await onActionApproval(
        activeReq.requestId,
        {
          currentStage: nextStage,
          manpowerExceptionStatus: mpStatus,
          ctcExceptionStatus: ctcStatus,
          approvalHistory: nextHistory,
        },
        `${decision} (${activeReq.currentStage} → ${nextStage}) for ${activeReq.requestId}`
      );
      setRemarks('');
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-lg font-semibold text-slate-900">
            Multi-Level Approval &amp; Exception Engine
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            L1 Operations → L2 Regional/Business Head → L3 Independent Manpower &amp; CTC Exceptions → Final HR Verification
          </p>
        </div>
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
          <button
            type="button"
            onClick={() => setFilterMode('pending')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
              filterMode === 'pending' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            Pending Queue
          </button>
          <button
            type="button"
            onClick={() => setFilterMode('all')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
              filterMode === 'all' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            All Approval History
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Queue */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700">
            Requisitions ({visibleReqs.length})
          </div>
          {visibleReqs.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No requisitions currently awaiting approval.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 max-h-[620px] overflow-y-auto">
              {visibleReqs.map((req) => {
                const isSelected = activeReq?.requestId === req.requestId;
                return (
                  <button
                    key={req.requestId}
                    type="button"
                    onClick={() => setSelectedId(req.requestId)}
                    className={`w-full p-4 text-left transition-colors cursor-pointer ${
                      isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold text-blue-700">
                        {req.requestId}
                      </span>
                      <span className="text-[11px] font-medium text-slate-600">
                        {req.stationCode} · {req.vertical}
                      </span>
                    </div>
                    <p className="text-sm font-medium text-slate-900 mt-1">
                      {req.candidateName}
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {req.designation} · {req.employmentCategory} · {formatInr(req.proposedMonthlyCtc)}/mo
                    </p>
                    <div className="mt-2 flex items-center justify-between text-[11px]">
                      <span
                        className={
                          req.budgetValidation.decisionMatrix === 'Normal Approval'
                            ? 'text-green-700 font-medium'
                            : 'text-red-700 font-medium'
                        }
                      >
                        {req.budgetValidation.decisionMatrix}
                      </span>
                      <span className="text-slate-600">{getStageLabel(req.currentStage)}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Inspection & Action Panel */}
        <div className="lg:col-span-7">
          {!activeReq ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-xs text-slate-500">
              Select a requisition from the queue to inspect budget impact and record an approval decision.
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="font-mono text-xs text-slate-500">
                    {activeReq.requestId} · Requested by {activeReq.createdByName}
                  </p>
                  <h2 className="font-display text-lg font-semibold text-slate-900 mt-1">
                    {activeReq.candidateName} — {activeReq.designation}
                  </h2>
                  <p className="text-xs text-slate-600 mt-0.5">
                    {activeReq.stationCode} · {activeReq.vertical} · {activeReq.employmentCategory} (Weight{' '}
                    {formatManpower(activeReq.manpowerWeight)}) · DOJ {activeReq.joiningDate}
                  </p>
                </div>
                <span className="text-xs font-semibold text-blue-700">
                  {getStageLabel(activeReq.currentStage)}
                </span>
              </div>

              {/* Mandatory 9-Point Budget Validation Matrix */}
              <div className="border border-slate-200 rounded-lg p-4 bg-slate-50 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-slate-900">
                    Mandatory Pre-Approval Budget Validation
                  </h3>
                  <span
                    className={`inline-flex items-center gap-1 text-xs font-semibold ${
                      activeReq.budgetValidation.decisionMatrix === 'Normal Approval'
                        ? 'text-green-700'
                        : 'text-red-700'
                    }`}
                  >
                    {activeReq.budgetValidation.decisionMatrix === 'Normal Approval' ? (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    ) : (
                      <ShieldAlert className="w-3.5 h-3.5" />
                    )}
                    {activeReq.budgetValidation.decisionMatrix}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div>
                    <p className="text-slate-500">Approved Manpower</p>
                    <p className="font-mono font-semibold text-slate-900 tabular-nums">
                      {formatManpower(activeReq.budgetValidation.approvedManpower)}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Current Utilized</p>
                    <p className="font-mono font-semibold text-slate-900 tabular-nums">
                      {formatManpower(activeReq.budgetValidation.existingManpower)}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Proposed After Hire</p>
                    <p className="font-mono font-semibold text-slate-900 tabular-nums">
                      {formatManpower(activeReq.budgetValidation.proposedManpowerAfter)}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Manpower Balance</p>
                    <p
                      className={`font-mono font-semibold tabular-nums ${
                        activeReq.budgetValidation.manpowerWithinLimit
                          ? 'text-green-700'
                          : 'text-red-700'
                      }`}
                    >
                      {formatManpower(activeReq.budgetValidation.availableManpower)}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Approved Monthly CTC</p>
                    <p className="font-mono font-semibold text-slate-900 tabular-nums">
                      {formatInr(activeReq.budgetValidation.approvedCtc)}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Current CTC Utilized</p>
                    <p className="font-mono font-semibold text-slate-900 tabular-nums">
                      {formatInr(activeReq.budgetValidation.existingCtc)}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Proposed + Revised CTC</p>
                    <p className="font-mono font-semibold text-slate-900 tabular-nums">
                      {formatInr(activeReq.proposedMonthlyCtc)} →{' '}
                      {formatInr(activeReq.budgetValidation.proposedCtcAfter)}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Excess CTC</p>
                    <p
                      className={`font-mono font-semibold tabular-nums ${
                        activeReq.budgetValidation.excessCtc > 0
                          ? 'text-red-700'
                          : 'text-green-700'
                      }`}
                    >
                      {formatInr(activeReq.budgetValidation.excessCtc)}
                    </p>
                  </div>
                </div>

                {/* Separate Exception Recording Indicators */}
                {(activeReq.manpowerExceptionStatus !== 'Not Required' ||
                  activeReq.ctcExceptionStatus !== 'Not Required') && (
                  <div className="pt-2 border-t border-slate-200 flex flex-wrap gap-4 text-xs">
                    <span>
                      Additional Manpower Approval:{' '}
                      <strong className="text-slate-900">
                        {activeReq.manpowerExceptionStatus}
                      </strong>
                    </span>
                    <span>
                      Additional CTC Approval:{' '}
                      <strong className="text-slate-900">{activeReq.ctcExceptionStatus}</strong>
                    </span>
                  </div>
                )}
              </div>

              {/* Approval Trail */}
              <div className="space-y-2">
                <h3 className="text-xs font-semibold text-slate-900">
                  Approval &amp; Escalation Audit Trail
                </h3>
                <div className="border border-slate-200 rounded-lg divide-y divide-slate-100 text-xs">
                  {activeReq.approvalHistory.map((item, idx) => (
                    <div key={`${item.level}-${idx}`} className="p-3 flex items-start justify-between gap-3">
                      <div>
                        <p className="font-medium text-slate-900">
                          {item.level} · {item.approverName}
                        </p>
                        <p className="text-slate-500 mt-0.5">
                          {item.approverDesignation} · Submitted {item.submittedAt}
                          {item.actionedAt ? ` · Actioned ${item.actionedAt}` : ''}
                        </p>
                        {item.remarks && (
                          <p className="text-slate-700 mt-1">“{item.remarks}”</p>
                        )}
                      </div>
                      <span
                        className={`font-medium shrink-0 ${
                          item.status === 'Approved'
                            ? 'text-green-700'
                            : item.status === 'Rejected'
                            ? 'text-red-700'
                            : 'text-amber-700'
                        }`}
                      >
                        {item.status}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Action Controls */}
              {['L1_OPS', 'L2_REGIONAL', 'L3_EXCEPTION', 'HR_VERIFICATION'].includes(
                activeReq.currentStage
              ) && (
                <div className="pt-4 border-t border-slate-200 space-y-3">
                  {isMakerSameAsChecker && (
                    <div className="p-3 rounded-lg border border-amber-300 bg-amber-50 text-xs text-amber-900">
                      Maker-Checker Control: The person who entered this request cannot grant Final HR Approval.
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Approval / Exception Remarks (Required for Reject or Send Back)
                    </label>
                    <input
                      type="text"
                      value={remarks}
                      onChange={(e) => setRemarks(e.target.value)}
                      placeholder="Enter verification or budget exception remarks..."
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg text-slate-900"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    {activeReq.currentStage === 'L3_EXCEPTION' ? (
                      <>
                        {activeReq.manpowerExceptionStatus === 'Pending' && (
                          <button
                            type="button"
                            disabled={processing}
                            onClick={() => handleDecision('Approve', 'manpower')}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Approve Manpower Exception
                          </button>
                        )}
                        {activeReq.ctcExceptionStatus === 'Pending' && (
                          <button
                            type="button"
                            disabled={processing}
                            onClick={() => handleDecision('Approve', 'ctc')}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-green-700 hover:bg-green-800 rounded-lg cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Approve CTC Exception
                          </button>
                        )}
                      </>
                    ) : (
                      <button
                        type="button"
                        disabled={processing || Boolean(isMakerSameAsChecker)}
                        onClick={() => handleDecision('Approve')}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-green-700 hover:bg-green-800 disabled:opacity-50 rounded-lg cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {activeReq.currentStage === 'HR_VERIFICATION'
                          ? 'Grant Final HR Verification'
                          : 'Approve & Advance'}
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={processing || !remarks.trim()}
                      onClick={() => handleDecision('Send Back')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-300 hover:bg-amber-100 disabled:opacity-50 rounded-lg cursor-pointer"
                    >
                      <CornerUpLeft className="w-3.5 h-3.5" />
                      Send Back
                    </button>

                    <button
                      type="button"
                      disabled={processing || !remarks.trim()}
                      onClick={() => handleDecision('Reject')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-red-700 bg-red-50 border border-red-200 hover:bg-red-100 disabled:opacity-50 rounded-lg cursor-pointer"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      Reject Request
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
