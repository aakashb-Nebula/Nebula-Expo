import React, { useState, useEffect } from 'react';
import {
  Send,
  CheckCircle,
  Building2,
  Mail,
  User,
  Phone,
  Briefcase,
  ShieldCheck,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { motion } from 'framer-motion';
import confetti from 'canvas-confetti';
import { NebulaLogo } from '../NebulaLogo';
import { visitorApi } from '../../services/api';
import { LeadSubmissionData } from '../../types/visitor';
import { voiceService } from '../../services/voiceService';

interface LeadCaptureScreenProps {
  sessionId: string;
  companyName: string;
  domainId?: string;
  onRestart: () => void;
}

export const LeadCaptureScreen: React.FC<LeadCaptureScreenProps> = ({
  sessionId,
  companyName,
  domainId,
  onRestart,
}) => {
  const [formData, setFormData] = useState({
    visitor_name: '',
    work_email: '',
    designation: '',
    phone: '',
    primary_interest_note: '',
    consent_given: true,
  });

  const [selectedServices, setSelectedServices] = useState<string[]>([
    'Enterprise Transformation Roadmap',
    'Upskill Workforce Training',
  ]);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    voiceService.speak(
      `Please provide your contact details to schedule your enterprise consultation and receive the complete intelligence dossier for ${companyName}.`
    );
    return () => {
      voiceService.stop();
    };
  }, [companyName]);

  const toggleService = (svc: string) => {
    setSelectedServices((prev) =>
      prev.includes(svc) ? prev.filter((s) => s !== svc) : [...prev, svc]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.visitor_name.trim() || !formData.work_email.trim()) {
      setErrorMessage('Please fill in your name and work email.');
      return;
    }
    if (!formData.consent_given) {
      setErrorMessage('Explicit visitor consent is required to submit.');
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);

    const payload: LeadSubmissionData = {
      session_id: sessionId,
      visitor_name: formData.visitor_name.trim(),
      work_email: formData.work_email.trim(),
      designation: formData.designation.trim() || undefined,
      company_name: companyName,
      phone: formData.phone.trim() || undefined,
      interested_services: selectedServices,
      selected_domain: domainId,
      primary_interest_note: formData.primary_interest_note.trim() || undefined,
      consent_given: formData.consent_given,
      follow_up_requested: true,
    };

    try {
      await visitorApi.submitLead(payload);
      setIsSubmitted(true);
      // Trigger confetti celebration
      try {
        confetti({
          particleCount: 80,
          spread: 70,
          origin: { y: 0.6 },
          colors: ['#335A64', '#BDD1CF', '#A63826', '#3F1932'],
        });
      } catch (e) {
        // ignore
      }
      voiceService.speak(
        `Thank you ${formData.visitor_name}. Your consultation request has been submitted. Our enterprise solutions team will connect with you.`
      );
    } catch (err: any) {
      console.error('Lead submission failure:', err);
      setErrorMessage(err.response?.data?.detail || 'Failed to submit lead. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const availableServices = [
    'Enterprise Transformation Roadmap',
    'Data Foundation & Governance',
    'Custom AI & Computer Vision Inspection',
    'Autonomous Multi-Agent Orchestration',
    'Upskill Workforce Training (23 Courses)',
    'On-Premise Kiosk & Edge Deployment',
  ];

  return (
    <div className="max-w-2xl mx-auto px-4 py-8">
      {isSubmitted ? (
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          className="bg-nebula-surface-900 border border-nebula-sage/20 rounded-3xl p-8 text-center space-y-6 shadow-2xl relative overflow-hidden"
        >
          <div className="w-16 h-16 rounded-2xl bg-emerald-950/80 border border-emerald-800/60 text-emerald-400 mx-auto flex items-center justify-center shadow-lg">
            <CheckCircle className="w-8 h-8" />
          </div>

          <div>
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-400 bg-emerald-950/60 border border-emerald-800/40 px-3 py-1 rounded-full mb-3">
              <ShieldCheck className="w-3.5 h-3.5" />
              Lead Captured & Follow-Up Scheduled
            </span>
            <h2 className="text-2xl sm:text-3xl font-bold text-white">
              Thank You, {formData.visitor_name}!
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 mt-2 max-w-md mx-auto leading-relaxed">
              We have scheduled your enterprise consultation regarding{' '}
              <span className="text-nebula-sage font-semibold">{companyName}</span>. A full
              presentation dossier will be sent to{' '}
              <span className="text-white font-medium">{formData.work_email}</span>.
            </p>
          </div>

          <div className="pt-4 border-t border-nebula-sage/15">
            <button
              onClick={onRestart}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-nebula-teal text-white text-xs font-semibold hover:bg-nebula-teal-light transition-colors glow-teal"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Start Next Visitor Session</span>
            </button>
          </div>
        </motion.div>
      ) : (
        <motion.div
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-nebula-surface-900 border border-nebula-sage/20 rounded-3xl p-6 sm:p-8 shadow-2xl relative overflow-hidden"
        >
          {/* Header */}
          <div className="text-center pb-6 border-b border-nebula-sage/15 flex flex-col items-center">
            <div className="mb-3">
              <NebulaLogo showMark={true} markSize={32} wordmarkHeight={22} />
            </div>
            <span className="text-xs uppercase tracking-wider text-nebula-sage/70 font-semibold">
              Step 4 · Enterprise Consultation
            </span>
            <h2 className="text-2xl sm:text-3xl font-bold text-white mt-1">Book Consultation</h2>
            <p className="text-xs text-slate-300 mt-1">
              Connect with our solutions architects to tailor transformation programs for{' '}
              <span className="text-nebula-sage font-medium">{companyName}</span>.
            </p>
          </div>

          {errorMessage && (
            <div className="my-4 p-3 rounded-xl bg-red-950/60 border border-red-800/50 text-xs text-red-200">
              {errorMessage}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4 pt-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Full Name <span className="text-red-400">*</span>
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-500 absolute left-3 top-3" />
                  <input
                    type="text"
                    required
                    value={formData.visitor_name}
                    onChange={(e) =>
                      setFormData({ ...formData, visitor_name: e.target.value })
                    }
                    placeholder="e.g. Rajesh Kumar"
                    className="w-full pl-9 pr-3.5 py-2.5 rounded-xl bg-nebula-surface-800 border border-nebula-sage/20 text-white placeholder-slate-500 text-xs sm:text-sm focus:outline-none focus:border-nebula-teal"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Work Email <span className="text-red-400">*</span>
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-500 absolute left-3 top-3" />
                  <input
                    type="email"
                    required
                    value={formData.work_email}
                    onChange={(e) =>
                      setFormData({ ...formData, work_email: e.target.value })
                    }
                    placeholder="name@company.com"
                    className="w-full pl-9 pr-3.5 py-2.5 rounded-xl bg-nebula-surface-800 border border-nebula-sage/20 text-white placeholder-slate-500 text-xs sm:text-sm focus:outline-none focus:border-nebula-teal"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Designation / Role
                </label>
                <div className="relative">
                  <Briefcase className="w-4 h-4 text-slate-500 absolute left-3 top-3" />
                  <input
                    type="text"
                    value={formData.designation}
                    onChange={(e) =>
                      setFormData({ ...formData, designation: e.target.value })
                    }
                    placeholder="e.g. VP Operations / Chief Engineer"
                    className="w-full pl-9 pr-3.5 py-2.5 rounded-xl bg-nebula-surface-800 border border-nebula-sage/20 text-white placeholder-slate-500 text-xs sm:text-sm focus:outline-none focus:border-nebula-teal"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Mobile / WhatsApp
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-slate-500 absolute left-3 top-3" />
                  <input
                    type="tel"
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    placeholder="+91 98765 43210"
                    className="w-full pl-9 pr-3.5 py-2.5 rounded-xl bg-nebula-surface-800 border border-nebula-sage/20 text-white placeholder-slate-500 text-xs sm:text-sm focus:outline-none focus:border-nebula-teal"
                  />
                </div>
              </div>
            </div>

            {/* Interested Services Multiselect */}
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-2">
                Areas of Interest for {companyName}:
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {availableServices.map((svc) => {
                  const isChecked = selectedServices.includes(svc);
                  return (
                    <button
                      type="button"
                      key={svc}
                      onClick={() => toggleService(svc)}
                      className={`text-left p-2.5 rounded-xl border text-xs flex items-center justify-between transition-colors ${
                        isChecked
                          ? 'bg-nebula-teal/20 border-nebula-teal text-nebula-sage font-medium'
                          : 'bg-nebula-surface-800/80 border-nebula-sage/15 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <span className="truncate mr-2">{svc}</span>
                      <CheckCircle
                        className={`w-4 h-4 flex-shrink-0 ${
                          isChecked ? 'text-nebula-teal' : 'text-slate-600'
                        }`}
                      />
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Notes */}
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Specific Objectives or Questions (optional)
              </label>
              <textarea
                rows={2}
                value={formData.primary_interest_note}
                onChange={(e) =>
                  setFormData({ ...formData, primary_interest_note: e.target.value })
                }
                placeholder="Mention specific facilities, pilot timelines, or engineering focus..."
                className="w-full px-3.5 py-2 rounded-xl bg-nebula-surface-800 border border-nebula-sage/20 text-white placeholder-slate-500 text-xs focus:outline-none focus:border-nebula-teal resize-none"
              />
            </div>

            {/* Explicit Consent Checkbox */}
            <div className="p-3.5 rounded-xl bg-nebula-surface-800/70 border border-nebula-sage/15 flex items-start gap-3">
              <input
                type="checkbox"
                id="consent"
                required
                checked={formData.consent_given}
                onChange={(e) =>
                  setFormData({ ...formData, consent_given: e.target.checked })
                }
                className="mt-0.5 rounded bg-nebula-surface-900 border-nebula-sage/30 text-nebula-teal focus:ring-0"
              />
              <label htmlFor="consent" className="text-xs text-slate-300 leading-relaxed cursor-pointer">
                <span className="font-semibold text-white">Explicit Consent: </span>I consent to
                Nebula KnowLab retaining my contact information to share the tailored transformation
                dossier and schedule an executive consultation.
              </label>
            </div>

            {/* Submit Button */}
            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full py-3.5 rounded-xl bg-gradient-to-r from-nebula-teal to-nebula-teal-dark border border-nebula-teal-light/50 text-white font-semibold shadow-lg hover:scale-[1.01] active:scale-[0.99] transition-all glow-teal flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <Sparkles className="w-4 h-4 text-nebula-sage" />
              <span>{isSubmitting ? 'Recording Consultation Request...' : 'Submit Consultation Request'}</span>
              <Send className="w-4 h-4 ml-1" />
            </button>
          </form>
        </motion.div>
      )}
    </div>
  );
};
