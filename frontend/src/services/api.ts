import axios from 'axios';
import {
  CompanySearchItem,
  DomainChoice,
  CustomerPresentationContent,
  PresentationStatus,
  LeadSubmissionData,
  LogoCandidateItem,
} from '../types/visitor';

const API_BASE = import.meta.env.VITE_API_URL || '/api/v1/visitor';

export const apiClient = axios.create({
  baseURL: API_BASE,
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

  // 2. Search companies
  searchCompanies: async (query: string, limit = 10): Promise<CompanySearchItem[]> => {
    if (!query.trim()) return [];
    const res = await apiClient.get('/company/search', {
      params: { q: query, limit },
    });
    return res.data.companies || [];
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

  // 9. Poll presentation preparation status
  getPresentationStatus: async (sessionId: string): Promise<PresentationStatus> => {
    const res = await apiClient.get(`/presentation/status/${sessionId}`);
    return res.data;
  },

  // 10. Fetch full presentation content
  getPresentationContent: async (sessionId: string): Promise<CustomerPresentationContent> => {
    const res = await apiClient.get(`/presentation/${sessionId}`);
    return res.data;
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
    const res = await apiClient.post('/lead', leadData);
    return res.data;
  },

  // 13. Feedback
  submitFeedback: async (feedback: {
    session_id: string;
    rating: number;
    feedback_notes?: string;
  }) => {
    const res = await apiClient.post('/feedback', feedback);
    return res.data;
  },

  // 14. Logo proxy helper
  getProxiedLogoUrl: (rawUrl?: string | null) => {
    if (!rawUrl) return null;
    if (rawUrl.startsWith('/') || rawUrl.startsWith('data:')) return rawUrl;
    return `${API_BASE}/logo/proxy?url=${encodeURIComponent(rawUrl)}`;
  },
};
