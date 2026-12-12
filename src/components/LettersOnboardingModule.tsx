import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileSignature,
  FileText,
  Mail,
  Printer,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import {
  formatInr,
  generateEmployeeId,
  getDaysUntil,
  getManpowerWeight,
  getStageLabel,
  maskAadhaarFromLast4,
  maskBankFromLast4,
  maskMobile,
  maskPan,
} from '../lib/hrmsEngine.ts';
import type {
  ContractRecord,
  EmployeeRecord,
  ExitRevocation,
  JoiningRemarkStatus,
  ManpowerRequisition,
  OrgConfig,
  UserProfile,
} from '../types/hrms.ts';

interface LettersOnboardingModuleProps {
  mode: 'letters' | 'onboarding';
  orgConfig: OrgConfig;
  requisitions: ManpowerRequisition[];
  employees: EmployeeRecord[];
  currentUser: UserProfile;
  onUpdateRequisition: (
    requestId: string,
    updates: Partial<ManpowerRequisition>,
    auditSummary: string
  ) => Promise<void>;
  onActivateEmployee: (
    req: ManpowerRequisition,
    emp: Omit<EmployeeRecord, 'createdAt' | 'updatedAt'>,
    contract?: Omit<ContractRecord, 'createdAt' | 'updatedAt'>
  ) => Promise<void>;
  onInitiateRevocation: (
    req: ManpowerRequisition,
    exitDoc: Omit<ExitRevocation, 'createdAt' | 'updatedAt'>
  ) => Promise<void>;
}

const PACK_DOCUMENTS = [
  { id: 'offer', name: 'Offer / MG / Contract Letter', requirement: 'Mandatory (Signature)' },
  { id: 'induction', name: 'Induction Letter', requirement: 'Mandatory' },
  { id: 'attendance', name: 'Attendance & Leave Policy', requirement: 'Mandatory' },
  { id: 'rules', name: 'Company Rules & Regulations', requirement: 'Mandatory' },
  { id: 'coc', name: 'Code of Conduct', requirement: 'Mandatory' },
  { id: 'other', name: 'Other Station Information', requirement: 'Optional' },
];

export function LettersOnboardingModule({
  mode,
  orgConfig,
  requisitions,
  employees,
  currentUser,
  onUpdateRequisition,
  onActivateEmployee,
  onInitiateRevocation,
}: LettersOnboardingModuleProps) {
  const relevantReqs = useMemo(() => {
    if (mode === 'letters') {
      return requisitions.filter((r) =>
        [
          'LETTER_PENDING',
          'CANDIDATE_ACCEPTANCE',
          'JOINING_CONFIRMATION',
          'ID_READY',
          'ACTIVATED',
        ].includes(r.currentStage)
      );
    }
    return requisitions.filter((r) =>
      ['CANDIDATE_ACCEPTANCE', 'JOINING_CONFIRMATION', 'ID_READY', 'ACTIVATED'].includes(
        r.currentStage
      )
    );
  }, [mode, requisitions]);

  const [selectedId, setSelectedId] = useState('');
  const activeReq = useMemo(
    () => relevantReqs.find((r) => r.requestId === selectedId) || relevantReqs[0] || null,
    [relevantReqs, selectedId]
  );

  const [selectedDocs, setSelectedDocs] = useState<string[]>([
    'offer',
    'induction',
    'attendance',
    'rules',
    'coc',
    'other',
  ]);
  const [ackMap, setAckMap] = useState<Record<string, boolean>>({});
  const [signedName, setSignedName] = useState('');
  const [consentChecked, setConsentChecked] = useState(false);
  const [actualDoj, setActualDoj] = useState(() => new Date().toISOString().slice(0, 10));
  const [joiningRemark, setJoiningRemark] = useState<JoiningRemarkStatus>('On Schedule');
  const [revisedDate, setRevisedDate] = useState('');
  const [busy, setBusy] = useState(false);
  const [showLetterPreview, setShowLetterPreview] = useState(false);

  const toggleDocInPack = (docId: string) => {
    setSelectedDocs((prev) =>
      prev.includes(docId) ? prev.filter((d) => d !== docId) : [...prev, docId]
    );
  };

  const handleReleaseDocumentPack = async () => {
    if (!activeReq) return;
    setBusy(true);
    try {
      const todayIso = new Date().toISOString().slice(0, 10);
      const token = `NKL-${activeReq.requestId}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
      const existingLogs = activeReq.letterDetails.communicationLog || [];
      await onUpdateRequisition(
        activeReq.requestId,
        {
          currentStage: 'CANDIDATE_ACCEPTANCE',
          letterDetails: {
            ...activeReq.letterDetails,
            releasedAt: todayIso,
            releasedBy: currentUser.displayName,
            version: (activeReq.letterDetails.version || 0) + 1,
            portalLinkToken: token,
            selectedPackDocs: selectedDocs,
            acknowledgedDocs: {},
            communicationLog: [
              ...existingLogs,
              {
                id: `COMM-${Date.now()}`,
                timestamp: new Date().toISOString().slice(0, 16).replace('T', ' '),
                channel: 'Email',
                subject: `${activeReq.letterDetails.letterType} + Induction & Policy Pack`,
                recipient: activeReq.candidateEmail,
                status: 'Sent',
              },
            ],
          },
        },
        `Released ${activeReq.letterDetails.letterType} v${
          (activeReq.letterDetails.version || 0) + 1
        } & Induction Pack to ${activeReq.candidateEmail}`
      );
    } finally {
      setBusy(false);
    }
  };

  const mandatoryDocIds = PACK_DOCUMENTS.filter((d) => d.requirement.startsWith('Mandatory')).map(
    (d) => d.id
  );
  const effectiveAckMap = activeReq?.letterDetails.acknowledgedDocs || ackMap;
  const acknowledgedCount = PACK_DOCUMENTS.filter((d) => effectiveAckMap[d.id] || ackMap[d.id]).length;
  const allMandatoryAcknowledged = mandatoryDocIds.every(
    (id) => effectiveAckMap[id] || ackMap[id]
  );

  const handleCandidateAccept = async () => {
    if (!activeReq || !signedName.trim() || !consentChecked || !allMandatoryAcknowledged) return;
    setBusy(true);
    try {
      const todayIso = new Date().toISOString().slice(0, 10);
      const mergedAck: Record<string, boolean> = {};
      for (const d of PACK_DOCUMENTS) {
        mergedAck[d.id] = Boolean(ackMap[d.id] || effectiveAckMap[d.id]);
      }
      const existingLogs = activeReq.letterDetails.communicationLog || [];
      await onUpdateRequisition(
        activeReq.requestId,
        {
          currentStage: 'JOINING_CONFIRMATION',
          letterDetails: {
            ...activeReq.letterDetails,
            candidateAcceptedAt: todayIso,
            candidateSignedName: signedName.trim(),
            documentsVerified: true,
            acknowledgedDocs: mergedAck,
            communicationLog: [
              ...existingLogs,
              {
                id: `COMM-${Date.now()}`,
                timestamp: new Date().toISOString().slice(0, 16).replace('T', ' '),
                channel: 'Candidate Portal',
                subject: 'Digital Signature & Mandatory Policy Acknowledgement Completed',
                recipient: activeReq.candidateEmail,
                status: 'Signed',
              },
            ],
          },
        },
        `Candidate ${signedName.trim()} digitally signed ${activeReq.letterDetails.letterType} (${activeReq.requestId})`
      );
      setSignedName('');
      setConsentChecked(false);
    } finally {
      setBusy(false);
    }
  };

  const handleStationJoiningRemark = async () => {
    if (!activeReq) return;
    if (joiningRemark === 'Not joining') {
      setBusy(true);
      try {
        const exitCode = `EXIT-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 899)}`;
        await onInitiateRevocation(activeReq, {
          exitCode,
          companyCode: 'NIKKOU',
          type: 'Non-Joining Revocation',
          employeeId: '',
          requestId: activeReq.requestId,
          personName: activeReq.candidateName,
          vertical: activeReq.vertical,
          stationCode: activeReq.stationCode,
          lastWorkingDate: activeReq.joiningDate,
          reason: `Station Manager reported Not Joining on ${new Date().toISOString().slice(0, 10)}.`,
          clearanceStatus: 'Initiated',
          clearanceChecklist: {
            itAssets: true,
            stationHandover: true,
            financeRecovery: true,
            hrSignoff: false,
          },
          budgetReleased: false,
          createdByUid: currentUser.uid,
        });
      } finally {
        setBusy(false);
      }
      return;
    }

    setBusy(true);
    try {
      await onUpdateRequisition(
        activeReq.requestId,
        {
          joiningDetails: {
            ...activeReq.joiningDetails,
            stationRemark: joiningRemark,
            revisedJoiningDate: revisedDate || activeReq.joiningDate,
            extensionApproved: joiningRemark !== 'On Schedule',
          },
        },
        `Updated joining remark (${joiningRemark}) for ${activeReq.requestId}`
      );
    } finally {
      setBusy(false);
    }
  };

  const handleStationConfirmJoining = async () => {
    if (!activeReq) return;
    setBusy(true);
    try {
      const todayIso = new Date().toISOString().slice(0, 10);
      const hrAlreadyVerified = Boolean(activeReq.joiningDetails.hrVerifiedAt);
      await onUpdateRequisition(
        activeReq.requestId,
        {
          currentStage: hrAlreadyVerified ? 'ID_READY' : 'JOINING_CONFIRMATION',
          joiningDetails: {
            ...activeReq.joiningDetails,
            stationConfirmedAt: todayIso,
            stationConfirmedBy: currentUser.displayName,
            actualJoiningDate: actualDoj,
            stationRemark: 'On Schedule',
          },
        },
        `Station Manager confirmed actual joining (${actualDoj}) for ${activeReq.requestId}`
      );
    } finally {
      setBusy(false);
    }
  };

  const handleHrFinalVerifyAndGenerateId = async () => {
    if (!activeReq || !activeReq.joiningDetails.stationConfirmedAt) return;
    setBusy(true);
    try {
      const todayIso = new Date().toISOString().slice(0, 10);
      const newEmpId = generateEmployeeId(activeReq.employmentCategory, employees);
      const joining = activeReq.joiningDetails.actualJoiningDate || activeReq.joiningDate;
      const probDate = new Date(joining);
      probDate.setMonth(probDate.getMonth() + 3);

      const newEmployee: Omit<EmployeeRecord, 'createdAt' | 'updatedAt'> = {
        employeeId: newEmpId,
        requestId: activeReq.requestId,
        companyCode: 'NIKKOU',
        fullName: activeReq.candidateName,
        email: activeReq.candidateEmail,
        mobileMasked: maskMobile(activeReq.candidateMobile),
        panMasked: maskPan(activeReq.candidatePan),
        aadhaarMasked: maskAadhaarFromLast4(activeReq.candidateAadhaarLast4),
        bankMasked: maskBankFromLast4(activeReq.candidateBankLast4),
        vertical: activeReq.vertical,
        stationCode: activeReq.stationCode,
        department: activeReq.department,
        designation: activeReq.designation,
        employmentCategory: activeReq.employmentCategory,
        manpowerWeight: getManpowerWeight(activeReq.employmentCategory),
        monthlyCtc: activeReq.proposedMonthlyCtc,
        joiningDate: joining,
        probationEndDate:
          activeReq.employmentCategory === 'FT' || activeReq.employmentCategory === 'PT'
            ? probDate.toISOString().slice(0, 10)
            : '',
        probationStatus:
          activeReq.employmentCategory === 'FT' || activeReq.employmentCategory === 'PT'
            ? 'In Probation'
            : 'Not Applicable',
        lifecycleStatus: 'Active',
        greytHrSyncStatus: 'Pending Sync',
        greytHrLastSyncedAt: todayIso,
        createdByUid: currentUser.uid,
      };

      let newContract: Omit<ContractRecord, 'createdAt' | 'updatedAt'> | undefined;
      if (activeReq.employmentCategory === 'MG' || activeReq.employmentCategory === 'CT') {
        const lwd = new Date(joining);
        lwd.setMonth(lwd.getMonth() + 6);
        newContract = {
          contractCode: `CON-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 899)}`,
          companyCode: 'NIKKOU',
          employeeId: newEmpId,
          employeeName: activeReq.candidateName,
          vertical: activeReq.vertical,
          stationCode: activeReq.stationCode,
          category: activeReq.employmentCategory,
          startDate: joining,
          lwdDate: lwd.toISOString().slice(0, 10),
          monthlyCtc: activeReq.proposedMonthlyCtc,
          renewalStatus: 'Active',
          extensionHistory: [],
          createdByUid: currentUser.uid,
        };
      }

      await onActivateEmployee(activeReq, newEmployee, newContract);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-lg font-semibold text-slate-900">
            {mode === 'letters'
              ? 'HR Letter & One-Click Induction Pack Management'
              : 'Candidate Onboarding Portal & Employee ID Generation'}
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            {mode === 'letters'
              ? '2-working-day HR letter release SLA with automatic Offer / MG / Contract pack dispatch & communication tracking'
              : 'Employee IDs (NK / MG / CT) generate strictly after Candidate Acceptance, Actual Joining Confirmation, and Final HR Verification'}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Queue */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700">
            Active Pipeline ({relevantReqs.length})
          </div>
          {relevantReqs.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No records in this stage yet. Approve a requisition first.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 max-h-[640px] overflow-y-auto">
              {relevantReqs.map((req) => (
                <button
                  key={req.requestId}
                  type="button"
                  onClick={() => setSelectedId(req.requestId)}
                  className={`w-full p-4 text-left cursor-pointer transition-colors ${
                    activeReq?.requestId === req.requestId ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono font-semibold text-blue-700">{req.requestId}</span>
                    <span className="font-mono text-slate-500">{req.employmentCategory}</span>
                  </div>
                  <p className="text-sm font-medium text-slate-900 mt-1">{req.candidateName}</p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {req.stationCode} · {req.vertical} · DOJ {req.joiningDate}
                  </p>
                  <p className="text-[11px] font-medium text-slate-700 mt-1.5">
                    {getStageLabel(req.currentStage)}
                  </p>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Workspace */}
        <div className="lg:col-span-8">
          {!activeReq ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-xs text-slate-500">
              Select a candidate from the left list to manage letters, onboarding acceptance, or joining confirmation.
            </div>
          ) : (
            <div className="space-y-6">
              {/* Letters & Induction Pack Card */}
              {(mode === 'letters' || activeReq.currentStage === 'LETTER_PENDING') && (
                <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="font-mono text-xs text-slate-500">
                        {activeReq.requestId} · {activeReq.letterDetails.letterType}
                      </p>
                      <h2 className="font-display text-base font-semibold text-slate-900 mt-0.5">
                        One-Click Document Pack — {activeReq.candidateName}
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Target Release SLA: {activeReq.letterDetails.dueAt} (2 Working Days) · Recipient: {activeReq.candidateEmail}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowLetterPreview(!showLetterPreview)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      {showLetterPreview ? 'Hide Letter Preview' : 'Preview Auto-Filled Letter'}
                    </button>
                  </div>

                  {showLetterPreview && (
                    <div className="border border-slate-300 rounded-lg p-6 bg-slate-50 space-y-3 text-xs text-slate-800">
                      <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                        <div>
                          <p className="font-display font-bold text-sm text-slate-900">
                            NIKKOU CORPORATION LIMITED
                          </p>
                          <p className="text-slate-500">{activeReq.letterDetails.letterType}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => window.print()}
                          className="inline-flex items-center gap-1 text-blue-700 hover:underline cursor-pointer"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          Print / Save PDF
                        </button>
                      </div>
                      <p>
                        Dear <strong>{activeReq.candidateName}</strong>,
                      </p>
                      <p className="leading-relaxed">
                        We are pleased to offer you engagement with Nikkou Corporation Limited as{' '}
                        <strong>{activeReq.designation}</strong> ({activeReq.employmentCategory}) assigned to{' '}
                        <strong>{activeReq.stationCode}</strong> ({activeReq.vertical}) effective{' '}
                        <strong>{activeReq.joiningDate}</strong> at an approved Monthly CTC of{' '}
                        <strong className="font-mono">{formatInr(activeReq.proposedMonthlyCtc)}</strong>.
                      </p>
                      <p className="text-slate-600">
                        Enclosed Pack: Induction Letter, Attendance &amp; Leave Policy, Company Rules &amp; Regulations, and Code of Conduct.
                      </p>
                    </div>
                  )}

                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-slate-900">
                      Select Documents Included in Candidate Release Pack
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {PACK_DOCUMENTS.map((docItem) => (
                        <label
                          key={docItem.id}
                          className="flex items-center justify-between p-2.5 border border-slate-200 rounded-lg text-xs cursor-pointer hover:bg-slate-50"
                        >
                          <span className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={selectedDocs.includes(docItem.id)}
                              onChange={() => toggleDocInPack(docItem.id)}
                            />
                            <span className="font-medium text-slate-800">{docItem.name}</span>
                          </span>
                          <span className="text-[11px] text-slate-500">{docItem.requirement}</span>
                        </label>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200">
                    <div className="text-xs text-slate-600">
                      {activeReq.letterDetails.releasedAt
                        ? `Released v${activeReq.letterDetails.version} on ${activeReq.letterDetails.releasedAt} · Token ${activeReq.letterDetails.portalLinkToken || 'Active'}`
                        : 'Pending initial release by HR'}
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleReleaseDocumentPack}
                      className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer"
                    >
                      <Mail className="w-3.5 h-3.5" />
                      {activeReq.letterDetails.releasedAt
                        ? 'Re-Release Updated Pack'
                        : 'Release to Candidate'}
                    </button>
                  </div>

                  {/* Communication History */}
                  {(activeReq.letterDetails.communicationLog || []).length > 0 && (
                    <div className="pt-3 border-t border-slate-200 space-y-2">
                      <p className="text-xs font-semibold text-slate-900">Communication History</p>
                      <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg text-xs">
                        {(activeReq.letterDetails.communicationLog || []).map((c) => (
                          <div key={c.id} className="px-3 py-2 flex items-center justify-between gap-2">
                            <div>
                              <span className="font-medium text-slate-900">{c.subject}</span>
                              <span className="text-slate-500"> · {c.channel} → {c.recipient}</span>
                            </div>
                            <span className="font-mono text-[11px] text-slate-600">
                              {c.status} · {c.timestamp}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Candidate Digital Acceptance Portal */}
              {activeReq.currentStage === 'CANDIDATE_ACCEPTANCE' && (
                <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <p className="text-xs font-medium text-blue-700">
                        Portal 3 · Candidate Digital Acceptance
                      </p>
                      <h2 className="font-display text-lg font-semibold text-slate-900 mt-0.5">
                        Welcome, {activeReq.candidateName} — Complete Your Nikkou Onboarding
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Please review and acknowledge mandatory policies before signing your {activeReq.letterDetails.letterType}.
                      </p>
                    </div>
                    <span className="font-mono text-xs font-semibold text-slate-900 tabular-nums">
                      {acknowledgedCount}/{PACK_DOCUMENTS.length} acknowledged
                    </span>
                  </div>

                  <div className="border border-slate-200 rounded-lg divide-y divide-slate-100 text-xs">
                    {PACK_DOCUMENTS.map((d) => {
                      const checked = Boolean(ackMap[d.id] || effectiveAckMap[d.id]);
                      return (
                        <label
                          key={d.id}
                          className="px-4 py-3 flex items-center justify-between gap-3 cursor-pointer hover:bg-slate-50"
                        >
                          <div className="flex items-center gap-3">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) =>
                                setAckMap((prev) => ({ ...prev, [d.id]: e.target.checked }))
                              }
                            />
                            <div>
                              <p className="font-medium text-slate-900">{d.name}</p>
                              <p className="text-[11px] text-slate-500">{d.requirement}</p>
                            </div>
                          </div>
                          <span className={checked ? 'text-green-700 font-medium' : 'text-amber-700'}>
                            {checked ? 'Acknowledged' : 'Pending'}
                          </span>
                        </label>
                      );
                    })}
                  </div>

                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-3">
                    <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={consentChecked}
                        onChange={(e) => setConsentChecked(e.target.checked)}
                        className="mt-0.5"
                      />
                      <span>
                        “I confirm that I have reviewed the {activeReq.letterDetails.letterType} and agree to its terms, subject to Nikkou Corporation Limited verification.”
                      </span>
                    </label>

                    <div className="flex flex-col sm:flex-row gap-3">
                      <input
                        type="text"
                        value={signedName}
                        onChange={(e) => setSignedName(e.target.value)}
                        placeholder={`Type full legal signature (${activeReq.candidateName})`}
                        className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white text-slate-900"
                      />
                      <button
                        type="button"
                        disabled={
                          busy ||
                          !allMandatoryAcknowledged ||
                          !consentChecked ||
                          !signedName.trim()
                        }
                        onClick={handleCandidateAccept}
                        className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-white bg-green-700 hover:bg-green-800 disabled:opacity-50 rounded-lg cursor-pointer whitespace-nowrap"
                      >
                        <FileSignature className="w-4 h-4" />
                        Sign &amp; Complete Onboarding
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Joining Confirmation & Critical Employee ID Gate */}
              {(activeReq.currentStage === 'JOINING_CONFIRMATION' ||
                activeReq.currentStage === 'ID_READY' ||
                activeReq.currentStage === 'ACTIVATED') && (
                <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <h2 className="font-display text-base font-semibold text-slate-900">
                        Joining Confirmation &amp; Automatic Employee ID Gate
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Critical Rule: Employee ID ({activeReq.employmentCategory === 'MG' ? 'MG' : activeReq.employmentCategory === 'CT' ? 'CT' : 'NK'}) is generated strictly after Station Manager joining confirmation and Final HR verification.
                      </p>
                    </div>
                    {activeReq.joiningDetails.generatedEmployeeId && (
                      <span className="font-mono text-sm font-semibold text-green-700">
                        ID: {activeReq.joiningDetails.generatedEmployeeId}
                      </span>
                    )}
                  </div>

                  {getDaysUntil(activeReq.joiningDate) < 0 &&
                    !activeReq.joiningDetails.stationConfirmedAt && (
                      <div className="p-3 rounded-lg border border-amber-300 bg-amber-50 flex items-start gap-2.5 text-xs text-amber-900">
                        <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                        <span>
                          Joining date ({activeReq.joiningDate}) has passed. Update Station Manager joining status below or initiate Non-Joining Revocation (vacancy is released ONLY after final HR approval of revocation).
                        </span>
                      </div>
                    )}

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* Step 1: Station Manager Confirmation or Delay Remark */}
                    <div className="border border-slate-200 rounded-lg p-4 space-y-3">
                      <p className="text-xs font-semibold text-slate-900">
                        Step 1: Station Manager Physical Joining
                      </p>
                      {activeReq.joiningDetails.stationConfirmedAt ? (
                        <div className="text-xs text-green-700 flex items-center gap-1.5">
                          <CheckCircle2 className="w-4 h-4" />
                          Confirmed on {activeReq.joiningDetails.actualJoiningDate} by{' '}
                          {activeReq.joiningDetails.stationConfirmedBy}
                        </div>
                      ) : (
                        <>
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className="block text-[11px] text-slate-500 mb-1">
                                Actual Joining Date
                              </label>
                              <input
                                type="date"
                                value={actualDoj}
                                onChange={(e) => setActualDoj(e.target.value)}
                                className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] text-slate-500 mb-1">
                                Station Status Update
                              </label>
                              <select
                                value={joiningRemark}
                                onChange={(e) =>
                                  setJoiningRemark(e.target.value as JoiningRemarkStatus)
                                }
                                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                              >
                                <option value="On Schedule">On Schedule</option>
                                <option value="Joining tomorrow">Joining tomorrow</option>
                                <option value="After two days">After two days</option>
                                <option value="Delayed">Delayed</option>
                                <option value="Not joining">Not joining (Initiate Revocation)</option>
                              </select>
                            </div>
                          </div>

                          {joiningRemark !== 'On Schedule' && joiningRemark !== 'Not joining' && (
                            <input
                              type="date"
                              value={revisedDate}
                              onChange={(e) => setRevisedDate(e.target.value)}
                              className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                            />
                          )}

                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={handleStationConfirmJoining}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer"
                            >
                              <UserCheck className="w-3.5 h-3.5" />
                              Confirm Actual Joining
                            </button>
                            {joiningRemark !== 'On Schedule' && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={handleStationJoiningRemark}
                                className={`px-3 py-1.5 text-xs font-medium rounded-lg cursor-pointer ${
                                  joiningRemark === 'Not joining'
                                    ? 'text-white bg-red-700 hover:bg-red-800'
                                    : 'text-slate-700 border border-slate-300 hover:bg-slate-50'
                                }`}
                              >
                                {joiningRemark === 'Not joining'
                                  ? 'Initiate Revocation'
                                  : 'Save Extension Remark'}
                              </button>
                            )}
                          </div>
                        </>
                      )}
                    </div>

                    {/* Step 2: Final HR Verification & ID Generation */}
                    <div className="border border-slate-200 rounded-lg p-4 space-y-3">
                      <p className="text-xs font-semibold text-slate-900">
                        Step 2: Final HR Verification &amp; Employee ID Creation
                      </p>
                      {activeReq.currentStage === 'ACTIVATED' ? (
                        <div className="text-xs text-green-700 space-y-1">
                          <div className="flex items-center gap-1.5 font-medium">
                            <ShieldCheck className="w-4 h-4" />
                            Activated as {activeReq.joiningDetails.generatedEmployeeId}
                          </div>
                          <p className="text-slate-600">
                            Verified by {activeReq.joiningDetails.hrVerifiedBy} on{' '}
                            {activeReq.joiningDetails.hrVerifiedAt}
                          </p>
                        </div>
                      ) : (
                        <>
                          <p className="text-xs text-slate-600">
                            {activeReq.joiningDetails.stationConfirmedAt
                              ? 'Physical joining confirmed. Verify signed docs & generate Employee ID.'
                              : 'Locked until Station Manager confirms actual joining.'}
                          </p>
                          <button
                            type="button"
                            disabled={busy || !activeReq.joiningDetails.stationConfirmedAt}
                            onClick={handleHrFinalVerifyAndGenerateId}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-green-700 hover:bg-green-800 disabled:opacity-40 rounded-lg cursor-pointer"
                          >
                            <ShieldCheck className="w-3.5 h-3.5" />
                            Verify &amp; Generate Employee ID
                          </button>
                        </>
                      )}
                    </div>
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
