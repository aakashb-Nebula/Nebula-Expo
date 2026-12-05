import { contactError, type ContactData } from '../components/screens/ContactForm';
import axios from 'axios';
import { backendApiUrl } from './backendUrl';
import {
  CompanySearchItem,
  DomainChoice,
  CustomerPresentationContent,
  PresentationStatus,
  LeadSubmissionData,
  LogoCandidateItem,
  CaptionPhrase,
  VoiceClip,
  CompanyResolution,
  SectorChoice,
  MasterPrepareResult,
} from '../types/visitor';

const API_BASE = import.meta.env.VITE_API_URL || backendApiUrl('/api/v1/visitor');

export const apiClient = axios.create({
  baseURL: API_BASE,
  timeout: 20000,
  headers: {
    'Content-Type': 'application/json',
  },
});

export const visitorApi = {
  // 1. Session start
  startSession: async (kioskId = 'kiosk-01', operatorId = 'host-01') => {
    const res = await apiClient.post('/session/start', {
      kiosk_id: kioskId,
      operator_id: operatorId,
    });
    return res.data;
  },

  // 2. Search companies (Instant in-memory & preload supported)
  searchCompanies: async (query: string, limit = 10): Promise<CompanySearchItem[]> => {
    const qTerm = (query || '').trim();
    const res = await apiClient.get('/company/search', {
      params: { q: qTerm || '*', limit },
    });
    return res.data.companies || [];
  },

  // 2b. The one company-resolution rule (voice, search, camera): which listed company does this name refer to?
  resolveCompany: async (text: string, source: 'voice' | 'search' | 'camera'): Promise<CompanyResolution> => {
    const res = await apiClient.get('/company/resolve', { params: { q: text, source } });
    return res.data;
  },

  // Cinematic industry film (Explore Industries): plan, narration files and word times
  getSectorFilm: async (domainId: string) => {
    const res = await apiClient.get(`/sector-film/${domainId}`, { timeout: 90000 });
    return res.data;
  },

  // 3. Confirm company
  confirmCompany: async (sessionId: string, companyId?: string, companyName?: string) => {
    const res = await apiClient.post('/company/confirm', {
      session_id: sessionId,
      company_id: companyId,
      company_name: companyName,
    });
    return res.data;
  },

  // 4. Logo / Camera recognition
  recognizeLogo: async (imageBase64: string, sessionId?: string): Promise<{
    success: boolean;
    detected_company?: string;
    detected_text: string[];
    confidence: number;
    candidates: LogoCandidateItem[];
    message: string;
  }> => {
    const res = await apiClient.post('/company/recognize-logo', {
      image_base64: imageBase64,
      session_id: sessionId,
    });
    return res.data;
  },

  // 5. Register new unlisted company
  registerNewCompany: async (data: {
    session_id: string;
    company_name: string;
    industry_domain?: string;
    website_url?: string;
    overview?: string;
  }) => {
    const res = await apiClient.post('/company/new', data);
    return res.data;
  },

  // Explore Industries: the ten industries (sectors, sub-sectors) and the eight-chapter presentation for one of them
  getIndustries: async (): Promise<any[]> => {
    const res = await apiClient.get('/industries');
    return res.data.industries;
  },
  getIndustryPresentation: async (sector: string, subsector?: string, company?: string): Promise<any> => {
    const res = await apiClient.get('/industry-presentation', { params: { sector, subsector, company } });
    return res.data;
  },

  // 6. Enterprise Domains
  getDomains: async (): Promise<DomainChoice[]> => {
    const res = await apiClient.get('/domains');
    return res.data;
  },

  // 7. Select Domain and trigger presentation generation
  selectDomain: async (
    sessionId: string,
    domainId: string,
    visitorContext?: Record<string, any>
  ) => {
    const res = await apiClient.post('/domain/select', {
      session_id: sessionId,
      domain_id: domainId,
      visitor_context: visitorContext || {},
    });
    return res.data;
  },

  // 8. Film URL helper
  getFilmUrl: (domainId: string) => {
    return `${API_BASE}/film/${domainId}`;
  },

  // 9. Poll presentation preparation status (fast timeout to prevent queued poll stacking)
  getPresentationStatus: async (sessionId: string): Promise<PresentationStatus> => {
    const res = await apiClient.get(`/presentation/status/${sessionId}`, { timeout: 4000 });
    return res.data;
  },

  // 9b. Master template: sectors a visitor can choose, and the instant presentation build
  getSectors: async (): Promise<SectorChoice[]> => {
    const res = await apiClient.get('/sectors', { timeout: 6000 });
    return res.data.sectors || [];
  },
  /** Round 15: record the visitor's own narration lines (name, business) in the background while they decide */
  warmVoice: async (companyId?: string, companyName?: string): Promise<void> => {
    await apiClient.post('/voice/warm', { company_id: companyId || undefined, company_name: companyName || undefined }, { timeout: 4000 });
  },

  prepareMaster: async (sessionId: string, sectorId?: string, subsector?: string, companyName?: string): Promise<MasterPrepareResult> => {
    // Final round: returns as soon as the presentation is planned; its narration is recorded on the server and the
    // status endpoint reports it ready only when every line is recorded (FilmPreparationScreen waits for that)
    const res = await apiClient.post('/presentation/prepare', { session_id: sessionId, sector_id: sectorId, subsector, company_name: companyName || undefined }, { timeout: 45000 });
    return res.data;
  },

  // 9b. What NEBULA can say about an identified company, from verified sources (asked at identification, so it is
  // ready during confirmation and the introduction). status 'partial': the official website is still being read.
  getCompanyProfile: async (companyId: string | null, name: string) => {
    const res = await apiClient.get('/company/profile', { params: { company_id: companyId || undefined, name }, timeout: 8000 });
    return res.data as {
      name: string; verified: boolean; generic: boolean; status: 'ready' | 'partial'; summary: string; greeting: string;
      what_it_does: string; notice: string; sources: { kind: string; label: string }[];
      sector?: { id: string; name: string } | null;
      subsector?: { key: string; name: string } | null;
      classification_status?: string;
    };
  },

  // 10. Fetch full presentation content
  getPresentationContent: async (sessionId: string): Promise<CustomerPresentationContent> => {
    const res = await apiClient.get(`/presentation/${sessionId}`);
    return res.data;
  },

  // 10b. Film timeline with the narration files finished so far (audio_url per scene, filled in scene order)
  getFilmTimeline: async (sessionId: string) => {
    const res = await apiClient.get(`/film-timeline/${sessionId}`, { params: { narration_only: true }, timeout: 6000 });
    return res.data as {
      scenes?: {
        scene_id?: string;
        audio_url?: string;
        duration?: number;
        validation_status?: string;
        phrases?: CaptionPhrase[];
        voice?: VoiceClip[];
        voice_status?: string;
      }[];
    };
  },

  // 11. Interactive Grounded Q&A
  askQuestion: async (sessionId: string, companyId: string, question: string, domainId?: string) => {
    const res = await apiClient.post('/qa', {
      session_id: sessionId,
      company_id: companyId,
      question: question,
      selected_domain: domainId,
    });
    return res.data;
  },

  // 12. Submit qualified lead
  submitLead: async (leadData: LeadSubmissionData) => {
    // the API field is `email`; sending only work_email stored every visitor's address as null
    const { work_email, ...rest } = leadData;
    const res = await apiClient.post('/lead', { ...rest, email: work_email });
    return res.data;
  },

  // 13. Visitor contact form ("Let's Stay Connected"; replaces the star rating). Validated again on the server;
  // a 422 comes back field by field. (The old /feedback endpoint stays on the server for older records.)
  submitContact: async (sessionId: string, data: ContactData): Promise<{ message: string; contact_id: string }> => {
    const r = await fetch(backendApiUrl('/api/v1/visitor/contact'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...data, session_id: sessionId }),
    });
    if (!r.ok) throw await contactError(r);
    return r.json();
  },

  // 14. Logo proxy helper
  getProxiedLogoUrl: (rawUrl?: string | null) => {
    if (!rawUrl) return null;
    if (rawUrl.startsWith('data:')) return rawUrl;
    if (rawUrl.startsWith('/')) return backendApiUrl(rawUrl);
    return `${API_BASE}/logo/proxy?url=${encodeURIComponent(rawUrl)}`;
  },
};
