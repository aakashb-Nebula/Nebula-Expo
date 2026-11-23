import React from 'react';
import { Network, FileText, CheckCircle2 } from 'lucide-react';
import { getCameraTransform, tw, E } from '../core/cameraMath';
import { SceneProps } from './Scene01_CompanyEstablishing';
import { ECIAppWindow } from '../ui/ECIAppWindow';
import { DocumentInspector } from '../ui/DocumentInspector';

export const Scene08_Phase2_Knowledge: React.FC<SceneProps> = ({
  progress,
  companyName,
}) => {
  const camera = getCameraTransform(progress, 'high_angle_inspect');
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
          activeModuleTitle="Phase 2 · Knowledge Layer"
          activePhase={2}
          systemStatusText="SEMANTIC KNOWLEDGE GRAPH ACTIVE · SUB-SECOND SEARCH"
        >
          <DocumentInspector
            companyName={companyName}
            docTitle="CENTRIFUGAL PUMP CASING · VOLUTE HOUSING CAD"
            partNumber="DWG-AQ-5480-C2"
            material="Cast Iron EN-GJL-250 (IS 210 FG 260)"
            progress={progress}
            defectFound={true}
          />
        </ECIAppWindow>
      </div>
    </div>
  );
};
