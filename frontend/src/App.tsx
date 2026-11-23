import React, { useState, useEffect } from 'react';
import { Header } from './components/Header';
import { WelcomeScreen } from './components/screens/WelcomeScreen';
import { CameraRecognitionScreen } from './components/screens/CameraRecognitionScreen';
import { CompanySearchScreen } from './components/screens/CompanySearchScreen';
import { CompanyConfirmationScreen } from './components/screens/CompanyConfirmationScreen';
import { DomainSelectionScreen } from './components/screens/DomainSelectionScreen';
import { DomainFilmScreen } from './components/screens/DomainFilmScreen';
import { CompanyIntroScreen } from './components/screens/CompanyIntroScreen';
import { CinematicFilmScreen } from './components/screens/CinematicFilmScreen';
import { IntelligentEngagementScreen } from './components/screens/IntelligentEngagementScreen';
import { InteractiveQAScreen } from './components/screens/InteractiveQAScreen';
import { LeadCaptureScreen } from './components/screens/LeadCaptureScreen';
import { VoiceIdentificationModal } from './components/screens/VoiceIdentificationModal';

import { visitorApi } from './services/api';
import { voiceService } from './services/voiceService';
import { globalAudioManager } from './services/globalAudioManager';
import { JourneyStep, CustomerPresentationContent } from './types/visitor';
import { buildIntelligentEngagement } from './utils/intelligentEngagement';

export const App: React.FC = () => {
  const [currentStep, setCurrentStep] = useState<JourneyStep>('WELCOME');
  const [sessionId, setSessionId] = useState<string>('');
  const [identifiedCompany, setIdentifiedCompany] = useState<any | null>(null);
  const [selectedDomain, setSelectedDomain] = useState<{ id: string; name: string }>({
    id: 'manufacturing',
    name: 'Manufacturing, Engineering & EPC',
  });
  const [presentationContent, setPresentationContent] = useState<CustomerPresentationContent | null>(
    null
  );
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isVoiceModalOpen, setIsVoiceModalOpen] = useState<boolean>(false);

  // Initialize session on mount
  useEffect(() => {
    initSession();
  }, []);

  useEffect(() => {
    if (sessionId) {
      voiceService.setSessionId(sessionId);
    }
  }, [sessionId]);

  // Authoritative global audio synchronization on every screen & company navigation
  useEffect(() => {
    globalAudioManager.handleNavigation(currentStep, identifiedCompany?.id);
  }, [currentStep, identifiedCompany?.id]);

  const initSession = async () => {
    try {
      const data = await visitorApi.startSession();
      setSessionId(data.session_id);
    } catch (err) {
      console.warn('Session start error (using fallback local id):', err);
      setSessionId(`local-${Date.now()}`);
    }
  };

  const handleRestartSession = async () => {
    voiceService.stop();
    setCurrentStep('WELCOME');
    setIdentifiedCompany(null);
    setPresentationContent(null);
    await initSession();
  };

  const handleToggleMute = () => {
    const muted = voiceService.toggleMute();
    setIsMuted(muted);
  };

  // Centralized Film Launcher
  const launchFilmForCompany = async (companyId: string, companyDisplayName: string, domainHint?: string) => {
    setIsLoading(true);
    try {
      // 1. Confirm company
      await visitorApi.confirmCompany(sessionId, companyId, companyDisplayName);

      // 2. Select appropriate domain
      let domainId = domainHint || 'manufacturing';
      let domainName = 'Manufacturing, Engineering & EPC';
      const lower = (companyDisplayName + ' ' + companyId).toLowerCase();
      if (lower.includes('kaar') || lower.includes('software') || lower.includes('cloud') || lower.includes('sap')) {
        domainId = 'it-saas';
        domainName = 'Enterprise Software, IT & Cloud';
      } else if (lower.includes('apex') || lower.includes('coco') || lower.includes('agri')) {
        domainId = 'agriculture';
        domainName = 'Agro & Food Processing';
      } else if (lower.includes('thriveni') || lower.includes('mining')) {
        domainId = 'manufacturing';
        domainName = 'Mining & Heavy Infrastructure';
      } else if (lower.includes('cri') || lower.includes('pump') || lower.includes('fluid')) {
        domainId = 'manufacturing';
        domainName = 'Fluid Systems & Hydrodynamics';
      } else if (lower.includes('lg') || lower.includes('electronics')) {
        domainId = 'manufacturing';
        domainName = 'Consumer Electronics & Hardware';
      }
      setSelectedDomain({ id: domainId, name: domainName });
      await visitorApi.selectDomain(sessionId, domainId);

      // 3. Retrieve presentation & storyline
      const content = await visitorApi.getPresentationContent(sessionId);
      setPresentationContent(content);
      setCurrentStep('PRESENTATION');
    } catch (err) {
      console.warn('Direct film launch error:', err);
      setCurrentStep('PRESENTATION');
    } finally {
      setIsLoading(false);
    }
  };

  // 1. Quick select from welcome screen -> Navigate to Confirmation
  const handleQuickSelect = async (companyName: string) => {
    setIsLoading(true);
    try {
      const results = await visitorApi.searchCompanies(companyName, 1);
      const comp = results[0] || {
        id: `demo-${Date.now()}`,
        display_name: companyName,
        verification_status: 'verified',
      };
      setIdentifiedCompany(comp);
      setCurrentStep('COMPANY_CONFIRM');
    } catch (err) {
      console.error(err);
    } finally {
      setIsLoading(false);
    }
  };

  // 2. Company selected from Camera or Search -> Navigate to Confirmation
  const handleCompanySelected = async (comp: { id: string; name: string }) => {
    const compObj = {
      id: comp.id,
      display_name: comp.name,
      verification_status: comp.id.startsWith('unverified') ? 'unverified' : 'verified',
    };
    setIdentifiedCompany(compObj);
    setCurrentStep('COMPANY_CONFIRM');
  };

  // 3. Confirm company -> Initiate background intelligence and navigate to Company Intro (Step 2)
  const handleConfirmCompany = async () => {
    if (!identifiedCompany) return;
    setIsLoading(true);
    try {
      await visitorApi.confirmCompany(sessionId, identifiedCompany.id, identifiedCompany.display_name);

      // Select default domain mapping
      let domainId = 'manufacturing';
      let domainName = 'Manufacturing, Engineering & EPC';
      const lower = (identifiedCompany.display_name + ' ' + identifiedCompany.id).toLowerCase();
      if (lower.includes('kaar') || lower.includes('software') || lower.includes('cloud') || lower.includes('sap')) {
        domainId = 'it-saas';
        domainName = 'Financial Services, FinTech & IT';
      } else if (lower.includes('apex') || lower.includes('coco') || lower.includes('agri')) {
        domainId = 'agri';
        domainName = 'Agriculture and Agri-tech';
      } else if (lower.includes('health') || lower.includes('hospital') || lower.includes('med')) {
        domainId = 'healthcare';
        domainName = 'Healthcare & Medtech';
      } else if (lower.includes('school') || lower.includes('college') || lower.includes('edu')) {
        domainId = 'education';
        domainName = 'Education and Research Institutions';
      }
      setSelectedDomain({ id: domainId, name: domainName });

      // Trigger domain selection in background so presentation synthesizes while user explores
      visitorApi.selectDomain(sessionId, domainId).then(async () => {
        try {
          const content = await visitorApi.getPresentationContent(sessionId);
          setPresentationContent(content);
        } catch (e) {
          console.warn('Background presentation retrieval:', e);
        }
      }).catch(err => {
        console.warn('Background select domain error:', err);
      });

      // Proceed immediately to Step 2: Company Introduction
      setCurrentStep('COMPANY_INTRO');
    } catch (err) {
      console.error('Failed to confirm company:', err);
      setCurrentStep('COMPANY_INTRO');
    } finally {
      setIsLoading(false);
    }
  };

  // 4. Register new unverified enterprise -> Navigate to Confirmation
  const handleRegisterNewCompany = async (data: {
    company_name: string;
    industry_domain: string;
    website_url?: string;
    overview?: string;
  }) => {
    setIsLoading(true);
    try {
      const resp = await visitorApi.registerNewCompany({
        session_id: sessionId,
        company_name: data.company_name,
        industry_domain: data.industry_domain,
        website_url: data.website_url,
        overview: data.overview,
      });

      const compObj = {
        id: resp.company_id,
        display_name: resp.display_name,
        verification_status: 'unverified' as const,
        website_domain: data.website_url?.replace(/^https?:\/\//, ''),
      };
      setIdentifiedCompany(compObj);
      setCurrentStep('COMPANY_CONFIRM');
    } catch (err) {
      console.error('Failed to register unverified company:', err);
      const fallbackId = `unverified-${Date.now()}`;
      const compObj = {
        id: fallbackId,
        display_name: data.company_name,
        verification_status: 'unverified' as const,
      };
      setIdentifiedCompany(compObj);
      setCurrentStep('COMPANY_CONFIRM');
    } finally {
      setIsLoading(false);
    }
  };

  // 5. Select domain -> trigger playback of domain video
  const handleDomainSelected = async (domainId: string, domainName: string) => {
    setSelectedDomain({ id: domainId, name: domainName });
    setCurrentStep('DOMAIN_FILM');
  };

  // 6. Proceed to Company-Specific Cinematic Film (Step 4)
  const handleProceedToPresentation = async () => {
    setIsLoading(true);
    try {
      if (!presentationContent) {
        const content = await visitorApi.getPresentationContent(sessionId);
        setPresentationContent(content);
      }
      setCurrentStep('PRESENTATION');
    } catch (err) {
      console.warn('Presentation fetch fallback:', err);
      setCurrentStep('PRESENTATION');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-nebula-surface-950 text-slate-100 flex flex-col justify-between selection:bg-nebula-teal selection:text-white">
      {/* Persistent Brand Header */}
      <Header
        currentStep={currentStep}
        identifiedCompany={
          identifiedCompany
            ? {
                id: identifiedCompany.id,
                name: identifiedCompany.display_name,
                isVerified: identifiedCompany.verification_status !== 'unverified',
                domain: selectedDomain.name,
              }
            : null
        }
        isMuted={isMuted}
        onToggleMute={handleToggleMute}
        onRestartSession={handleRestartSession}
      />

      {/* Main Visitor Screen Router */}
      <main className="flex-1 w-full">
        {currentStep === 'WELCOME' && (
          <WelcomeScreen
            onStartCamera={() => setCurrentStep('CAMERA_SCAN')}
            onStartSearch={() => setCurrentStep('COMPANY_SEARCH')}
            onStartVoice={() => setIsVoiceModalOpen(true)}
            onQuickSelect={handleQuickSelect}
          />
        )}

        {currentStep === 'CAMERA_SCAN' && (
          <CameraRecognitionScreen
            onCompanySelected={handleCompanySelected}
            onBackToSearch={() => setCurrentStep('COMPANY_SEARCH')}
            onRegisterNew={() => setCurrentStep('COMPANY_SEARCH')}
          />
        )}

        {currentStep === 'COMPANY_SEARCH' && (
          <CompanySearchScreen
            onCompanySelected={handleCompanySelected}
            onSwitchToCamera={() => setCurrentStep('CAMERA_SCAN')}
            onRegisterNew={handleRegisterNewCompany}
            isRegistering={isLoading}
          />
        )}

        {currentStep === 'COMPANY_CONFIRM' && identifiedCompany && (
          <CompanyConfirmationScreen
            company={identifiedCompany}
            onConfirm={handleConfirmCompany}
            onBack={() => setCurrentStep('COMPANY_SEARCH')}
            isLoading={isLoading}
          />
        )}

        {currentStep === 'COMPANY_INTRO' && (
          <CompanyIntroScreen
            company={
              identifiedCompany || {
                id: 'unknown',
                display_name: 'Target Enterprise',
              }
            }
            executiveSummary={presentationContent?.executive_summary}
            onProceedToDomains={() => setCurrentStep('DOMAIN_SELECT')}
            onSkipToFilm={handleProceedToPresentation}
          />
        )}

        {currentStep === 'DOMAIN_SELECT' && (
          <DomainSelectionScreen
            companyName={identifiedCompany?.display_name || 'Your Enterprise'}
            onWatchDomainVideo={(domainId, domainName) => {
              setSelectedDomain({ id: domainId, name: domainName });
              setCurrentStep('DOMAIN_FILM');
            }}
            onProceedToFilm={handleProceedToPresentation}
            isLoading={isLoading}
          />
        )}

        {currentStep === 'DOMAIN_FILM' && (
          <DomainFilmScreen
            sessionId={sessionId}
            domainId={selectedDomain.id}
            domainName={selectedDomain.name}
            companyName={identifiedCompany?.display_name || 'Enterprise'}
            onBackToDomains={() => setCurrentStep('DOMAIN_SELECT')}
            onProceedToPresentation={handleProceedToPresentation}
          />
        )}

        {currentStep === 'PRESENTATION' && (
          <CinematicFilmScreen
            presentation={
              presentationContent || {
                session_id: sessionId,
                company_name: identifiedCompany?.display_name || 'Enterprise',
                verified_status: identifiedCompany?.verification_status || 'verified',
                selected_domain: selectedDomain.id,
                domain_name: selectedDomain.name,
                generated_at: new Date().toISOString(),
                sections: [],
              }
            }
            onProceedToEngagement={() => setCurrentStep('ENGAGEMENT')}
            onProceedToQA={() => setCurrentStep('QA')}
            isMuted={isMuted}
            onToggleMute={handleToggleMute}
          />
        )}

        {currentStep === 'ENGAGEMENT' && (
          <IntelligentEngagementScreen
            engagementData={buildIntelligentEngagement(
              presentationContent || {
                session_id: sessionId,
                company_name: identifiedCompany?.display_name || 'Enterprise',
                verified_status: identifiedCompany?.verification_status || 'verified',
                selected_domain: selectedDomain.id,
                domain_name: selectedDomain.name,
                generated_at: new Date().toISOString(),
                sections: [],
              },
              presentationContent?.storyline,
              selectedDomain.id
            )}
            onProceedToLead={(intent) => {
              setCurrentStep('LEAD_CAPTURE');
            }}
            onProceedToQA={() => setCurrentStep('QA')}
            onBackToPresentation={() => setCurrentStep('PRESENTATION')}
          />
        )}

        {currentStep === 'QA' && (
          <InteractiveQAScreen
            sessionId={sessionId}
            companyId={identifiedCompany?.id || 'aqua-group'}
            companyName={identifiedCompany?.display_name || 'Enterprise'}
            domainId={selectedDomain.id}
            onProceedToLead={() => setCurrentStep('LEAD_CAPTURE')}
            onBackToPresentation={() => setCurrentStep('PRESENTATION')}
          />
        )}

        {currentStep === 'LEAD_CAPTURE' && (
          <LeadCaptureScreen
            sessionId={sessionId}
            companyName={identifiedCompany?.display_name || 'Enterprise'}
            domainId={selectedDomain.id}
            onRestart={handleRestartSession}
          />
        )}
      </main>

      {/* Subtle Footer */}
      <footer className="w-full py-2.5 px-4 text-center border-t border-nebula-sage/10 text-[11px] text-slate-500 flex flex-col sm:flex-row items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-emerald-400" />
          <span>Nebula KnowLab · Expo Intelligence Platform</span>
        </div>
        <div className="flex items-center gap-4 text-slate-400">
          <span>Session: {sessionId ? sessionId.substring(0, 8) + '...' : 'Connecting'}</span>
          <span>10 Domains · 9 Services · 23 Courses</span>
        </div>
      </footer>

      {/* Instant Voice Identification Modal */}
      <VoiceIdentificationModal
        isOpen={isVoiceModalOpen}
        onClose={() => setIsVoiceModalOpen(false)}
        onCompanyIdentified={handleCompanySelected}
        onSwitchToSearch={() => {
          setIsVoiceModalOpen(false);
          setCurrentStep('COMPANY_SEARCH');
        }}
      />

      {/* Cinematic Loading Overlay */}
      {isLoading && (
        <div className="fixed inset-0 z-50 bg-[#05080c]/90 backdrop-blur-md flex flex-col items-center justify-center p-6 text-center">
          <div className="w-16 h-16 rounded-full border-4 border-nebula-teal/20 border-t-nebula-teal animate-spin mb-4" />
          <h3 className="text-xl font-bold tracking-wide text-white">
            Accessing {identifiedCompany?.display_name || 'Enterprise'} Operational Intelligence
          </h3>
          <p className="text-xs text-nebula-teal-light font-mono mt-2 tracking-widest uppercase">
            Engineering Cinematic Transformation Experience...
          </p>
        </div>
      )}
    </div>
  );
};
