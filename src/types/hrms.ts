export const VERTICALS = [
  'EDSP',
  'DSP',
  'AMXL',
  'PRIME',
  'DARKSTORE',
  'SELLER FLEX',
  'MIDDLE MILE',
  'HO',
] as const;

export type Vertical = (typeof VERTICALS)[number];

export const EMPLOYMENT_CATEGORIES = ['FT', 'PT', 'MG', 'CT'] as const;
export type EmploymentCategory = (typeof EMPLOYMENT_CATEGORIES)[number];

export const USER_ROLES = [
  'Management',
  'HR Head',
  'HR Manager',
  'HR Executive',
  'Operations Manager',
  'Regional Manager',
  'Station Manager',
  'Finance',
  'System Admin',
  'Employee',
] as const;

export type UserRole = (typeof USER_ROLES)[number];

export type PortalPerspective =
  | 'Management'
  | 'HR Head'
  | 'HR Manager'
  | 'HR Executive'
  | 'Operations Manager'
  | 'Regional Manager'
  | 'Station Manager'
  | 'Finance'
  | 'System Admin'
  | 'Candidate Portal'
  | 'Employee Self-Service';

export type NavModuleId =
  | 'dashboard'
  | 'manpower'
  | 'budgets'
  | 'approvals'
  | 'letters'
  | 'onboarding'
  | 'employees'
  | 'contracts'
  | 'exits'
  | 'action-centre'
  | 'reports'
  | 'ess'
  | 'admin';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  assignedVerticals: string[];
  assignedStations: string[];
  status: 'Active' | 'Inactive';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface VerticalMaster {
  code: Vertical;
  name: string;
  businessHead: string;
}

export interface StationMaster {
  code: string;
  name: string;
  vertical: Vertical;
  region: string;
  managerName: string;
  opsManagerName: string;
  regionalManagerName: string;
  approvedManpower: number;
  approvedMonthlyCtc: number;
  budgetVersion: string;
  effectiveDate: string;
}

export interface ApprovalMatrixRule {
  id: string;
  vertical: Vertical | 'ALL';
  category: EmploymentCategory | 'ALL';
  ctcThreshold: number;
  l1Designation: string;
  l2Designation: string;
  l3ExceptionDesignation: string;
  finalHrDesignation: string;
  requiresL2: boolean;
}

export interface SalaryStructureTemplate {
  id: string;
  name: string;
  category: EmploymentCategory;
  basicPct: number;
  hraPct: number;
  specialAllowancePct: number;
  employerPfPct: number;
}

export interface HolidayItem {
  date: string;
  name: string;
  region: string;
}

export interface LetterTemplateItem {
  id: string;
  name: string;
  category: EmploymentCategory | 'ALL';
  requiresSignature: boolean;
  mandatoryAck: boolean;
  summary: string;
}

export interface TatConfig {
  approvalTatHours: number;
  hrLetterTatWorkingDays: number;
  contractAlertDays: number[];
  departments?: string[];
  designations?: string[];
  holidays?: HolidayItem[];
  salaryStructures?: SalaryStructureTemplate[];
  letterTemplates?: LetterTemplateItem[];
}

export interface OrgConfig {
  companyCode: string;
  companyName: string;
  verticals: VerticalMaster[];
  stations: StationMaster[];
  approvalMatrix: ApprovalMatrixRule[];
  tatConfig: TatConfig;
  updatedByUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type DecisionMatrixOutcome =
  | 'Normal Approval'
  | 'Additional Manpower Approval'
  | 'Additional CTC Approval'
  | 'Both Additional Approvals';

export interface BudgetValidationResult {
  manpowerWithinLimit: boolean;
  ctcWithinLimit: boolean;
  decisionMatrix: DecisionMatrixOutcome;
  existingManpower: number;
  proposedManpowerAfter: number;
  approvedManpower: number;
  availableManpower: number;
  existingCtc: number;
  proposedCtcAfter: number;
  approvedCtc: number;
  availableCtc: number;
  excessCtc: number;
}

export type ExceptionStatus = 'Not Required' | 'Pending' | 'Approved' | 'Rejected';

export type RequisitionStage =
  | 'L1_OPS'
  | 'L2_REGIONAL'
  | 'L3_EXCEPTION'
  | 'HR_VERIFICATION'
  | 'LETTER_PENDING'
  | 'CANDIDATE_ACCEPTANCE'
  | 'JOINING_CONFIRMATION'
  | 'ID_READY'
  | 'ACTIVATED'
  | 'REJECTED'
  | 'SENT_BACK'
  | 'REVOKED';

export interface ApprovalHistoryItem {
  level: string;
  approverName: string;
  approverDesignation: string;
  status: 'Pending' | 'Approved' | 'Rejected' | 'Sent Back';
  remarks: string;
  submittedAt: string;
  actionedAt: string;
  ageingHours: number;
  escalationLevel: number;
}

export interface CommunicationLogItem {
  id: string;
  timestamp: string;
  channel: 'Email' | 'Candidate Portal' | 'System Alert';
  subject: string;
  recipient: string;
  status: 'Sent' | 'Opened' | 'Signed' | 'Revoked';
}

export interface LetterDetails {
  letterType: 'Offer Letter' | 'MG Engagement Letter' | 'Fixed-Term Contract Letter';
  releasedAt: string;
  releasedBy: string;
  version: number;
  dueAt: string;
  tatBreached: boolean;
  candidateAcceptedAt: string;
  candidateSignedName: string;
  documentsVerified: boolean;
  portalLinkToken?: string;
  selectedPackDocs?: string[];
  acknowledgedDocs?: Record<string, boolean>;
  communicationLog?: CommunicationLogItem[];
}

export type JoiningRemarkStatus =
  | 'On Schedule'
  | 'Joining tomorrow'
  | 'After two days'
  | 'Delayed'
  | 'Not joining';

export interface JoiningDetails {
  stationConfirmedAt: string;
  stationConfirmedBy: string;
  hrVerifiedAt: string;
  hrVerifiedBy: string;
  actualJoiningDate: string;
  generatedEmployeeId: string;
  stationRemark?: JoiningRemarkStatus;
  revisedJoiningDate?: string;
  extensionApproved?: boolean;
}

export interface ManpowerRequisition {
  requestId: string;
  companyCode: string;
  vertical: Vertical;
  stationCode: string;
  department: string;
  designation: string;
  employmentCategory: EmploymentCategory;
  manpowerWeight: number;
  proposedMonthlyCtc: number;
  joiningDate: string;
  requestType: 'New Addition' | 'Replacement';
  replacementForEmployeeId: string;
  replacementForName: string;
  overlapDays: number;
  overlapCtcCost: number;
  candidateName: string;
  candidateEmail: string;
  candidateMobile: string;
  candidatePan: string;
  candidateAadhaarLast4: string;
  candidateBankLast4: string;
  duplicateFlag: boolean;
  duplicateReason: string;
  budgetValidation: BudgetValidationResult;
  manpowerExceptionStatus: ExceptionStatus;
  ctcExceptionStatus: ExceptionStatus;
  currentStage: RequisitionStage;
  approvalHistory: ApprovalHistoryItem[];
  letterDetails: LetterDetails;
  joiningDetails: JoiningDetails;
  notes: string;
  createdByUid: string;
  createdByName: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface EmployeeRecord {
  employeeId: string;
  requestId: string;
  companyCode: string;
  fullName: string;
  email: string;
  mobileMasked: string;
  panMasked: string;
  aadhaarMasked: string;
  bankMasked: string;
  vertical: Vertical;
  stationCode: string;
  department: string;
  designation: string;
  employmentCategory: EmploymentCategory;
  manpowerWeight: number;
  monthlyCtc: number;
  joiningDate: string;
  probationEndDate: string;
  probationStatus: 'In Probation' | 'Confirmed' | 'Extended' | 'Not Applicable';
  lifecycleStatus: 'Active' | 'Notice Period' | 'Exited' | 'Revoked';
  greytHrSyncStatus: 'Synced' | 'Pending Sync' | 'Sync Exception';
  greytHrLastSyncedAt: string;
  createdByUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ContractExtensionItem {
  version: number;
  previousLwd: string;
  newLwd: string;
  revisedCtc: number;
  approvedBy: string;
  approvedAt: string;
  remarks: string;
}

export interface ContractRecord {
  contractCode: string;
  companyCode: string;
  employeeId: string;
  employeeName: string;
  vertical: Vertical;
  stationCode: string;
  category: 'MG' | 'CT';
  startDate: string;
  lwdDate: string;
  monthlyCtc: number;
  renewalStatus: 'Active' | 'Renewal Due' | 'Extension Requested' | 'Renewed' | 'Closed';
  extensionHistory: ContractExtensionItem[];
  createdByUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ClearanceChecklist {
  itAssets: boolean;
  stationHandover: boolean;
  financeRecovery: boolean;
  hrSignoff: boolean;
}

export interface ExitRevocation {
  exitCode: string;
  companyCode: string;
  type: 'Resignation' | 'Termination' | 'Contract Expiry' | 'Non-Joining Revocation';
  employeeId: string;
  requestId: string;
  personName: string;
  vertical: Vertical;
  stationCode: string;
  lastWorkingDate: string;
  reason: string;
  clearanceStatus: 'Initiated' | 'Clearance In Progress' | 'Completed' | 'Revoked';
  clearanceChecklist: ClearanceChecklist;
  budgetReleased: boolean;
  createdByUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AuditLogEntry {
  id?: string;
  companyCode: string;
  entityType: string;
  entityId: string;
  action: string;
  actorUid: string;
  actorName: string;
  actorRole: string;
  summary: string;
  createdAt?: unknown;
}

export interface ActionAlertItem {
  id: string;
  severity: 'Critical' | 'Warning' | 'Info';
  category:
    | 'Budget Exception'
    | 'Approval Ageing'
    | 'HR Letter TAT'
    | 'Joining Overdue'
    | 'Contract LWD'
    | 'Probation Due'
    | 'GreytHR Sync';
  title: string;
  entityId: string;
  stationCode: string;
  vertical: Vertical;
  ownerRole: string;
  dueDate: string;
  ageingLabel: string;
  escalationLevel: number;
  targetModule: NavModuleId;
}
