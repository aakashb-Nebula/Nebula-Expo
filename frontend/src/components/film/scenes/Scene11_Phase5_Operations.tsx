import React from 'react';
import { Sliders, Activity } from 'lucide-react';
import { getCameraTransform, tw, E } from '../core/cameraMath';
import { SceneProps } from './Scene01_CompanyEstablishing';
import { ECIAppWindow } from '../ui/ECIAppWindow';
import { OperationsCockpit } from '../ui/OperationsCockpit';

export const Scene11_Phase5_Operations: React.FC<SceneProps> = ({
  progress,
  companyName,
}) => {
  const camera = getCameraTransform(progress, 'gentle_push');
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
          activeModuleTitle="Phase 5 · Coordinated Operations Cockpit"
          activePhase={5}
          systemStatusText="CROSS-DEPARTMENT EQUILIBRIUM · PLANT-WIDE SYNCHRONIZATION"
        >
          <OperationsCockpit
            companyName={companyName}
            activeProgress={progress}
          />
        </ECIAppWindow>
      </div>
    </div>
  );
};
