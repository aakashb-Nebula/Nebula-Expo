import React, { useState, useEffect, useLayoutEffect, useRef } from 'react';
import { Header } from './components/Header';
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
import { HomeScreen } from './components/home/HomeScreen';
import { AboutNebulaScreen } from './components/home/AboutNebulaScreen';
import { DiscoverEciScreen } from './components/home/DiscoverEciScreen';
import { FilmPreparationScreen } from './components/home/FilmPreparationScreen';
import { assistantBus } from './assistant/assistantBus';
import { SlabWipe } from './components/cinema-ui/CineKit';
import { TakeoffTransition } from './components/cinema-ui/TakeoffTransition';

import { visitorApi } from './services/api';
import { voiceService } from './services/voiceService';
import { globalAudioManager } from './services/globalAudioManager';
import { JourneyStep, CustomerPresentationContent, SectorChoice, MasterPrepareResult, IdentifiedBy } from './types/visitor';
import { SectorSelectionScreen } from './components/screens/SectorSelectionScreen';
import { FeedbackScreen } from './components/screens/FeedbackScreen';
import { DiscoveryJourneyScreen } from './components/screens/DiscoveryJourneyScreen';
import type { FilmPlan } from './components/film/cinema/types';
import { buildIntelligentEngagement } from './utils/intelligentEngagement';
import { useShowClient } from './multiscreen/showClient';
import { ControllerFilm } from './multiscreen/ControllerFilm';
import { LaptopPhase6 } from './multiscreen/DisplayScreen';
import { ExploreIndustries } from './components/presentation/ExploreIndustries';

export const App: React.FC<{ multiScreen?: boolean }> = ({ multiScreen = false }) => {
  // The exhibition opens on the NEBULA homepage; identification starts from its own actions.
  const [currentStep, setCurrentStep] = useState<JourneyStep>('WELCOME');
  // Exhibition visitor application (/): this laptop identifies visitors and plays each one's introduction (Welcome,
  // Phase 0); the six display PCs play Phases 1-6, each PC for one visitor at a time, different visitors at once. It shows no admin interface (that is
  // /controller). Null on the single-screen kiosk (/kiosk), which is unchanged.
  const show = useShowClient('controller', { enabled: multiScreen });
  const [sessionId, setSessionId] = useState<string>('');
  // a company that is not listed: the name typed before choosing a sector (confirmed on the sector screen)
  const [suggestedName, setSuggestedName] = useState<string>('');
  const [identifiedCompany, setIdentifiedCompany] = useState<any | null>(null);
  // how that company was identified (what was heard or read, and whether the visitor picked it themselves)
  const [identifiedBy, setIdentifiedBy] = useState<IdentifiedBy | null>(null);
  const [selectedDomain, setSelectedDomain] = useState<{ id: string; name: string }>({
    id: 'manufacturing',
    name: 'Manufacturing, Engineering & EPC',
  });
  const [presentationContent, setPresentationContent] = useState<CustomerPresentationContent | null>(
    null
  );
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(null), 7000);
    return () => window.clearTimeout(t);
  }, [notice]);
  const [isVoiceModalOpen, setIsVoiceModalOpen] = useState<boolean>(false);
  // Explore Industries (home) uses its own domain choice, separate from the company journey.
  const [industryDomain, setIndustryDomain] = useState<{ id: string; name: string }>({
    id: 'manufacturing',
    name: 'Manufacturing, Engineering & EPC',
  });

  // Whether the visitor has confirmed their organisation (enables company Q&A through Neb)
  const [companyConfirmed, setCompanyConfirmed] = useState<boolean>(false);

  // Initialize session on mount
  useEffect(() => {
    initSession();
  }, []);

  // Kiosk: keep the screen on (between visitors and during the film, whose canvas and audio do not hold the display
  // awake the way a playing video does). Re-requested whenever the page becomes visible again; ignored where the
  // browser does not offer it.
  useEffect(() => {
    const nav = navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } };
    if (!nav.wakeLock) return;
    let lock: { release: () => Promise<void> } | null = null;
    let gone = false;
    const take = () => {
      if (document.visibilityState !== 'visible' || gone) return;
      nav.wakeLock!.request('screen').then((l) => { if (gone) l.release().catch(() => {}); else lock = l; }).catch(() => {});
    };
    take();
    document.addEventListener('visibilitychange', take);
    return () => {
      gone = true;
      document.removeEventListener('visibilitychange', take);
      lock?.release().catch(() => {});
    };
  }, []);

  useEffect(() => {
    if (sessionId) {
      voiceService.setSessionId(sessionId);
    }
  }, [sessionId]);

  // Authoritative global audio synchronization on every screen & company navigation.
  // Layout effect: it must cancel the previous screen's audio BEFORE the new screen's own mount effect
  // starts its narration (child effects run before parent effects, so a plain useEffect here cancelled
  // every screen's opening narration).
  useLayoutEffect(() => {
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
    // multi-screen: a New Visitor during this visitor's introduction removes it from the laptop; a visitor already on
    // the displays (or waiting for them) is never touched from here
    const mine = show?.session(sessionId);
    if (show && mine && (mine.state === 'QUEUED' || mine.state === 'INTRO_PLAYING' || (mine.state === 'PAUSED' && mine.segment === 'intro'))) {
      void show.cancel(mine.session_id, 'new visitor on the laptop').catch(() => {});
    }
    await handleNextVisitor();
  };

  // multi-screen: this visitor's introduction is over (it continues on the displays); the laptop takes the next one
  const handleNextVisitor = async () => {
    voiceService.stop();
    setCurrentStep('WELCOME');
    setIdentifiedCompany(null);
    setIdentifiedBy(null);
    setCompanyConfirmed(false);
    setPresentationContent(null);
    await initSession();
  };

  const handleToggleMute = () => {
    const muted = voiceService.toggleMute();
    setIsMuted(muted);
  };

  // 1. Quick select from welcome screen -> Navigate to Confirmation
  // the sector screen was opened from the homepage (its Back returns there)
  const [sectorFromHome, setSectorFromHome] = useState(false);
  const handleQuickSelect = async (companyName: string) => {
    setIsLoading(true);
    try {
      const res = await visitorApi.resolveCompany(companyName, 'search');
      if (!res.company) {
        // several companies (or none) fit this name: the visitor chooses in search
        setCurrentStep('COMPANY_SEARCH');
        return;
      }
      const comp = res.company;
      setCompanyConfirmed(false);
      setIdentifiedCompany(comp);
      setIdentifiedBy({ source: 'tap', certain: true });
      setCurrentStep('COMPANY_CONFIRM');
    } catch (err) {
      console.error(err);
    } finally {
      setIsLoading(false);
    }
  };

  // 2. Company selected from Camera or Search -> Navigate to Confirmation
  const handleCompanySelected = async (comp: { id: string; name: string }, by?: IdentifiedBy) => {
    const compObj = {
      id: comp.id,
      display_name: comp.name,
      verification_status: comp.id.startsWith('unverified') ? 'unverified' : 'verified',
    };
    const source = isVoiceModalOpen ? 'voice' : currentStep === 'CAMERA_SCAN' ? 'camera' : currentStep === 'COMPANY_SEARCH' ? 'search' : 'Neb';
    setCompanyConfirmed(false);
    setIdentifiedCompany(compObj);
    // without details from the screen: a company picked in search was chosen by the visitor; anything else is a proposal
    setIdentifiedBy(by || { source: source === 'search' ? 'search' : source === 'camera' ? 'camera' : source === 'voice' ? 'voice' : 'tap', certain: source === 'search' });
    assistantBus.emit({ type: 'company-selected', name: comp.name, source });
    setCurrentStep('COMPANY_CONFIRM');
  };

  // 3. Confirm company -> Initiate background intelligence and navigate to Company Intro (Step 2)
  const confirmingRef = useRef(false);
  const handleConfirmCompany = async (opts?: { chooseSector?: boolean }) => {
    if (!identifiedCompany || confirmingRef.current) return; // countdown, button and voice can arrive together
    confirmingRef.current = true;
    setIsLoading(true);
    let activeSessionId = sessionId;
    if (!activeSessionId) {
      try {
        const sess = await visitorApi.startSession();
        activeSessionId = sess.session_id;
        setSessionId(activeSessionId);
      } catch {
        activeSessionId = `local-${Date.now()}`;
        setSessionId(activeSessionId);
      }
    }
    try {
      try {
        await visitorApi.confirmCompany(activeSessionId, identifiedCompany.id, identifiedCompany.display_name);
      } catch (err: any) {
        // the backend was restarted since this page opened its session (sessions live in its memory): open a new one
        // and confirm again, instead of sending every visitor back to search until the page is reloaded
        if (err?.response?.status !== 404) throw err;
        activeSessionId = (await visitorApi.startSession()).session_id;
        setSessionId(activeSessionId);
        await visitorApi.confirmCompany(activeSessionId, identifiedCompany.id, identifiedCompany.display_name);
      }
      setCompanyConfirmed(true);
      setPresentationContent(null);

      // The visitor corrects the sector shown at confirmation: the company stays, its presentation follows their choice
      if (opts?.chooseSector) {
        setSectorPrompt({
          sectors: [],
          reason: `Choose the sector and sub-sector ${identifiedCompany.display_name} works in. The presentation follows your choice.`,
        });
        setCurrentStep('SECTOR_SELECT');
        return;
      }

      // Master template: the presentation is built at once from the company's classification and the sector
      // library. When the sector is not known, the visitor chooses it first.
      try {
        const prep = await visitorApi.prepareMaster(activeSessionId);
        if (prep.needs_sector) {
          setSectorPrompt({ sectors: prep.sectors || [], reason: sectorReason(prep) });
          setCurrentStep('SECTOR_SELECT');
        } else {
          setSelectedDomain({ id: prep.sector_id || 'other', name: prep.sector_name || '' });
          setCurrentStep('FILM_PREP');
        }
        return;
      } catch (err) {
        console.warn('Master presentation unavailable, using the generated presentation:', err);
      }

      // Select default domain mapping
      let domainId = 'manufacturing';
      let domainName = 'Manufacturing, Engineering & EPC';
      const lower = identifiedCompany.display_name.toLowerCase();
      if (/\b(kaar|kaartech|software|cloud|sap)\b/.test(lower)) {
        domainId = 'it-saas';
        domainName = 'Financial Services, FinTech & IT';
      } else if (/\b(coco|coconuts?|agri\w*)\b/.test(lower)) {
        domainId = 'agri';
        domainName = 'Agriculture and Agri-tech';
      } else if (/\b(health\w*|hospitals?|medical|medicals|medtech)\b/.test(lower)) {
        domainId = 'healthcare';
        domainName = 'Healthcare & Medtech';
      } else if (/\b(schools?|colleges?|education\w*|university|institute)\b/.test(lower)) {
        domainId = 'education';
        domainName = 'Education and Research Institutions';
      }
      setSelectedDomain({ id: domainId, name: domainName });
      setPresentationContent(null);

      // Start presentation + film generation (returns immediately; generation runs in background),
      // then go straight to the company film via the preparation stage. The ten domain videos
      // are no longer part of this journey; they live under Explore Industries on the home page.
      try {
        await visitorApi.selectDomain(activeSessionId, domainId);
        setCurrentStep('FILM_PREP');
      } catch (err) {
        console.warn('Select domain error, the film cannot be prepared:', err);
        setNotice(`We could not prepare the film for ${identifiedCompany.display_name}. Please try again.`);
        setCurrentStep('COMPANY_SEARCH');
      }
    } catch (err) {
      // never open a film that does not belong to the confirmed company
      console.warn('Could not confirm company:', err);
      setNotice(`We could not confirm ${identifiedCompany.display_name}. Please choose your company again.`);
      setCurrentStep('COMPANY_SEARCH');
    } finally {
      confirmingRef.current = false;
      setIsLoading(false);
    }
  };

  // 3b. Sector chosen by the visitor (company not found, not classified, or identity to confirm)
  const [sectorPrompt, setSectorPrompt] = useState<{ sectors: SectorChoice[]; reason: string } | null>(null);
  const sectorReason = (prep: MasterPrepareResult) => {
    const c = prep.classification;
    if (c?.identity_check) return `${c.identity_check} Meanwhile, choose your sector and we will show what is common to it.`;
    if (c && c.status === 'UNKNOWN') return `We have not yet classified ${prep.company}. Choose your sector and we will show the presentation prepared for it.`;
    if (prep.company) return `We do not have verified information about ${prep.company} yet. Choose your sector and we will show the presentation prepared for it.`;
    return 'Choose your sector and we will show the presentation prepared for it. Nothing in it is a claim about your organisation.';
  };
  const choosingRef = useRef(false);
  const handleSectorChosen = async (sectorId: string, subsector?: string, companyName?: string) => {
    if (choosingRef.current) return;
    choosingRef.current = true;
    setIsLoading(true);
    try {
      let sid = sessionId;
      if (!sid || sid.startsWith('local-')) {
        sid = (await visitorApi.startSession()).session_id;
        setSessionId(sid);
      }
      const prep = await visitorApi.prepareMaster(sid, sectorId, subsector, companyName);
      setSelectedDomain({ id: prep.sector_id || sectorId, name: prep.sector_name || '' });
      setPresentationContent(null);
      setCurrentStep('FILM_PREP');
    } catch (err) {
      console.warn('Sector presentation could not be prepared:', err);
      setNotice('We could not prepare that presentation. Please try again.');
    } finally {
      choosingRef.current = false;
      setIsLoading(false);
    }
  };
  /** the visitor starts from a sector, without naming a company */
  const handleStartFromSector = async (typedName?: string) => {
    setSectorFromHome(currentStep === 'WELCOME');
    setSuggestedName(typedName || '');
    setIdentifiedCompany(null);
    setIdentifiedBy(null);
    setCompanyConfirmed(false);
    setSectorPrompt(null);
    // the homepage already holds a fresh session for this visitor: reuse it (one visitor, one session)
    const fresh = currentStep === 'WELCOME' && !!sessionId && !sessionId.startsWith('local-');
    // the sector choice opens at once (Round 12); this visitor's own session is opened meanwhile
    setCurrentStep('SECTOR_SELECT');
    if (!fresh) {
      try {
        const sess = await visitorApi.startSession();
        setSessionId(sess.session_id);
      } catch {
        /* the choice screen still loads its sectors; a session is opened when the sector is chosen */
      }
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
        const timeoutPromise = new Promise((_, reject) =>
          setTimeout(() => reject(new Error('Presentation preparation timeout')), 4000)
        );
        const content = (await Promise.race([
          visitorApi.getPresentationContent(sessionId),
          timeoutPromise,
        ])) as CustomerPresentationContent;
        setPresentationContent(content);
      }
      setCurrentStep('PRESENTATION');
    } catch (err) {
      console.warn('Presentation fetch fallback or readying on-demand:', err);
      setCurrentStep('PRESENTATION');
    } finally {
      setIsLoading(false);
    }
  };

  // multi-screen: while the laptop is on its welcome screen, it takes the visitor whose introduction is running (after a
  // page reload) or the first visitor waiting for the laptop (registered from the queue page or a phone)
  const adoptingRef = useRef<string | null>(null);
  const laptopOwner = show?.snap?.laptop.owner ?? null;
  const nextIntro = show?.snap?.next_intro ?? null;
  useEffect(() => {
    if (!show || currentStep !== 'WELCOME' || isLoading) return;
    const id = laptopOwner ?? nextIntro;
    if (!id || id === sessionId || adoptingRef.current === id) return;
    adoptingRef.current = id;
    void (async () => {
      try {
        const c = await visitorApi.getPresentationContent(id);
        voiceService.stop();
        setSessionId(id);
        setIdentifiedCompany({ id: (c as any).company_id || id, display_name: c.company_name, verification_status: c.verification_status || 'verified' });
        setCompanyConfirmed(true);
        const dom = c.selected_domain as any;
        if (dom && typeof dom === 'object') setSelectedDomain({ id: dom.id || 'other', name: dom.name || '' });
        setPresentationContent(c);
        setCurrentStep('PRESENTATION');
      } catch (err) {
        console.warn('Could not load the waiting visitor:', err);
      } finally {
        window.setTimeout(() => {
          if (adoptingRef.current === id) adoptingRef.current = null;
        }, 3000);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [show, currentStep, laptopOwner, nextIntro, sessionId, isLoading]);

  // the master-template plan of this session's film (scenes 8-11 come from its follow-up content)
  const masterPlan = ((presentationContent?.film_timeline as { plan?: FilmPlan } | undefined)?.plan?.template === 'master'
    ? (presentationContent!.film_timeline as { plan: FilmPlan }).plan
    : null);

  // ---- Neb (assistant) bridge: the assistant reaches the app only through these real handlers ----
  const live = useRef({ currentStep, sessionId, identifiedCompany, selectedDomain, companyConfirmed, handleConfirmCompany, handleCompanySelected });
  live.current = { currentStep, sessionId, identifiedCompany, selectedDomain, companyConfirmed, handleConfirmCompany, handleCompanySelected };
  useEffect(() => {
    assistantBus.setBridge({
      getContext: () => {
        const l = live.current;
        return {
          step: l.currentStep,
          sessionId: l.sessionId,
          company: l.identifiedCompany
            ? { id: l.identifiedCompany.id, name: l.identifiedCompany.display_name, verified: l.identifiedCompany.verification_status !== 'unverified' }
            : null,
          domainId: l.selectedDomain.id,
          confirmed: l.companyConfirmed,
        };
      },
      go: (step) => setCurrentStep(step),
      openVoice: () => setIsVoiceModalOpen(true),
      selectCompany: (c) => void live.current.handleCompanySelected(c),
      confirmCompany: () => live.current.handleConfirmCompany(),
      openIndustry: (id, name) => {
        setIndustryDomain({ id, name });
        setCurrentStep('INDUSTRY_FILM');
      },
    });
    return () => assistantBus.setBridge(null);
  }, []);
  useEffect(() => assistantBus.emit({ type: 'screen', step: currentStep }), [currentStep]);

  // Final round: the presentation has played to its end (Phase 6 and its last line) - the takeoff, then the feedback
  // form. Only a film that finished plays it (not a skip), once per visitor.
  const [takeoffFor, setTakeoffFor] = useState<string | null>(null);
  const handleFilmFinished = () => {
    if (live.current.currentStep !== 'PRESENTATION') return;
    if (masterPlan) {
      setTakeoffFor(live.current.sessionId);
      setCurrentStep('FEEDBACK');
    } else {
      setCurrentStep('ENGAGEMENT');
    }
  };

  // Section transitions (reference-film language): brand slabs along the company journey, an iris elsewhere
  const [wipe, setWipe] = useState<{ key: number; variant: 'slab' | 'iris' } | null>(null);
  const firstStep = useRef(true);
  const prevStep = useRef<JourneyStep>(currentStep);
  useEffect(() => {
    const from = prevStep.current;
    prevStep.current = currentStep;
    if (firstStep.current) {
      firstStep.current = false;
      return;
    }
    // Round 12: from the name (typed, said or read) straight to the sector choice, with no decorative wipe between.
    // Round 15 removed the left-to-right slab wipe after YES. Final round: entering a company is never wiped, by any
    // route (choosing it, which opens its confirmation; its preparation; its presentation, including one the laptop
    // opens for a queued visitor), and the takeoff is the only transition from the presentation to the feedback form
    const companyEntry = currentStep === 'COMPANY_CONFIRM' || currentStep === 'FILM_PREP' || currentStep === 'PRESENTATION';
    const afterTakeoff = currentStep === 'FEEDBACK' && from === 'PRESENTATION';
    if (currentStep === 'SECTOR_SELECT' || companyEntry || afterTakeoff) {
      setWipe(null);
      return;
    }
    setWipe({ key: Date.now(), variant: currentStep === 'ENGAGEMENT' ? 'slab' : 'iris' });
    const t = window.setTimeout(() => setWipe(null), 1000);
    return () => window.clearTimeout(t);
  }, [currentStep]);
  useEffect(() => assistantBus.emit({ type: 'voice-modal', open: isVoiceModalOpen }), [isVoiceModalOpen]);
  // Round 15: while the visitor confirms their company (or chooses the sector for a new name), their own narration lines
  // (the welcome and close with their name, their business) are recorded in the background, so the presentation that
  // follows is timed by the narrator's real speech without waiting for them
  const warmName = currentStep === 'COMPANY_CONFIRM' ? identifiedCompany?.display_name : currentStep === 'SECTOR_SELECT' ? identifiedCompany?.display_name || suggestedName : undefined;
  const warmId = currentStep === 'COMPANY_CONFIRM' || currentStep === 'SECTOR_SELECT' ? identifiedCompany?.id : undefined;
  useEffect(() => {
    if (!warmName && !warmId) return;
    void visitorApi.warmVoice(warmId && !String(warmId).startsWith('unverified') ? warmId : undefined, warmName).catch(() => {});
  }, [warmName, warmId]);

  return (
    <div className="min-h-screen bg-nebula-surface-950 text-nebula-warmgrey flex flex-col justify-between selection:bg-nebula-teal selection:text-white">
      {/* Phase 6 plays on this screen (no TV 2): shown over everything while a visitor is in Phase 6 */}
      {show?.snap?.phase6_on_laptop && <LaptopPhase6 />}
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
          <HomeScreen
            onAboutNebula={() => setCurrentStep('ABOUT_NEBULA')}
            onDiscoverEci={() => setCurrentStep('DISCOVER_ECI')}
            onExploreIndustries={() => setCurrentStep('EXPLORE_INDUSTRIES')}
            onStartCamera={() => setCurrentStep('CAMERA_SCAN')}
            onStartSearch={() => setCurrentStep('COMPANY_SEARCH')}
            onStartVoice={() => setIsVoiceModalOpen(true)}
            onQuickSelect={handleQuickSelect}
            onCompanySelected={(c) => handleCompanySelected(c, { source: 'search', certain: true })}
            onAddCompany={(typed) => void handleStartFromSector(typed)}
            onExploreByIndustry={() => void handleStartFromSector('')}
          />
        )}

        {currentStep === 'ABOUT_NEBULA' && (
          <AboutNebulaScreen
            onHome={() => setCurrentStep('WELCOME')}
            onDiscoverEci={() => setCurrentStep('DISCOVER_ECI')}
            onExploreOrganisation={() => setCurrentStep('CAMERA_SCAN')}
            companyName={companyConfirmed ? identifiedCompany?.display_name : undefined}
            sectorId={companyConfirmed ? selectedDomain.id : undefined}
          />
        )}

        {currentStep === 'DISCOVER_ECI' && (
          <DiscoverEciScreen
            onHome={() => setCurrentStep('WELCOME')}
            onExploreOrganisation={() => setCurrentStep('CAMERA_SCAN')}
          />
        )}

        {/* Explore Industries (homepage): the shared eight-chapter industry presentation, photo-free. The company
            journey's own screens (DOMAIN_FILM below) are unchanged. */}
        {currentStep === 'EXPLORE_INDUSTRIES' && (
          <ExploreIndustries onHome={() => setCurrentStep('WELCOME')} companyName={companyConfirmed ? identifiedCompany?.display_name : undefined} />
        )}

        {currentStep === 'INDUSTRY_FILM' && (
          <ExploreIndustries
            key={industryDomain.id}
            onHome={() => setCurrentStep('WELCOME')}
            initialDomainId={industryDomain.id}
            autoStart
            companyName={companyConfirmed ? identifiedCompany?.display_name : undefined}
          />
        )}

        {currentStep === 'FILM_PREP' && (
          <FilmPreparationScreen
            sessionId={sessionId}
            sectorDecks={!!show?.snap?.decks?.sector}
            companyName={identifiedCompany?.display_name || 'your organisation'}
            onReady={(content) => {
              if (!content) {
                setNotice(`The film for ${identifiedCompany?.display_name || 'your organisation'} could not be prepared. Please try again.`);
                setCurrentStep('COMPANY_CONFIRM');
                return;
              }
              setPresentationContent(content);
              setCurrentStep('PRESENTATION');
            }}
          />
        )}

        {currentStep === 'CAMERA_SCAN' && (
          <CameraRecognitionScreen
            onCompanySelected={handleCompanySelected}
            onBackToSearch={() => setCurrentStep('COMPANY_SEARCH')}
            onRegisterNew={(name) => void handleStartFromSector(name || '')}
            onOpenHub={() => setCurrentStep('WELCOME')}
            onAboutNebula={() => setCurrentStep('ABOUT_NEBULA')}
            onDiscoverEci={() => setCurrentStep('DISCOVER_ECI')}
            onExploreIndustries={() => setCurrentStep('EXPLORE_INDUSTRIES')}
            onStartVoice={() => setIsVoiceModalOpen(true)}
          />
        )}

        {currentStep === 'COMPANY_SEARCH' && (
          <CompanySearchScreen
            onCompanySelected={handleCompanySelected}
            onSwitchToCamera={() => setCurrentStep('CAMERA_SCAN')}
            onRegisterNew={handleRegisterNewCompany}
            isRegistering={isLoading}
            onChooseSector={handleStartFromSector}
          />
        )}

        {currentStep === 'COMPANY_CONFIRM' && identifiedCompany && (
          <CompanyConfirmationScreen
            company={identifiedCompany}
            identifiedBy={identifiedBy}
            onConfirm={() => handleConfirmCompany()}
            onChangeSector={() => handleConfirmCompany({ chooseSector: true })}
            onBack={() => {
              setIdentifiedCompany(null);
              setIdentifiedBy(null);
              setCurrentStep('COMPANY_SEARCH');
            }}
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
            initialDomainId={selectedDomain.id}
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

        {currentStep === 'PRESENTATION' && show && presentationContent && (
          <ControllerFilm
            key={sessionId}
            client={show}
            presentation={presentationContent}
            isMuted={isMuted}
            onToggleMute={handleToggleMute}
            onProceedToQA={() => setCurrentStep('QA')}
            onComplete={handleFilmFinished}
            onIntroDone={handleNextVisitor}
            onAbort={handleNextVisitor}
          />
        )}

        {currentStep === 'PRESENTATION' && !(show && presentationContent) && (
          <CinematicFilmScreen
            key={sessionId}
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
            onProceedToEngagement={() => setCurrentStep(masterPlan ? 'FEEDBACK' : 'ENGAGEMENT')}
            onProceedToQA={() => setCurrentStep('QA')}
            onFilmComplete={handleFilmFinished}
            isMuted={isMuted}
            onToggleMute={handleToggleMute}
          />
        )}

        {currentStep === 'SECTOR_SELECT' && (
          <SectorSelectionScreen
            companyName={identifiedCompany?.display_name}
            suggestedName={suggestedName}
            reason={sectorPrompt?.reason}
            sectors={sectorPrompt?.sectors}
            onChoose={handleSectorChosen}
            onBack={() => setCurrentStep(identifiedCompany ? 'COMPANY_CONFIRM' : sectorFromHome ? 'WELCOME' : 'COMPANY_SEARCH')}
          />
        )}

        {currentStep === 'FEEDBACK' && takeoffFor === sessionId && (
          // Final round: Phase 6 has ended - "Ready for takeoff?", the airplane crosses, then the feedback form
          <TakeoffTransition key={`takeoff-${sessionId}`} onDone={() => setTakeoffFor(null)} />
        )}

        {currentStep === 'FEEDBACK' && takeoffFor !== sessionId && (
          <FeedbackScreen
            sessionId={sessionId}
            companyName={masterPlan?.company.name || identifiedCompany?.display_name || 'your organisation'}
            onFollowUp={() => setCurrentStep('LEAD_CAPTURE')}
            onReturnHome={handleRestartSession}
            onReplayFilm={() => setCurrentStep('PRESENTATION')}
          />
        )}

        {currentStep === 'DISCOVERY' && masterPlan?.followup && (
          <DiscoveryJourneyScreen
            sessionId={sessionId}
            companyName={masterPlan.company.name}
            followup={masterPlan.followup}
            onAskQuestion={() => setCurrentStep('QA')}
            onRequestFollowUp={() => setCurrentStep('LEAD_CAPTURE')}
            onReturnHome={handleRestartSession}
            onReplayFilm={() => setCurrentStep('PRESENTATION')}
          />
        )}

        {currentStep === 'ENGAGEMENT' && (
          <IntelligentEngagementScreen
            sessionId={sessionId}
            onReturnHome={handleRestartSession}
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
      <footer className="w-full py-2.5 px-4 text-center border-t border-nebula-sage/10 text-[11px] text-nebula-slate flex flex-col sm:flex-row items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-nebula-sage" />
          <span>Nebula KnowLab · Expo Intelligence Platform</span>
        </div>
        <div className="flex items-center gap-4 text-nebula-coolgrey">
          <span>Session: {sessionId ? sessionId.substring(0, 8) + '...' : 'Connecting'}</span>
          <span>10 Domains · 9 Services · 23 Courses</span>
        </div>
      </footer>

      {/* Instant Voice Identification Modal */}
      <VoiceIdentificationModal
        isOpen={isVoiceModalOpen}
        onClose={() => setIsVoiceModalOpen(false)}
        onCompanyIdentified={handleCompanySelected}
        onContinueAsNew={(name) => {
          setIsVoiceModalOpen(false);
          handleStartFromSector(name);
        }}
        onSwitchToSearch={() => {
          setIsVoiceModalOpen(false);
          setCurrentStep('COMPANY_SEARCH');
        }}
      />

      {notice && (
        <div role="status" className="fixed top-20 left-1/2 -translate-x-1/2 z-[60] max-w-[92vw] rounded-2xl border border-nebula-blush/30 bg-nebula-surface-900 px-5 py-3 text-sm text-nebula-warmgrey shadow-2xl">
          {notice}
        </div>
      )}

      {wipe && <SlabWipe key={wipe.key} variant={wipe.variant} />}



      {/* Cinematic Loading Overlay */}
      {isLoading && (
        <div className="fixed inset-0 z-50 bg-[#0e0b0d]/90 backdrop-blur-md flex flex-col items-center justify-center p-6 text-center">
          <div className="w-16 h-16 rounded-full border-4 border-nebula-teal/20 border-t-nebula-teal animate-spin mb-4" />
          <h3 className="text-xl font-bold tracking-wide text-white">
            {identifiedCompany?.display_name || 'Your organisation'}
          </h3>
          <p className="text-xs text-nebula-sage font-mono mt-2 tracking-widest uppercase">
            One moment
          </p>
        </div>
      )}
    </div>
  );
};
