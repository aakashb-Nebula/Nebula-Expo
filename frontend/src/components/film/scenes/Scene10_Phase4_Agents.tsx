import React from 'react';
import { Workflow, ShieldCheck } from 'lucide-react';
import { getCameraTransform, tw, E } from '../core/cameraMath';
import { SceneProps } from './Scene01_CompanyEstablishing';
import { ECIAppWindow } from '../ui/ECIAppWindow';
import { GovernedAgentWorkflow } from '../ui/GovernedAgentWorkflow';

export const Scene10_Phase4_Agents: React.FC<SceneProps> = ({
  progress,
  companyName,
  theme,
  storyline,
}) => {
  const camera = getCameraTransform(progress, 'macro_zoom');
  const windowAlpha = tw(progress, 0.05, 0.25, E.outCubic);

  return (
    <div
      className="w-full h-full flex flex-col items-center justify-center relative p-4 sm:p-8 select-none overflow-hidden"
      style={camera}
    >
      <div
        className="w-full h-full max-w-6xl max-h-[640px] flex items-center justify-center"
        style={{ opacity: windowAlpha }}
      >
        <ECIAppWindow
          companyName={companyName}
          activeModuleTitle="Phase 4 · Governed Agentic Workflows"
          activePhase={4}
          systemStatusText="AUTONOMOUS AGENT PIPELINE ACTIVE · HUMAN AUTHORIZATION REQUIRED"
        >
          <GovernedAgentWorkflow
            companyName={companyName}
            isApproved={true}
            approvalProgress={progress}
            theme={theme}
            storyline={storyline}
          />
        </ECIAppWindow>
      </div>
    </div>
  );
};
