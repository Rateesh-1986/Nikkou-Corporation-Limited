import { useEffect, useRef, useState } from 'react';
import { Building2, LogIn, ShieldCheck } from 'lucide-react';
import { prewarmPopupAuth } from '../lib/firebase.ts';

interface SignInGateProps {
  onSignIn: () => Promise<void>;
  errorMessage: string | null;
}

export function SignInGate({ onSignIn, errorMessage }: SignInGateProps) {
  const [submitting, setSubmitting] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);
  const signingRef = useRef(false);

  useEffect(() => {
    void prewarmPopupAuth();
  }, []);

  const handleClick = async () => {
    if (signingRef.current) return;
    signingRef.current = true;
    setSubmitting(true);
    try {
      await onSignIn();
    } finally {
      signingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      {/* Left Architectural Panel */}
      <div className="lg:w-7/12 relative bg-slate-900 min-h-[300px] lg:min-h-screen flex flex-col justify-between overflow-hidden">
        {!imgFailed ? (
          <img
            src="/src/assets/images/nikkou_hq_logistics_1797077496974.jpg"
            alt="Nikkou Corporation Limited Logistics Hub"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="absolute inset-0 w-full h-full object-cover opacity-55"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-slate-900 via-slate-800 to-blue-950" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-900/45 to-slate-950/50" />

        <div className="relative z-10 p-8 lg:p-12">
          <div className="inline-flex items-center gap-2.5 text-white">
            <Building2 className="w-5 h-5 text-blue-400" />
            <span className="font-display text-lg font-semibold tracking-tight">
              Nikkou Corporation Limited
            </span>
          </div>
        </div>

        <div className="relative z-10 p-8 lg:p-12 max-w-2xl space-y-4">
          <p className="text-xs font-medium tracking-wide text-blue-300">
            Centralized Manpower &amp; Lifecycle Governance
          </p>
          <h1 className="font-display text-3xl lg:text-4xl font-semibold text-white leading-tight [text-wrap:balance]">
            Smart HRMS &amp; Manpower Control Centre
          </h1>
          <p className="text-sm lg:text-base text-slate-200 leading-relaxed max-w-xl">
            One unified workflow connecting Station Managers, Operations, Finance, and HR across EDSP, DSP, AMXL, Prime, Darkstore, Seller Flex, Middle Mile, and Head Office.
          </p>
          <div className="pt-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-300">
            <span>Independent Manpower &amp; CTC Validation</span>
            <span aria-hidden="true">·</span>
            <span>Multi-Level Exception Routing</span>
            <span aria-hidden="true">·</span>
            <span>Automated NK / MG / CT Lifecycle</span>
          </div>
        </div>
      </div>

      {/* Right Authentication Gate */}
      <div className="lg:w-5/12 flex items-center justify-center p-8 lg:p-12 bg-white">
        <div className="w-full max-w-md space-y-8">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 text-xs font-medium text-blue-700">
              <ShieldCheck className="w-4 h-4" />
              <span>Enterprise Role-Based Access</span>
            </div>
            <h2 className="font-display text-2xl font-semibold text-slate-900">
              Sign in to Nikkou HRMS
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Authenticate with your corporate Google account to access the Management Control Centre, Station Manager Portal, or Employee Self-Service.
            </p>
          </div>

          {errorMessage && (
            <div className="p-3.5 rounded-lg border border-red-200 bg-red-50 text-xs text-red-800">
              {errorMessage}
            </div>
          )}

          <div className="space-y-4">
            <button
              type="button"
              onClick={handleClick}
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2.5 px-5 py-3 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <LogIn className="w-4 h-4" />
              {submitting ? 'Signing in...' : 'Continue with Corporate Google Account'}
            </button>

            <div className="pt-4 border-t border-slate-200 grid grid-cols-3 gap-4 text-left">
              <div>
                <p className="text-xs font-medium text-slate-900">Portal 1</p>
                <p className="text-xs text-slate-500 mt-0.5">Station Entry &amp; Joining</p>
              </div>
              <div>
                <p className="text-xs font-medium text-slate-900">Portal 2</p>
                <p className="text-xs text-slate-500 mt-0.5">HR, Approvals &amp; MIS</p>
              </div>
              <div>
                <p className="text-xs font-medium text-slate-900">Portal 3</p>
                <p className="text-xs text-slate-500 mt-0.5">Candidate &amp; Self-Service</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
