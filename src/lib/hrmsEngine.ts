import type {
  ActionAlertItem,
  ApprovalMatrixRule,
  BudgetValidationResult,
  ContractRecord,
  DecisionMatrixOutcome,
  EmployeeRecord,
  EmploymentCategory,
  ManpowerRequisition,
  OrgConfig,
  RequisitionStage,
  StationMaster,
} from '../types/hrms.ts';

export const IN_FLIGHT_STAGES: RequisitionStage[] = [
  'L1_OPS',
  'L2_REGIONAL',
  'L3_EXCEPTION',
  'HR_VERIFICATION',
  'LETTER_PENDING',
  'CANDIDATE_ACCEPTANCE',
  'JOINING_CONFIRMATION',
  'ID_READY',
];

export function getManpowerWeight(category: EmploymentCategory): number {
  return category === 'PT' ? 0.5 : 1.0;
}

export function formatInr(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(Math.round(amount));
}

export function formatManpower(val: number): string {
  return Number.isInteger(val) ? val.toFixed(0) : val.toFixed(1);
}

export function maskPan(pan: string): string {
  const clean = pan.trim().toUpperCase();
  if (clean.length < 4) return 'XXXX-XXXX';
  return `XXXXXX${clean.slice(-4)}`;
}

export function maskMobile(mobile: string): string {
  const digits = mobile.replace(/\D/g, '');
  if (digits.length < 4) return 'XXXXXX0000';
  return `XXXXXX${digits.slice(-4)}`;
}

export function maskAadhaarFromLast4(last4: string): string {
  const clean = last4.replace(/\D/g, '').slice(-4).padStart(4, '0');
  return `XXXX-XXXX-${clean}`;
}

export function maskBankFromLast4(last4: string): string {
  const clean = last4.replace(/\D/g, '').slice(-4).padStart(4, '0');
  return `XXXX-XXXX-${clean}`;
}

export function computeStationUtilization(
  station: StationMaster,
  employees: EmployeeRecord[],
  requisitions: ManpowerRequisition[],
  excludeRequestId?: string
) {
  const activeEmployees = employees.filter(
    (e) =>
      e.stationCode === station.code &&
      (e.lifecycleStatus === 'Active' || e.lifecycleStatus === 'Notice Period')
  );

  const inFlightReqs = requisitions.filter(
    (r) =>
      r.stationCode === station.code &&
      r.requestId !== excludeRequestId &&
      IN_FLIGHT_STAGES.includes(r.currentStage)
  );

  const existingManpower = activeEmployees.reduce((sum, e) => sum + e.manpowerWeight, 0);
  const proposedManpower = inFlightReqs.reduce((sum, r) => sum + r.manpowerWeight, 0);
  const totalCommittedManpower = existingManpower + proposedManpower;
  const availableManpower = station.approvedManpower - totalCommittedManpower;

  const existingCtc = activeEmployees.reduce((sum, e) => sum + e.monthlyCtc, 0);
  const proposedCtc = inFlightReqs.reduce((sum, r) => sum + r.proposedMonthlyCtc, 0);
  const totalCommittedCtc = existingCtc + proposedCtc;
  const availableCtc = station.approvedMonthlyCtc - totalCommittedCtc;

  const ftCount = activeEmployees.filter((e) => e.employmentCategory === 'FT').length;
  const ptCount = activeEmployees.filter((e) => e.employmentCategory === 'PT').length;
  const mgCount = activeEmployees.filter((e) => e.employmentCategory === 'MG').length;
  const ctCount = activeEmployees.filter((e) => e.employmentCategory === 'CT').length;

  return {
    activeEmployeesCount: activeEmployees.length,
    ftCount,
    ptCount,
    mgCount,
    ctCount,
    existingManpower,
    proposedManpower,
    totalCommittedManpower,
    availableManpower,
    existingCtc,
    proposedCtc,
    totalCommittedCtc,
    availableCtc,
    inFlightCount: inFlightReqs.length,
  };
}

/**
 * Independent Manpower & CTC Budget Validation Engine.
 * Evaluates manpower (FT=1, PT=0.5) and monthly CTC independently before approval routing.
 */
export function validateBudgetForRequisition(params: {
  station: StationMaster;
  employees: EmployeeRecord[];
  requisitions: ManpowerRequisition[];
  category: EmploymentCategory;
  proposedMonthlyCtc: number;
  requestType: 'New Addition' | 'Replacement';
  replacementForEmployeeId?: string;
  overlapDays?: number;
  excludeRequestId?: string;
}): BudgetValidationResult {
  const {
    station,
    employees,
    requisitions,
    category,
    proposedMonthlyCtc,
    requestType,
    replacementForEmployeeId,
    overlapDays = 0,
    excludeRequestId,
  } = params;

  const util = computeStationUtilization(station, employees, requisitions, excludeRequestId);
  const newWeight = getManpowerWeight(category);

  // If replacement has 0 overlap days and outgoing employee is linked, net change considers outgoing release
  let outgoingWeightOffset = 0;
  let outgoingCtcOffset = 0;
  if (requestType === 'Replacement' && replacementForEmployeeId && overlapDays === 0) {
    const outgoing = employees.find((e) => e.employeeId === replacementForEmployeeId);
    if (outgoing && outgoing.stationCode === station.code) {
      outgoingWeightOffset = outgoing.manpowerWeight;
      outgoingCtcOffset = outgoing.monthlyCtc;
    }
  }

  const existingManpower = util.totalCommittedManpower - outgoingWeightOffset;
  const proposedManpowerAfter = existingManpower + newWeight;
  const manpowerWithinLimit = proposedManpowerAfter <= station.approvedManpower;

  const existingCtc = util.totalCommittedCtc - outgoingCtcOffset;
  const proposedCtcAfter = existingCtc + proposedMonthlyCtc;
  const ctcWithinLimit = proposedCtcAfter <= station.approvedMonthlyCtc;

  let decisionMatrix: DecisionMatrixOutcome = 'Normal Approval';
  if (!manpowerWithinLimit && !ctcWithinLimit) {
    decisionMatrix = 'Both Additional Approvals';
  } else if (!manpowerWithinLimit) {
    decisionMatrix = 'Additional Manpower Approval';
  } else if (!ctcWithinLimit) {
    decisionMatrix = 'Additional CTC Approval';
  }

  return {
    manpowerWithinLimit,
    ctcWithinLimit,
    decisionMatrix,
    existingManpower,
    proposedManpowerAfter,
    approvedManpower: station.approvedManpower,
    availableManpower: station.approvedManpower - proposedManpowerAfter,
    existingCtc,
    proposedCtcAfter,
    approvedCtc: station.approvedMonthlyCtc,
    availableCtc: station.approvedMonthlyCtc - proposedCtcAfter,
    excessCtc: Math.max(0, proposedCtcAfter - station.approvedMonthlyCtc),
  };
}

export function resolveApprovalRule(
  orgConfig: OrgConfig,
  vertical: string,
  category: EmploymentCategory
): ApprovalMatrixRule {
  const exact = orgConfig.approvalMatrix.find(
    (r) => r.vertical === vertical && r.category === category
  );
  if (exact) return exact;
  const byVertical = orgConfig.approvalMatrix.find(
    (r) => r.vertical === vertical && r.category === 'ALL'
  );
  if (byVertical) return byVertical;
  const fallback = orgConfig.approvalMatrix.find((r) => r.vertical === 'ALL');
  return (
    fallback || {
      id: 'DEFAULT',
      vertical: 'ALL',
      category: 'ALL',
      ctcThreshold: 35000,
      l1Designation: 'Operations Manager',
      l2Designation: 'Regional Manager',
      l3ExceptionDesignation: 'Management / Business Head',
      finalHrDesignation: 'HR Manager / HR Head',
      requiresL2: true,
    }
  );
}

export function detectDuplicates(
  candidatePan: string,
  candidateMobile: string,
  candidateAadhaarLast4: string,
  candidateBankLast4: string,
  employees: EmployeeRecord[],
  requisitions: ManpowerRequisition[],
  excludeReqId?: string
): { duplicateFlag: boolean; duplicateReason: string } {
  const panClean = candidatePan.trim().toUpperCase();
  const mobClean = candidateMobile.replace(/\D/g, '').slice(-10);
  const aadhaarClean = candidateAadhaarLast4.replace(/\D/g, '').slice(-4);
  const bankClean = candidateBankLast4.replace(/\D/g, '').slice(-4);

  const reasons: string[] = [];

  for (const emp of employees) {
    if (emp.lifecycleStatus === 'Exited' || emp.lifecycleStatus === 'Revoked') continue;
    if (panClean.length >= 4 && emp.panMasked.endsWith(panClean.slice(-4))) {
      reasons.push(`PAN suffix matches active employee ${emp.employeeId} (${emp.fullName})`);
    }
    if (mobClean.length >= 4 && emp.mobileMasked.endsWith(mobClean.slice(-4))) {
      reasons.push(`Mobile matches active employee ${emp.employeeId} (${emp.fullName})`);
    }
    if (aadhaarClean.length === 4 && emp.aadhaarMasked.endsWith(aadhaarClean)) {
      reasons.push(`Aadhaar last-4 matches active employee ${emp.employeeId}`);
    }
    if (bankClean.length === 4 && emp.bankMasked.endsWith(bankClean)) {
      reasons.push(`Bank account last-4 matches active employee ${emp.employeeId}`);
    }
  }

  for (const req of requisitions) {
    if (req.requestId === excludeReqId) continue;
    if (['REJECTED', 'REVOKED', 'ACTIVATED'].includes(req.currentStage)) continue;
    if (panClean.length >= 6 && req.candidatePan.trim().toUpperCase() === panClean) {
      reasons.push(`PAN matches open requisition ${req.requestId}`);
    }
    if (mobClean.length >= 10 && req.candidateMobile.replace(/\D/g, '').endsWith(mobClean)) {
      reasons.push(`Mobile matches open requisition ${req.requestId}`);
    }
  }

  return {
    duplicateFlag: reasons.length > 0,
    duplicateReason: reasons.slice(0, 2).join('; '),
  };
}

/**
 * Critical Business Rule:
 * Employee ID (NK / MG / CT) is generated ONLY after BOTH actual joining confirmation
 * by Station Manager AND final HR document verification.
 */
export function generateEmployeeId(
  category: EmploymentCategory,
  existingEmployees: EmployeeRecord[]
): string {
  const prefix = category === 'MG' ? 'MG' : category === 'CT' ? 'CT' : 'NK';
  const year = new Date().getFullYear();
  const samePrefixCount = existingEmployees.filter((e) =>
    e.employeeId.startsWith(`${prefix}-${year}-`)
  ).length;
  const seq = String(samePrefixCount + 101).padStart(4, '0');
  return `${prefix}-${year}-${seq}`;
}

export function getDaysUntil(isoDate: string): number {
  if (!isoDate) return 999;
  const target = new Date(isoDate);
  const now = new Date();
  const diffMs = target.getTime() - now.getTime();
  return Math.ceil(diffMs / (1000 * 60 * 60 * 24));
}

export function getContractAlertBucket(lwdDate: string): '3-day' | '7-day' | '15-day' | '30-day' | 'Overdue' | 'Healthy' {
  const days = getDaysUntil(lwdDate);
  if (days < 0) return 'Overdue';
  if (days <= 3) return '3-day';
  if (days <= 7) return '7-day';
  if (days <= 15) return '15-day';
  if (days <= 30) return '30-day';
  return 'Healthy';
}

export function getStageLabel(stage: RequisitionStage): string {
  const labels: Record<RequisitionStage, string> = {
    L1_OPS: 'L1 Operations Approval',
    L2_REGIONAL: 'L2 Regional / Vertical Approval',
    L3_EXCEPTION: 'L3 Additional Budget Exception',
    HR_VERIFICATION: 'Final HR Verification',
    LETTER_PENDING: 'HR Letter Pending Release',
    CANDIDATE_ACCEPTANCE: 'Candidate Acceptance Pending',
    JOINING_CONFIRMATION: 'Station Joining Confirmation',
    ID_READY: 'Ready for Employee ID Generation',
    ACTIVATED: 'Activated in Employee Master',
    REJECTED: 'Rejected',
    SENT_BACK: 'Sent Back to Requester',
    REVOKED: 'Non-Joining Revoked',
  };
  return labels[stage];
}

export function buildActionCentreAlerts(
  requisitions: ManpowerRequisition[],
  employees: EmployeeRecord[],
  contracts: ContractRecord[],
  orgConfig: OrgConfig | null
): ActionAlertItem[] {
  const alerts: ActionAlertItem[] = [];
  const approvalTat = orgConfig?.tatConfig.approvalTatHours ?? 24;

  for (const req of requisitions) {
    if (req.currentStage === 'L3_EXCEPTION') {
      alerts.push({
        id: `EXC-${req.requestId}`,
        severity: 'Critical',
        category: 'Budget Exception',
        title: `${req.budgetValidation.decisionMatrix} required for ${req.candidateName}`,
        entityId: req.requestId,
        stationCode: req.stationCode,
        vertical: req.vertical,
        ownerRole: 'Management / Finance',
        dueDate: req.joiningDate,
        ageingLabel: `${req.approvalHistory[req.approvalHistory.length - 1]?.ageingHours ?? 18}h pending`,
        escalationLevel: 2,
        targetModule: 'approvals',
      });
    }

    if (['L1_OPS', 'L2_REGIONAL', 'HR_VERIFICATION'].includes(req.currentStage)) {
      const pendingItem = req.approvalHistory.find((h) => h.status === 'Pending');
      if (pendingItem && pendingItem.ageingHours >= approvalTat) {
        alerts.push({
          id: `TAT-APP-${req.requestId}`,
          severity: 'Warning',
          category: 'Approval Ageing',
          title: `Approval TAT breached (${pendingItem.ageingHours}h) at ${pendingItem.level}`,
          entityId: req.requestId,
          stationCode: req.stationCode,
          vertical: req.vertical,
          ownerRole: pendingItem.approverDesignation,
          dueDate: req.joiningDate,
          ageingLabel: `${pendingItem.ageingHours}h / ${approvalTat}h TAT`,
          escalationLevel: pendingItem.escalationLevel + 1,
          targetModule: 'approvals',
        });
      }
    }

    if (req.currentStage === 'LETTER_PENDING') {
      alerts.push({
        id: `LTR-${req.requestId}`,
        severity: req.letterDetails.tatBreached ? 'Critical' : 'Warning',
        category: 'HR Letter TAT',
        title: `2-Working-Day Letter Release: ${req.candidateName} (${req.letterDetails.letterType})`,
        entityId: req.requestId,
        stationCode: req.stationCode,
        vertical: req.vertical,
        ownerRole: 'HR Executive',
        dueDate: req.letterDetails.dueAt || req.joiningDate,
        ageingLabel: req.letterDetails.tatBreached ? 'TAT Breached' : 'Due within 2 working days',
        escalationLevel: req.letterDetails.tatBreached ? 2 : 1,
        targetModule: 'letters',
      });
    }

    if (req.currentStage === 'JOINING_CONFIRMATION' && getDaysUntil(req.joiningDate) <= 0) {
      alerts.push({
        id: `JOIN-${req.requestId}`,
        severity: 'Critical',
        category: 'Joining Overdue',
        title: `Joining confirmation overdue for ${req.candidateName} (DOJ ${req.joiningDate})`,
        entityId: req.requestId,
        stationCode: req.stationCode,
        vertical: req.vertical,
        ownerRole: 'Station Manager / HR',
        dueDate: req.joiningDate,
        ageingLabel: `${Math.abs(getDaysUntil(req.joiningDate))}d overdue`,
        escalationLevel: 2,
        targetModule: 'onboarding',
      });
    }
  }

  for (const c of contracts) {
    if (c.renewalStatus === 'Closed') continue;
    const bucket = getContractAlertBucket(c.lwdDate);
    if (bucket !== 'Healthy') {
      alerts.push({
        id: `LWD-${c.contractCode}`,
        severity: bucket === 'Overdue' || bucket === '3-day' || bucket === '7-day' ? 'Critical' : 'Warning',
        category: 'Contract LWD',
        title: `Contract LWD ${bucket} alert for ${c.employeeName} (${c.employeeId})`,
        entityId: c.contractCode,
        stationCode: c.stationCode,
        vertical: c.vertical,
        ownerRole: 'HR Manager / Operations',
        dueDate: c.lwdDate,
        ageingLabel: `${getDaysUntil(c.lwdDate)}d left`,
        escalationLevel: bucket === '3-day' || bucket === 'Overdue' ? 2 : 1,
        targetModule: 'contracts',
      });
    }
  }

  for (const emp of employees) {
    if (emp.lifecycleStatus !== 'Active') continue;
    if (emp.probationStatus === 'In Probation' && getDaysUntil(emp.probationEndDate) <= 15) {
      alerts.push({
        id: `PROB-${emp.employeeId}`,
        severity: 'Info',
        category: 'Probation Due',
        title: `Probation completion review due for ${emp.fullName} (${emp.employeeId})`,
        entityId: emp.employeeId,
        stationCode: emp.stationCode,
        vertical: emp.vertical,
        ownerRole: 'HR Manager',
        dueDate: emp.probationEndDate,
        ageingLabel: `${getDaysUntil(emp.probationEndDate)}d to end`,
        escalationLevel: 0,
        targetModule: 'employees',
      });
    }
    if (emp.greytHrSyncStatus === 'Sync Exception') {
      alerts.push({
        id: `GSYNC-${emp.employeeId}`,
        severity: 'Critical',
        category: 'GreytHR Sync',
        title: `GreytHR reconciliation exception for ${emp.employeeId} (${emp.fullName})`,
        entityId: emp.employeeId,
        stationCode: emp.stationCode,
        vertical: emp.vertical,
        ownerRole: 'System Admin / HR',
        dueDate: emp.joiningDate,
        ageingLabel: 'Sync Failed',
        escalationLevel: 1,
        targetModule: 'employees',
      });
    }
  }

  return alerts;
}
