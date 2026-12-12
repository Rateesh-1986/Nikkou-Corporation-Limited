import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { Building2, Database, LogOut, Plus, RefreshCw } from 'lucide-react';
import { ApprovalModule } from './components/ApprovalModule.tsx';
import { BudgetControlModule } from './components/BudgetControlModule.tsx';
import { DashboardModule } from './components/DashboardModule.tsx';
import { EmployeeLifecycleModule } from './components/EmployeeLifecycleModule.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { LettersOnboardingModule } from './components/LettersOnboardingModule.tsx';
import { ManpowerModule } from './components/ManpowerModule.tsx';
import { OperationsExtrasModule } from './components/OperationsExtrasModule.tsx';
import { RequisitionModal } from './components/RequisitionModal.tsx';
import { Sidebar } from './components/Sidebar.tsx';
import { SignInGate } from './components/SignInGate.tsx';
import {
  auth,
  prewarmPopupAuth,
  signInWithGooglePopup,
  testConnection,
} from './lib/firebase.ts';
import { buildActionCentreAlerts } from './lib/hrmsEngine.ts';
import {
  createContractRecord,
  createEmployeeRecord,
  createExitRevocation,
  createRequisition,
  ensureUserProfile,
  fetchWorkspaceData,
  initializeBaselineWorkspace,
  saveOrgConfig,
  updateContractFields,
  updateEmployeeFields,
  updateExitFields,
  updateRequisitionFields,
  updateUserRole,
  writeAuditLog,
} from './services/hrmsFirestore.ts';
import type {
  AuditLogEntry,
  ContractRecord,
  EmployeeRecord,
  ExitRevocation,
  ManpowerRequisition,
  NavModuleId,
  OrgConfig,
  PortalPerspective,
  StationMaster,
  UserProfile,
} from './types/hrms.ts';

const MODULE_TITLES: Record<NavModuleId, string> = {
  dashboard: 'Management Control Centre',
  manpower: 'Manpower & Requests',
  budgets: 'Budget & CTC Control',
  approvals: 'Approval Management',
  letters: 'Letters & Induction',
  onboarding: 'Candidate Onboarding & IDs',
  employees: 'Employee Master & GreytHR',
  contracts: 'Contract & LWD Tracking',
  exits: 'Exit & Non-Joining Revocation',
  'action-centre': 'HR Action Centre & TAT',
  reports: 'MIS & Reports',
  ess: 'Employee Self-Service',
  admin: 'Administration & Masters',
};

const PERSPECTIVES: PortalPerspective[] = [
  'Management',
  'HR Head',
  'HR Manager',
  'HR Executive',
  'Operations Manager',
  'Regional Manager',
  'Station Manager',
  'Finance',
  'System Admin',
  'Candidate Portal',
  'Employee Self-Service',
];

function HrmsWorkspace() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const [loadingData, setLoadingData] = useState(false);
  const [initialized, setInitialized] = useState(false);
  const [initializingSeed, setInitializingSeed] = useState(false);

  const [orgConfig, setOrgConfig] = useState<OrgConfig | null>(null);
  const [requisitions, setRequisitions] = useState<ManpowerRequisition[]>([]);
  const [employees, setEmployees] = useState<EmployeeRecord[]>([]);
  const [contracts, setContracts] = useState<ContractRecord[]>([]);
  const [exits, setExits] = useState<ExitRevocation[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);

  const [activeModule, setActiveModule] = useState<NavModuleId>('dashboard');
  const [perspective, setPerspective] = useState<PortalPerspective>('Management');
  const [showNewReqModal, setShowNewReqModal] = useState(false);

  const loadWorkspace = useCallback(async (profile: UserProfile) => {
    setLoadingData(true);
    try {
      const data = await fetchWorkspaceData(profile.role, profile.email);
      setInitialized(data.initialized);
      setOrgConfig(data.orgConfig);
      setRequisitions(data.requisitions);
      setEmployees(data.employees);
      setContracts(data.contracts);
      setExits(data.exits);
      setAuditLogs(data.auditLogs);
      setUsers(data.users);
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    void testConnection();
    void prewarmPopupAuth();
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (!user) {
        setUserProfile(null);
        setAuthReady(true);
        return;
      }
      try {
        const profile = await ensureUserProfile({
          uid: user.uid,
          email: user.email || '',
          displayName: user.displayName || user.email?.split('@')[0] || 'Nikkou User',
        });
        setUserProfile(profile);
        if (profile.role === 'Employee') {
          setPerspective('Employee Self-Service');
          setActiveModule('ess');
        } else {
          setPerspective(profile.role as PortalPerspective);
        }
        await loadWorkspace(profile);
      } catch (err) {
        setAuthError(
          err instanceof Error ? err.message : 'Failed to initialize authenticated profile.'
        );
      } finally {
        setAuthReady(true);
      }
    });
    return unsub;
  }, [loadWorkspace]);

  const handleSignIn = async () => {
    setAuthError(null);
    try {
      await signInWithGooglePopup();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Google Sign-In failed.');
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
  };

  const handleInitializeBaseline = async () => {
    if (!userProfile) return;
    setInitializingSeed(true);
    try {
      await initializeBaselineWorkspace(userProfile.uid, userProfile.displayName);
      await writeAuditLog({
        companyCode: 'NIKKOU',
        entityType: 'Workspace',
        entityId: 'NIKKOU-MASTER',
        action: 'WORKSPACE_INITIALIZED',
        actorUid: userProfile.uid,
        actorName: userProfile.displayName,
        actorRole: userProfile.role,
        summary: 'Initialized Nikkou Corporation baseline stations, budgets, and workflows.',
      });
      await loadWorkspace(userProfile);
    } finally {
      setInitializingSeed(false);
    }
  };

  const alerts = useMemo(
    () => buildActionCentreAlerts(requisitions, employees, contracts, orgConfig),
    [requisitions, employees, contracts, orgConfig]
  );

  const pendingApprovalCount = useMemo(
    () =>
      requisitions.filter((r) =>
        ['L1_OPS', 'L2_REGIONAL', 'L3_EXCEPTION', 'HR_VERIFICATION'].includes(r.currentStage)
      ).length,
    [requisitions]
  );

  const handlePerspectiveChange = (next: PortalPerspective) => {
    setPerspective(next);
    if (next === 'Candidate Portal') {
      setActiveModule('onboarding');
    } else if (next === 'Employee Self-Service') {
      setActiveModule('ess');
    } else if (next === 'Station Manager') {
      setActiveModule('manpower');
    } else {
      setActiveModule('dashboard');
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="text-xs font-medium text-slate-600">
          Connecting to Nikkou Smart HRMS...
        </div>
      </div>
    );
  }

  if (!firebaseUser || !userProfile) {
    return <SignInGate onSignIn={handleSignIn} errorMessage={authError} />;
  }

  return (
    <div className="min-h-screen bg-slate-50 flex">
      <Sidebar
        activeModule={activeModule}
        onSelectModule={setActiveModule}
        perspective={perspective}
        alertCount={alerts.length}
        pendingApprovalCount={pendingApprovalCount}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract: Breadcrumb | Role Switcher + Primary CTA | User */}
        <header className="h-14 bg-white border-b border-slate-200 px-6 flex items-center justify-between gap-6 shrink-0">
          <div className="flex items-center gap-2 text-xs text-slate-500 min-w-0">
            <span className="font-medium text-slate-900 whitespace-nowrap">Nikkou HRMS</span>
            <span aria-hidden="true">/</span>
            <span className="text-slate-700 truncate">{MODULE_TITLES[activeModule]}</span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {userProfile.role !== 'Employee' && (
              <select
                value={perspective}
                onChange={(e) =>
                  handlePerspectiveChange(e.target.value as PortalPerspective)
                }
                aria-label="Portal perspective"
                className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-800 hidden md:block"
              >
                {PERSPECTIVES.map((p) => (
                  <option key={p} value={p}>
                    Portal: {p}
                  </option>
                ))}
              </select>
            )}

            {orgConfig && (
              <button
                type="button"
                onClick={() => setShowNewReqModal(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Add New Employee
              </button>
            )}

            <button
              type="button"
              onClick={() => loadWorkspace(userProfile)}
              title="Refresh data"
              className="p-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${loadingData ? 'animate-spin' : ''}`} />
            </button>

            <div className="flex items-center gap-2 pl-2 border-l border-slate-200">
              <div className="text-right hidden sm:block">
                <p className="text-xs font-medium text-slate-900 leading-none">
                  {userProfile.displayName}
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5 leading-none">
                  {userProfile.role}
                </p>
              </div>
              <button
                type="button"
                onClick={handleSignOut}
                title="Sign out"
                className="p-2 text-slate-500 hover:text-red-700 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 p-6 max-w-[1440px] w-full mx-auto">
          {loadingData && !orgConfig && userProfile.role !== 'Employee' ? (
            <div className="space-y-4">
              <div className="h-24 bg-white border border-slate-200 rounded-xl animate-pulse" />
              <div className="grid grid-cols-4 gap-4">
                {[1, 2, 3, 4].map((n) => (
                  <div
                    key={n}
                    className="h-28 bg-white border border-slate-200 rounded-xl animate-pulse"
                  />
                ))}
              </div>
            </div>
          ) : (!initialized || !orgConfig) && userProfile.role !== 'Employee' ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 max-w-2xl mx-auto mt-8 text-center space-y-5">
              <div className="w-12 h-12 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center mx-auto">
                <Database className="w-6 h-6" />
              </div>
              <div className="space-y-2">
                <h1 className="font-display text-xl font-semibold text-slate-900">
                  Initialize Nikkou Corporation HRMS Workspace
                </h1>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Provision the centralized master data across all 8 business verticals (EDSP, DSP, AMXL, PRIME, DARKSTORE, SELLER FLEX, MIDDLE MILE, HO), station budgets, approval matrix, and sample lifecycle records to begin.
                </p>
              </div>
              <button
                type="button"
                disabled={initializingSeed}
                onClick={handleInitializeBaseline}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg cursor-pointer"
              >
                <Building2 className="w-4 h-4" />
                {initializingSeed
                  ? 'Provisioning Centralized Database...'
                  : 'Initialize Nikkou Baseline Data'}
              </button>
            </div>
          ) : !orgConfig && userProfile.role === 'Employee' ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 max-w-xl mx-auto mt-8 text-center space-y-3">
              <h1 className="font-display text-lg font-semibold text-slate-900">
                Employee Self-Service Access
              </h1>
              <p className="text-xs text-slate-600">
                Your account ({userProfile.email}) is registered with Employee role. Ask your System Admin to assign a Station / HR / Management role or view your personal employee records below.
              </p>
            </div>
          ) : (
            orgConfig && (
              <>
                {activeModule === 'dashboard' && (
                  <DashboardModule
                    orgConfig={orgConfig}
                    employees={employees}
                    requisitions={requisitions}
                    contracts={contracts}
                    exits={exits}
                    alerts={alerts}
                    perspective={perspective}
                    onNavigate={(mod) => setActiveModule(mod)}
                    onOpenNewRequest={() => setShowNewReqModal(true)}
                  />
                )}

                {activeModule === 'manpower' && (
                  <ManpowerModule
                    orgConfig={orgConfig}
                    requisitions={requisitions}
                    employees={employees}
                    onOpenNewRequest={() => setShowNewReqModal(true)}
                    onNavigate={(mod) => setActiveModule(mod)}
                  />
                )}

                {activeModule === 'budgets' && (
                  <BudgetControlModule
                    orgConfig={orgConfig}
                    employees={employees}
                    requisitions={requisitions}
                    currentUser={userProfile}
                    onUpdateStationBudget={async (updatedStations: StationMaster[], summary: string) => {
                      const nextConfig = { ...orgConfig, stations: updatedStations };
                      await saveOrgConfig(nextConfig, userProfile.uid);
                      await writeAuditLog({
                        companyCode: 'NIKKOU',
                        entityType: 'Budget',
                        entityId: 'STATION-BUDGETS',
                        action: 'BUDGET_REVISED',
                        actorUid: userProfile.uid,
                        actorName: userProfile.displayName,
                        actorRole: userProfile.role,
                        summary,
                      });
                      await loadWorkspace(userProfile);
                    }}
                  />
                )}

                {activeModule === 'approvals' && (
                  <ApprovalModule
                    orgConfig={orgConfig}
                    requisitions={requisitions}
                    currentUser={userProfile}
                    onActionApproval={async (requestId, updates, auditSummary) => {
                      await updateRequisitionFields(requestId, updates);
                      await writeAuditLog({
                        companyCode: 'NIKKOU',
                        entityType: 'Requisition',
                        entityId: requestId,
                        action: 'APPROVAL_DECISION',
                        actorUid: userProfile.uid,
                        actorName: userProfile.displayName,
                        actorRole: userProfile.role,
                        summary: auditSummary,
                      });
                      await loadWorkspace(userProfile);
                    }}
                  />
                )}

                {(activeModule === 'letters' || activeModule === 'onboarding') && (
                  <LettersOnboardingModule
                    mode={activeModule}
                    orgConfig={orgConfig}
                    requisitions={requisitions}
                    employees={employees}
                    currentUser={userProfile}
                    onUpdateRequisition={async (requestId, updates, auditSummary) => {
                      await updateRequisitionFields(requestId, updates);
                      await writeAuditLog({
                        companyCode: 'NIKKOU',
                        entityType: 'Requisition',
                        entityId: requestId,
                        action: 'ONBOARDING_UPDATE',
                        actorUid: userProfile.uid,
                        actorName: userProfile.displayName,
                        actorRole: userProfile.role,
                        summary: auditSummary,
                      });
                      await loadWorkspace(userProfile);
                    }}
                    onActivateEmployee={async (req, newEmp, newContract) => {
                      const todayIso = new Date().toISOString().slice(0, 10);
                      await createEmployeeRecord(newEmp);
                      if (newContract) {
                        await createContractRecord(newContract);
                      }
                      await updateRequisitionFields(req.requestId, {
                        currentStage: 'ACTIVATED',
                        joiningDetails: {
                          ...req.joiningDetails,
                          hrVerifiedAt: todayIso,
                          hrVerifiedBy: userProfile.displayName,
                          generatedEmployeeId: newEmp.employeeId,
                        },
                      });
                      await writeAuditLog({
                        companyCode: 'NIKKOU',
                        entityType: 'Employee',
                        entityId: newEmp.employeeId,
                        action: 'EMPLOYEE_ID_ACTIVATED',
                        actorUid: userProfile.uid,
                        actorName: userProfile.displayName,
                        actorRole: userProfile.role,
                        summary: `Generated Employee ID ${newEmp.employeeId} for ${newEmp.fullName} after joining confirmation and HR verification.`,
                      });
                      await loadWorkspace(userProfile);
                    }}
                    onInitiateRevocation={async (req, exitDoc) => {
                      await createExitRevocation(exitDoc);
                      await writeAuditLog({
                        companyCode: 'NIKKOU',
                        entityType: 'ExitRevocation',
                        entityId: exitDoc.exitCode,
                        action: 'REVOCATION_INITIATED',
                        actorUid: userProfile.uid,
                        actorName: userProfile.displayName,
                        actorRole: userProfile.role,
                        summary: `Initiated Non-Joining Revocation ${exitDoc.exitCode} for ${req.requestId}. Budget remains reserved until HR approval.`,
                      });
                      await loadWorkspace(userProfile);
                      setActiveModule('exits');
                    }}
                  />
                )}

                {(activeModule === 'employees' ||
                  activeModule === 'contracts' ||
                  activeModule === 'exits') && (
                  <EmployeeLifecycleModule
                    mode={activeModule}
                    orgConfig={orgConfig}
                    employees={employees}
                    contracts={contracts}
                    exits={exits}
                    currentUser={userProfile}
                    onUpdateEmployee={async (employeeId, updates, auditSummary) => {
                      await updateEmployeeFields(employeeId, updates);
                      await writeAuditLog({
                        companyCode: 'NIKKOU',
                        entityType: 'Employee',
                        entityId: employeeId,
                        action: 'LIFECYCLE_UPDATE',
                        actorUid: userProfile.uid,
                        actorName: userProfile.displayName,
                        actorRole: userProfile.role,
                        summary: auditSummary,
                      });
                      await loadWorkspace(userProfile);
                    }}
                    onUpdateContract={async (contractCode, updates, auditSummary) => {
                      await updateContractFields(contractCode, updates);
                      await writeAuditLog({
                        companyCode: 'NIKKOU',
                        entityType: 'Contract',
                        entityId: contractCode,
                        action: 'CONTRACT_EXTENDED',
                        actorUid: userProfile.uid,
                        actorName: userProfile.displayName,
                        actorRole: userProfile.role,
                        summary: auditSummary,
                      });
                      await loadWorkspace(userProfile);
                    }}
                    onCreateExit={async (exitDoc) => {
                      await createExitRevocation(exitDoc);
                      await writeAuditLog({
                        companyCode: 'NIKKOU',
                        entityType: 'ExitRevocation',
                        entityId: exitDoc.exitCode,
                        action: 'EXIT_INITIATED',
                        actorUid: userProfile.uid,
                        actorName: userProfile.displayName,
                        actorRole: userProfile.role,
                        summary: `Initiated ${exitDoc.type} for ${exitDoc.personName}`,
                      });
                      await loadWorkspace(userProfile);
                    }}
                    onUpdateExit={async (exitDoc, updates, auditSummary) => {
                      await updateExitFields(exitDoc.exitCode, updates);
                      if (
                        updates.clearanceStatus === 'Revoked' &&
                        exitDoc.requestId &&
                        requisitions.some((r) => r.requestId === exitDoc.requestId)
                      ) {
                        await updateRequisitionFields(exitDoc.requestId, {
                          currentStage: 'REVOKED',
                        });
                      }
                      if (
                        updates.clearanceStatus === 'Completed' &&
                        exitDoc.employeeId &&
                        employees.some((e) => e.employeeId === exitDoc.employeeId)
                      ) {
                        await updateEmployeeFields(exitDoc.employeeId, {
                          lifecycleStatus: 'Exited',
                        });
                      }
                      await writeAuditLog({
                        companyCode: 'NIKKOU',
                        entityType: 'ExitRevocation',
                        entityId: exitDoc.exitCode,
                        action: 'EXIT_APPROVED_BUDGET_RELEASED',
                        actorUid: userProfile.uid,
                        actorName: userProfile.displayName,
                        actorRole: userProfile.role,
                        summary: auditSummary,
                      });
                      await loadWorkspace(userProfile);
                    }}
                    onAuditPiiView={async (employeeId) => {
                      await writeAuditLog({
                        companyCode: 'NIKKOU',
                        entityType: 'EmployeePII',
                        entityId: employeeId,
                        action: 'PII_REVEALED',
                        actorUid: userProfile.uid,
                        actorName: userProfile.displayName,
                        actorRole: userProfile.role,
                        summary: `Authorized user viewed masked KYC details for ${employeeId}`,
                      });
                    }}
                  />
                )}

                {(activeModule === 'action-centre' ||
                  activeModule === 'reports' ||
                  activeModule === 'ess' ||
                  activeModule === 'admin') && (
                  <OperationsExtrasModule
                    mode={activeModule}
                    orgConfig={orgConfig}
                    employees={employees}
                    requisitions={requisitions}
                    contracts={contracts}
                    exits={exits}
                    alerts={alerts}
                    auditLogs={auditLogs}
                    users={users}
                    currentUser={userProfile}
                    onNavigate={(mod) => setActiveModule(mod)}
                    onSaveOrgConfig={async (config, summary) => {
                      await saveOrgConfig(config, userProfile.uid);
                      await writeAuditLog({
                        companyCode: 'NIKKOU',
                        entityType: 'MasterData',
                        entityId: 'NIKKOU-ORG',
                        action: 'MASTER_UPDATED',
                        actorUid: userProfile.uid,
                        actorName: userProfile.displayName,
                        actorRole: userProfile.role,
                        summary,
                      });
                      await loadWorkspace(userProfile);
                    }}
                    onUpdateUserRole={async (uid, updates) => {
                      await updateUserRole(uid, updates);
                      await writeAuditLog({
                        companyCode: 'NIKKOU',
                        entityType: 'UserAccess',
                        entityId: uid,
                        action: 'ROLE_UPDATED',
                        actorUid: userProfile.uid,
                        actorName: userProfile.displayName,
                        actorRole: userProfile.role,
                        summary: `Updated user role to ${updates.role}`,
                      });
                      await loadWorkspace(userProfile);
                    }}
                  />
                )}
              </>
            )
          )}
        </main>
      </div>

      {showNewReqModal && orgConfig && (
        <RequisitionModal
          orgConfig={orgConfig}
          employees={employees}
          requisitions={requisitions}
          currentUser={userProfile}
          onClose={() => setShowNewReqModal(false)}
          onSubmit={async (payload) => {
            await createRequisition(payload);
            await writeAuditLog({
              companyCode: 'NIKKOU',
              entityType: 'Requisition',
              entityId: payload.requestId,
              action: 'REQUISITION_SUBMITTED',
              actorUid: userProfile.uid,
              actorName: userProfile.displayName,
              actorRole: userProfile.role,
              summary: `Submitted ${payload.requestType} requisition ${payload.requestId} for ${payload.candidateName} (${payload.stationCode}, ${payload.budgetValidation.decisionMatrix}).`,
            });
            await loadWorkspace(userProfile);
          }}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <HrmsWorkspace />
    </ErrorBoundary>
  );
}
