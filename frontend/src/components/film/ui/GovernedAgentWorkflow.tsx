import React from 'react';
import {
  Workflow,
  ShieldCheck,
  CheckCircle2,
  Clock,
  Terminal,
  Cpu,
  Database,
  ArrowRight,
  AlertTriangle,
  Lock,
} from 'lucide-react';
import { AdaptiveTheme } from '../core/adaptiveTheme';
import { ECIStoryline } from '../../../types/visitor';

export interface GovernedAgentWorkflowProps {
  companyName: string;
  isApproved?: boolean;
  approvalProgress?: number; // 0..1
  theme?: AdaptiveTheme;
  storyline?: ECIStoryline;
}

export const GovernedAgentWorkflow: React.FC<GovernedAgentWorkflowProps> = ({
  companyName,
  isApproved = true,
  approvalProgress = 0.8,
  theme,
  storyline,
}) => {
  const isStamped = approvalProgress > 0.45 || isApproved;

  const governedTask =
    theme?.phaseContext?.phase4GovernedTask ||
    'Multi-Step Operational Resolution with Supervisory Authorization';

  const supervisorRole =
    theme?.archetype === 'it_software'
      ? 'Lead Architecture Specialist (ID: ARCH-902)'
      : theme?.archetype === 'logistics'
      ? 'Fleet Dispatch Operations Lead (ID: DISP-410)'
      : theme?.archetype === 'healthcare'
      ? 'Attending Clinical Supervisor (ID: MED-705)'
      : theme?.archetype === 'agri'
      ? 'Plant Agronomy & Quality Lead (ID: AGR-304)'
      : 'Plant Operations Supervisor (ID: OPS-810)';

  const agentNodes = [
    {
      id: 'agent-1',
      name: 'Anomaly Detection Agent',
      icon: Cpu,
      status: 'completed',
      detail: `Monitored real-time telemetry across ${companyName}'s operating queues`,
      latency: '24ms',
    },
    {
      id: 'agent-2',
      name: 'Diagnostic & Risk Classifier',
      icon: AlertTriangle,
      status: 'completed',
      detail: 'Variance analyzed: low-risk parameter deviation requiring human review',
      latency: '48ms',
    },
    {
      id: 'agent-3',
      name: 'Enterprise System Dispatcher',
      icon: Database,
      status: 'completed',
      detail: 'Drafted system transaction payload & governance audit trail',
      latency: '36ms',
    },
    {
      id: 'agent-4',
      name: 'Supervisory Authorization Gate',
      icon: ShieldCheck,
      status: isStamped ? 'approved' : 'pending',
      detail: isStamped
        ? `Authorized & signed by ${supervisorRole}`
        : 'Awaiting human authorization before real-world execution',
      latency: isStamped ? 'Verified' : 'Active Gate',
    },
  ];

  return (
    <div className="w-full h-full flex flex-col gap-4 overflow-hidden select-none">
      {/* Top Workflow Graph / Pipeline */}
      <div className="flex-1 bg-[#04080c] border border-cyan-900/40 rounded-xl p-4 flex flex-col justify-between overflow-hidden relative">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <Workflow className="w-4 h-4 text-cyan-400" />
            <span className="text-xs font-mono font-bold text-white tracking-wide uppercase">
              Governed Agent Pipeline · {companyName}
            </span>
          </div>

          <div className="flex items-center gap-2 text-xs font-mono text-emerald-400">
            <Lock className="w-3.5 h-3.5" />
            <span>ROLE-BASED TOOL PERMISSIONS ENFORCED</span>
          </div>
        </div>

        {/* 4 Connected Agent Nodes */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 my-auto py-2">
          {agentNodes.map((node, idx) => {
            const Icon = node.icon;
            const isApprovedNode = node.status === 'approved' || node.status === 'completed';
            const isGate = node.id === 'agent-4';

            return (
              <div
                key={node.id}
                className={`p-3.5 rounded-xl border transition-all relative overflow-hidden ${
                  isGate
                    ? isStamped
                      ? 'bg-emerald-950/40 border-emerald-500/60 shadow-lg shadow-emerald-500/20'
                      : 'bg-amber-950/40 border-amber-500/50 animate-pulse'
                    : 'bg-[#081018] border-cyan-900/40'
                }`}
              >
                <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-800">
                  <div className="flex items-center gap-2">
                    <div
                      className={`w-7 h-7 rounded-lg flex items-center justify-center ${
                        isGate
                          ? isStamped
                            ? 'bg-emerald-900 text-emerald-300'
                            : 'bg-amber-900 text-amber-300'
                          : 'bg-cyan-950 text-cyan-400'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <span className="text-[11px] font-mono font-bold text-white tracking-tight">
                      Step 0{idx + 1}
                    </span>
                  </div>

                  <span
                    className={`text-[9px] font-mono px-1.5 py-0.5 rounded uppercase font-semibold ${
                      isApprovedNode
                        ? 'bg-emerald-950 text-emerald-300 border border-emerald-800'
                        : 'bg-amber-950 text-amber-300 border border-amber-800'
                    }`}
                  >
                    {node.latency}
                  </span>
                </div>

                <div className="text-xs font-bold text-nebula-warmgrey mb-1">{node.name}</div>
                <p className="text-[11px] text-nebula-warmgrey leading-tight min-h-[36px]">{node.detail}</p>

                <div className="mt-2 pt-2 border-t border-slate-800/80 flex items-center justify-between text-[10px] font-mono">
                  <span className="text-nebula-coolgrey">Governance:</span>
                  <span className={isApprovedNode ? 'text-emerald-400 font-bold' : 'text-amber-400 font-bold'}>
                    {isGate ? (isStamped ? 'Authorized' : 'Sign-Off Gate') : 'Audited Trace'}
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        {/* Bottom Protocol Guard Banner */}
        <div className="p-3 rounded-lg bg-[#070e17] border border-cyan-500/30 flex items-center justify-between text-xs font-mono text-nebula-warmgrey">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <span>Target Action: {governedTask}</span>
          </div>

          <div className="text-emerald-400 font-bold flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>HUMAN SUPERVISORY GATE APPROVED</span>
          </div>
        </div>
      </div>
    </div>
  );
};
