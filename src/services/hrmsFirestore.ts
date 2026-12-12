import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase.ts';
import {
  buildBaselineSeedPayload,
  DEFAULT_APPROVAL_MATRIX,
  DEFAULT_MASTER_CATALOG,
  DEFAULT_STATIONS,
  DEFAULT_VERTICALS,
} from '../lib/seedData.ts';
import type {
  AuditLogEntry,
  ContractRecord,
  EmployeeRecord,
  ExitRevocation,
  ManpowerRequisition,
  OrgConfig,
  UserProfile,
  UserRole,
} from '../types/hrms.ts';

export const BOOTSTRAPPED_ADMIN_EMAIL = 'rateesh@nikkoucorporation.com';

export async function ensureUserProfile(params: {
  uid: string;
  email: string;
  displayName: string;
}): Promise<UserProfile> {
  const path = `users/${params.uid}`;
  const ref = doc(db, 'users', params.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }
    const isBootstrappedAdmin =
      params.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();
    const initialProfile: UserProfile = {
      uid: params.uid,
      email: params.email,
      displayName: params.displayName || params.email.split('@')[0] || 'Nikkou User',
      role: isBootstrappedAdmin ? 'Management' : 'Employee',
      assignedVerticals: isBootstrappedAdmin ? ['ALL'] : [],
      assignedStations: isBootstrappedAdmin ? ['ALL'] : [],
      status: 'Active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, initialProfile);
    return initialProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchWorkspaceData(userRole: UserRole, userEmail: string) {
  const isStaff = userRole !== 'Employee';

  // Fetch orgConfig
  let orgConfig: OrgConfig | null = null;
  if (isStaff) {
    try {
      const snap = await getDoc(doc(db, 'orgConfigs', 'nikkou_master'));
      if (snap.exists()) {
        orgConfig = snap.data() as OrgConfig;
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, 'orgConfigs/nikkou_master');
    }
  }

  // Check seed sentinel
  let initialized = false;
  try {
    const seedSnap = await getDoc(doc(db, 'system', 'seedStatus'));
    initialized = seedSnap.exists() && Boolean(seedSnap.data()?.initialized);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, 'system/seedStatus');
  }

  // Requisitions
  let requisitions: ManpowerRequisition[] = [];
  if (isStaff) {
    try {
      const q = query(
        collection(db, 'requisitions'),
        where('companyCode', '==', 'NIKKOU'),
        limit(100)
      );
      const res = await getDocs(q);
      requisitions = res.docs.map((d) => d.data() as ManpowerRequisition);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'requisitions');
    }
  }

  // Employees
  let employees: EmployeeRecord[] = [];
  try {
    const q = isStaff
      ? query(collection(db, 'employees'), where('companyCode', '==', 'NIKKOU'), limit(150))
      : query(collection(db, 'employees'), where('email', '==', userEmail), limit(10));
    const res = await getDocs(q);
    employees = res.docs.map((d) => d.data() as EmployeeRecord);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'employees');
  }

  // Contracts
  let contracts: ContractRecord[] = [];
  if (isStaff) {
    try {
      const q = query(collection(db, 'contracts'), where('companyCode', '==', 'NIKKOU'), limit(100));
      const res = await getDocs(q);
      contracts = res.docs.map((d) => d.data() as ContractRecord);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'contracts');
    }
  }

  // Exits
  let exits: ExitRevocation[] = [];
  if (isStaff) {
    try {
      const q = query(collection(db, 'exits'), where('companyCode', '==', 'NIKKOU'), limit(100));
      const res = await getDocs(q);
      exits = res.docs.map((d) => d.data() as ExitRevocation);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'exits');
    }
  }

  // Audit Logs
  let auditLogs: AuditLogEntry[] = [];
  if (isStaff) {
    try {
      const q = query(
        collection(db, 'auditLogs'),
        where('companyCode', '==', 'NIKKOU'),
        orderBy('createdAt', 'desc'),
        limit(60)
      );
      const res = await getDocs(q);
      auditLogs = res.docs.map((d) => ({ id: d.id, ...(d.data() as AuditLogEntry) }));
    } catch {
      // Fallback without composite index if needed
      try {
        const q = query(collection(db, 'auditLogs'), where('companyCode', '==', 'NIKKOU'), limit(60));
        const res = await getDocs(q);
        auditLogs = res.docs.map((d) => ({ id: d.id, ...(d.data() as AuditLogEntry) }));
      } catch (innerErr) {
        handleFirestoreError(innerErr, OperationType.LIST, 'auditLogs');
      }
    }
  }

  // Users list (Admin only)
  let users: UserProfile[] = [];
  if (['Management', 'HR Head', 'System Admin'].includes(userRole)) {
    try {
      const q = query(collection(db, 'users'), limit(100));
      const res = await getDocs(q);
      users = res.docs.map((d) => d.data() as UserProfile);
    } catch {
      // Non-admin fallback silently ignored
    }
  }

  return {
    initialized,
    orgConfig,
    requisitions,
    employees,
    contracts,
    exits,
    auditLogs,
    users,
  };
}

/**
 * Explicit one-time baseline workspace initializer (strictly <= 10 docs in 1 atomic batch).
 */
export async function initializeBaselineWorkspace(uid: string, displayName: string): Promise<void> {
  try {
    const seedRef = doc(db, 'system', 'seedStatus');
    const existingSeed = await getDoc(seedRef);
    if (existingSeed.exists() && existingSeed.data()?.initialized) {
      return;
    }

    const { employees, requisitions, contracts, exits } = buildBaselineSeedPayload(uid, displayName);
    const batch = writeBatch(db);

    // 1. system/seedStatus
    batch.set(seedRef, {
      initialized: true,
      initializedBy: uid,
      initializedAt: serverTimestamp(),
      version: '1.0.0',
    });

    // 2. orgConfigs/nikkou_master
    const orgPayload: OrgConfig = {
      companyCode: 'NIKKOU',
      companyName: 'Nikkou Corporation Limited',
      verticals: DEFAULT_VERTICALS,
      stations: DEFAULT_STATIONS,
      approvalMatrix: DEFAULT_APPROVAL_MATRIX,
      tatConfig: {
        approvalTatHours: 24,
        hrLetterTatWorkingDays: 2,
        contractAlertDays: [30, 15, 7, 3],
        ...DEFAULT_MASTER_CATALOG,
      },
      updatedByUid: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    batch.set(doc(db, 'orgConfigs', 'nikkou_master'), orgPayload);

    // 3-5. Requisitions (3)
    for (const req of requisitions) {
      batch.set(doc(db, 'requisitions', req.requestId), {
        ...req,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // 6-7. Employees (2)
    for (const emp of employees) {
      batch.set(doc(db, 'employees', emp.employeeId), {
        ...emp,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // 8-9. Contracts (2)
    for (const con of contracts) {
      batch.set(doc(db, 'contracts', con.contractCode), {
        ...con,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // 10. Exit / Revocation (1)
    for (const ex of exits) {
      batch.set(doc(db, 'exits', ex.exitCode), {
        ...ex,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'batch:initializeBaselineWorkspace');
  }
}

export async function writeAuditLog(entry: Omit<AuditLogEntry, 'createdAt' | 'id'>): Promise<void> {
  const logId = `LOG-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  const path = `auditLogs/${logId}`;
  try {
    await setDoc(doc(db, 'auditLogs', logId), {
      companyCode: entry.companyCode.slice(0, 32),
      entityType: entry.entityType.slice(0, 40),
      entityId: entry.entityId.slice(0, 80),
      action: entry.action.slice(0, 80),
      actorUid: entry.actorUid.slice(0, 128),
      actorName: entry.actorName.slice(0, 120),
      actorRole: entry.actorRole.slice(0, 60),
      summary: entry.summary.slice(0, 300),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function saveOrgConfig(config: OrgConfig, uid: string): Promise<void> {
  const path = 'orgConfigs/nikkou_master';
  try {
    await updateDoc(doc(db, 'orgConfigs', 'nikkou_master'), {
      companyName: config.companyName.slice(0, 120),
      verticals: config.verticals.slice(0, 16),
      stations: config.stations.slice(0, 100),
      approvalMatrix: config.approvalMatrix.slice(0, 32),
      tatConfig: config.tatConfig,
      updatedByUid: uid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createRequisition(
  req: Omit<ManpowerRequisition, 'createdAt' | 'updatedAt'>
): Promise<void> {
  const path = `requisitions/${req.requestId}`;
  try {
    await setDoc(doc(db, 'requisitions', req.requestId), {
      ...req,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateRequisitionFields(
  requestId: string,
  fields: Partial<Omit<ManpowerRequisition, 'requestId' | 'companyCode' | 'createdByUid' | 'createdAt'>>
): Promise<void> {
  const path = `requisitions/${requestId}`;
  try {
    await updateDoc(doc(db, 'requisitions', requestId), {
      ...fields,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createEmployeeRecord(
  emp: Omit<EmployeeRecord, 'createdAt' | 'updatedAt'>
): Promise<void> {
  const path = `employees/${emp.employeeId}`;
  try {
    await setDoc(doc(db, 'employees', emp.employeeId), {
      ...emp,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateEmployeeFields(
  employeeId: string,
  fields: Partial<Omit<EmployeeRecord, 'employeeId' | 'requestId' | 'companyCode' | 'createdByUid' | 'createdAt'>>
): Promise<void> {
  const path = `employees/${employeeId}`;
  try {
    await updateDoc(doc(db, 'employees', employeeId), {
      ...fields,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createContractRecord(
  contract: Omit<ContractRecord, 'createdAt' | 'updatedAt'>
): Promise<void> {
  const path = `contracts/${contract.contractCode}`;
  try {
    await setDoc(doc(db, 'contracts', contract.contractCode), {
      ...contract,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateContractFields(
  contractCode: string,
  fields: Partial<Omit<ContractRecord, 'contractCode' | 'companyCode' | 'employeeId' | 'createdByUid' | 'createdAt'>>
): Promise<void> {
  const path = `contracts/${contractCode}`;
  try {
    await updateDoc(doc(db, 'contracts', contractCode), {
      ...fields,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createExitRevocation(
  exitDoc: Omit<ExitRevocation, 'createdAt' | 'updatedAt'>
): Promise<void> {
  const path = `exits/${exitDoc.exitCode}`;
  try {
    await setDoc(doc(db, 'exits', exitDoc.exitCode), {
      ...exitDoc,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateExitFields(
  exitCode: string,
  fields: Partial<Omit<ExitRevocation, 'exitCode' | 'companyCode' | 'createdByUid' | 'createdAt'>>
): Promise<void> {
  const path = `exits/${exitCode}`;
  try {
    await updateDoc(doc(db, 'exits', exitCode), {
      ...fields,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateUserRole(
  targetUid: string,
  updates: Pick<UserProfile, 'role' | 'assignedVerticals' | 'assignedStations' | 'status'>
): Promise<void> {
  const path = `users/${targetUid}`;
  try {
    await updateDoc(doc(db, 'users', targetUid), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}
