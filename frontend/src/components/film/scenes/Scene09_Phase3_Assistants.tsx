import React from 'react';
import { Bot, Users, ShieldCheck } from 'lucide-react';
import { getCameraTransform, tw, E } from '../core/cameraMath';
import { SceneProps } from './Scene01_CompanyEstablishing';
import { ECIAppWindow } from '../ui/ECIAppWindow';
import { AssistantCopilot } from '../ui/AssistantCopilot';

export const Scene09_Phase3_Assistants: React.FC<SceneProps> = ({
  progress,
  companyName,
}) => {
  const camera = getCameraTransform(progress, 'focus_right');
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
          activeModuleTitle="Phase 3 · Frontline Operational Assistants"
          activePhase={3}
          systemStatusText="FRONTLINE COPILOT READY · OPERATING UNDER HUMAN SUPERVISION"
        >
          <AssistantCopilot
            companyName={companyName}
            technicianRole="Senior Foundry Supervisor"
            queryText="Line 4 Induction Furnace: Volute casting pouring temp measured at 1342°C. Risk of surface chill and shrinkage porosity. What corrective protocol applies?"
            activeProgress={progress}
          />
        </ECIAppWindow>
      </div>
    </div>
  );
};
