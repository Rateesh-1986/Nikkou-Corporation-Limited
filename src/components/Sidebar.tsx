import {
  Activity,
  BarChart3,
  BellRing,
  Building2,
  CheckSquare,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  IndianRupee,
  LayoutDashboard,
  Settings,
  UserCheck,
  UserMinus,
  Users,
} from 'lucide-react';
import type { NavModuleId, PortalPerspective } from '../types/hrms.ts';

interface SidebarProps {
  activeModule: NavModuleId;
  onSelectModule: (id: NavModuleId) => void;
  perspective: PortalPerspective;
  alertCount: number;
  pendingApprovalCount: number;
}

interface NavItem {
  id: NavModuleId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
}

export function Sidebar({
  activeModule,
  onSelectModule,
  perspective,
  alertCount,
  pendingApprovalCount,
}: SidebarProps) {
  const allItems: NavItem[] = [
    { id: 'dashboard', label: 'Control Centre', icon: LayoutDashboard },
    { id: 'manpower', label: 'Manpower & Requests', icon: Users },
    { id: 'budgets', label: 'Budget & CTC Control', icon: IndianRupee },
    {
      id: 'approvals',
      label: 'Approval Management',
      icon: CheckSquare,
      badge: pendingApprovalCount > 0 ? pendingApprovalCount : undefined,
    },
    { id: 'letters', label: 'Letters & Induction', icon: FileText },
    { id: 'onboarding', label: 'Candidate Onboarding', icon: UserCheck },
    { id: 'employees', label: 'Employee Master & IDs', icon: FileCheck2 },
    { id: 'contracts', label: 'Contract & LWD', icon: FileSpreadsheet },
    { id: 'exits', label: 'Exit & Revocation', icon: UserMinus },
    {
      id: 'action-centre',
      label: 'Action Centre & TAT',
      icon: BellRing,
      badge: alertCount > 0 ? alertCount : undefined,
    },
    { id: 'reports', label: 'MIS & Reports', icon: BarChart3 },
    { id: 'ess', label: 'Employee Self-Service', icon: Activity },
    { id: 'admin', label: 'Administration', icon: Settings },
  ];

  // Tailor visible menu relevance subtly while keeping executive/admin full access
  const visibleItems = allItems.filter((item) => {
    if (perspective === 'Candidate Portal') {
      return item.id === 'onboarding' || item.id === 'letters';
    }
    if (perspective === 'Employee Self-Service') {
      return item.id === 'ess' || item.id === 'contracts';
    }
    if (perspective === 'Station Manager') {
      return [
        'dashboard',
        'manpower',
        'budgets',
        'onboarding',
        'employees',
        'contracts',
        'exits',
        'action-centre',
      ].includes(item.id);
    }
    return true;
  });

  return (
    <aside className="w-64 shrink-0 bg-slate-900 text-slate-300 flex flex-col border-r border-slate-800 min-h-screen">
      <div className="h-14 px-5 flex items-center gap-2.5 border-b border-slate-800">
        <Building2 className="w-5 h-5 text-blue-400 shrink-0" />
        <span className="font-display text-sm font-semibold text-white tracking-tight whitespace-nowrap">
          Nikkou Smart HRMS
        </span>
      </div>

      <nav className="flex-1 py-4 px-3 space-y-0.5 overflow-y-auto">
        {visibleItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeModule === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectModule(item.id)}
              className={`w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-lg text-[13px] font-medium transition-colors cursor-pointer text-left ${
                isActive
                  ? 'bg-slate-800 text-white'
                  : 'text-slate-300 hover:bg-slate-800/60 hover:text-white'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    isActive ? 'text-blue-400' : 'text-slate-400'
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </span>
              {item.badge !== undefined && (
                <span className="font-mono text-[11px] tabular-nums text-amber-300 shrink-0">
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-slate-800 text-xs text-slate-400 space-y-1">
        <p className="font-medium text-slate-200 truncate">Nikkou Corporation Ltd.</p>
        <p className="truncate">Active View: {perspective}</p>
      </div>
    </aside>
  );
}
