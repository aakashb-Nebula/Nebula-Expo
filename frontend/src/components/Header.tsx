import React from 'react';
import {
  Volume2,
  VolumeX,
  RotateCcw,
  ShieldCheck,
  AlertCircle,
  Building2,
  Compass,
} from 'lucide-react';
import { NebulaLogo } from './NebulaLogo';
import { voiceService } from '../services/voiceService';
import { JourneyStep } from '../types/visitor';

interface HeaderProps {
  currentStep: JourneyStep;
  identifiedCompany: {
    id?: string;
    name?: string;
    isVerified?: boolean;
    domain?: string;
  } | null;
  isMuted: boolean;
  onToggleMute: () => void;
  onRestartSession: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  currentStep,
  identifiedCompany,
  isMuted,
  onToggleMute,
  onRestartSession,
}) => {
  return (
    <header className="sticky top-0 z-50 w-full bg-nebula-surface-950/85 backdrop-blur-md border-b border-nebula-sage/10 px-4 lg:px-8 py-2.5 flex items-center justify-between transition-all">
      {/* Official Primary Brand Identity */}
      <div className="flex items-center gap-4">
        <button
          onClick={onRestartSession}
          className="flex items-center cursor-pointer transition-opacity hover:opacity-90 focus:outline-none"
          title="Nebula KnowLab · Home"
        >
          <NebulaLogo showMark={true} markSize={28} wordmarkHeight={18} />
        </button>

        {/* Current Identified Company Badge */}
        {identifiedCompany?.name && (
          <div className="hidden md:flex items-center gap-2 pl-4 border-l border-nebula-sage/15">
            <Building2 className="w-4 h-4 text-nebula-sage/70" />
            <span className="text-sm font-medium text-nebula-warmgrey truncate max-w-[200px]">
              {identifiedCompany.name}
            </span>
            {identifiedCompany.isVerified !== false ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-nebula-sage bg-nebula-teal-dark/50 border border-nebula-teal/40 px-2 py-0.5 rounded-full">
                <ShieldCheck className="w-3 h-3" />
                Verified
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-nebula-blush bg-nebula-plum/50 border border-nebula-crimson/40 px-2 py-0.5 rounded-full">
                <AlertCircle className="w-3 h-3" />
                Unverified
              </span>
            )}
          </div>
        )}
      </div>

      {/* Header Actions */}
      <div className="flex items-center gap-2 sm:gap-3">
        {/* Test Voice Audio Button */}
        <button
          onClick={() => voiceService.testVoice()}
          className="hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-nebula-surface-900 border border-nebula-sage/15 text-nebula-warmgrey hover:text-white hover:bg-nebula-surface-800 transition-colors"
          title="Play voice audio test"
        >
          <Volume2 className="w-3.5 h-3.5 text-nebula-sage" />
          <span>Test Audio</span>
        </button>

        {/* Voice Narration Audio Toggle */}
        <button
          onClick={onToggleMute}
          className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
            isMuted
              ? 'bg-nebula-surface-900 border-nebula-sage/15 text-nebula-coolgrey hover:text-nebula-warmgrey'
              : 'bg-nebula-teal/20 border-nebula-teal/50 text-nebula-sage hover:bg-nebula-teal/30 glow-sage'
          }`}
          title={isMuted ? 'Unmute voice guidance' : 'Mute voice guidance'}
        >
          {isMuted ? (
            <>
              <VolumeX className="w-4 h-4 text-nebula-coolgrey" />
              <span className="hidden sm:inline">Voice Muted</span>
            </>
          ) : (
            <>
              <Volume2 className="w-4 h-4 text-nebula-sage animate-pulse" />
              <span className="hidden sm:inline">Voice Active</span>
            </>
          )}
        </button>

        {/* Restart / New Visitor Button */}
        {currentStep !== 'WELCOME' && (
          <button
            onClick={() => {
              if (window.confirm('Restart session for a new visitor? Current progress will be reset.')) {
                onRestartSession();
              }
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-nebula-surface-900 border border-nebula-sage/15 text-nebula-warmgrey hover:text-white hover:border-nebula-sage/30 hover:bg-nebula-surface-800 transition-colors"
            title="Start new visitor session"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">New Visitor</span>
          </button>
        )}
      </div>
    </header>
  );
};
