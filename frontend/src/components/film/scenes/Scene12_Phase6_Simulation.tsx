import React from 'react';
import { Activity, Sparkles } from 'lucide-react';
import { getCameraTransform, tw, E } from '../core/cameraMath';
import { SceneProps } from './Scene01_CompanyEstablishing';
import { ECIAppWindow } from '../ui/ECIAppWindow';
import { DigitalTwinSimulation } from '../ui/DigitalTwinSimulation';

export const Scene12_Phase6_Simulation: React.FC<SceneProps> = ({
  progress,
  companyName,
}) => {
  const camera = getCameraTransform(progress, 'isometric_tilt');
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
          activeModuleTitle="Phase 6 · Digital Twin Simulation"
          activePhase={6}
          systemStatusText="10,000 SCENARIOS SIMULATED · ZERO PHYSICAL RISK"
        >
          <DigitalTwinSimulation
            companyName={companyName}
            activeProgress={progress}
          />
        </ECIAppWindow>
      </div>
    </div>
  );
};
