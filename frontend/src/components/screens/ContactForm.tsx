/**
 * "Let's Stay Connected": the visitor's contact form after the presentation (on PC6 after Phase 6 in the exhibition, or
 * after the film on the single-screen kiosk). Replaces the star rating.
 *
 * Checked here for the visitor's convenience and again on the server (which decides). One submission per visitor
 * session: the button locks while saving, and a repeated submission returns the same record. A form that could not
 * be saved says so and keeps everything typed, with a retry.
 */
import React, { useRef, useState } from 'react';
import { CheckCircle2, Loader2, Send, RotateCcw } from 'lucide-react';

export const CONTACT_INTERESTS = ['Data Analytics', 'Artificial Intelligence', 'Automation', 'Software Development',
  'Digital Transformation', 'Cloud and Infrastructure', 'Other'];

export interface ContactData {
  full_name: string;
  company_name: string;
  designation: string;
  work_email: string;
  mobile_number: string;
  area_of_interest: string;
  additional_requirements: string;
  consent_given: boolean;
}

type Field = keyof ContactData;
const LABELS: Record<Field, string> = {
  full_name: 'Full name', company_name: 'Company name', designation: 'Designation', work_email: 'Work email',
  mobile_number: 'Mobile number', area_of_interest: 'Area of interest', additional_requirements: 'Additional requirements (optional)',
  consent_given: 'Consent',
};

/** the same rules as the server (app/schemas/visitor.py VisitorContactRequest) */
export function checkContact(d: ContactData): Partial<Record<Field, string>> {
  const e: Partial<Record<Field, string>> = {};
  for (const f of ['full_name', 'company_name', 'designation'] as const) if (d[f].trim().replace(/\s+/g, ' ').length < 2) e[f] = `${LABELS[f]} is required.`;
  if (!/^[a-z0-9._%+\-']+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/i.test(d.work_email.trim())) e.work_email = 'Enter a valid email address.';
  const m = d.mobile_number.trim().replace(/[\s\-().]/g, '');
  if (!/^\+?\d{7,15}$/.test(m)) e.mobile_number = 'Enter a valid mobile number (with the country code for numbers outside India).';
  else if (!m.startsWith('+') && m.length === 10 && !'6789'.includes(m[0])) e.mobile_number = 'An Indian mobile number has 10 digits and starts with 6, 7, 8 or 9.';
  if (!CONTACT_INTERESTS.includes(d.area_of_interest)) e.area_of_interest = 'Choose an area of interest.';
  if (!d.consent_given) e.consent_given = 'Please agree to be contacted so our team can follow up.';
  return e;
}

interface Props {
  companyName: string;
  /** saves the form; resolves with the server's message, rejects with an error (whose `fields` map server messages) */
  onSubmit: (d: ContactData) => Promise<{ message: string }>;
  /** shown under the thank-you (e.g. "Return to homepage") */
  after?: React.ReactNode;
}

export const ContactForm: React.FC<Props> = ({ companyName, onSubmit, after }) => {
  const [d, setD] = useState<ContactData>({
    full_name: '', company_name: companyName && companyName !== 'your organisation' ? companyName : '', designation: '',
    work_email: '', mobile_number: '', area_of_interest: '', additional_requirements: '', consent_given: false,
  });
  const [errs, setErrs] = useState<Partial<Record<Field, string>>>({});
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [msg, setMsg] = useState('');
  const sending = useRef(false);
  const set = (f: Field, v: string | boolean) => {
    setD((x) => ({ ...x, [f]: v }));
    if (errs[f]) setErrs((x) => ({ ...x, [f]: undefined }));
  };

  const submit = async (ev?: React.FormEvent) => {
    ev?.preventDefault();
    if (sending.current || state === 'saved') return;
    const e = checkContact(d);
    setErrs(e);
    if (Object.keys(e).length) return;
    sending.current = true;
    setState('saving');
    try {
      const clean = { ...d, full_name: d.full_name.trim().replace(/\s+/g, ' '), company_name: d.company_name.trim(),
        designation: d.designation.trim(), work_email: d.work_email.trim().toLowerCase(), mobile_number: d.mobile_number.trim(),
        additional_requirements: d.additional_requirements.trim() };
      const r = await onSubmit(clean);
      setMsg(r.message);
      setState('saved');
    } catch (err: any) {
      if (err?.fields) setErrs(err.fields);
      setMsg(err?.message || 'Your details could not be saved.');
      setState('error');
      sending.current = false;
    }
  };

  if (state === 'saved') {
    return (
      <div className="p-6 rounded-2xl bg-nebula-surface-900 border border-nebula-sage/30 text-center space-y-3" data-testid="contact-saved">
        <CheckCircle2 className="w-10 h-10 text-nebula-sage mx-auto" />
        <h2 className="text-2xl font-bold text-white">Thank you, {d.full_name.split(' ')[0]}.</h2>
        <p className="text-nebula-warmgrey">{msg || 'Our team will be in touch.'}</p>
        {after}
      </div>
    );
  }

  const input = (f: Field, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="block">
      <span className="text-[11px] font-mono uppercase tracking-widest text-nebula-coolgrey">{LABELS[f]}</span>
      <input
        {...props}
        value={d[f] as string}
        onChange={(e) => set(f, e.target.value)}
        disabled={state === 'saving'}
        aria-invalid={!!errs[f]}
        data-testid={`contact-${f}`}
        className={`mt-1 w-full px-3.5 py-2.5 rounded-xl bg-nebula-surface-800 border text-white text-base placeholder-nebula-slate focus:outline-none focus:border-nebula-teal ${errs[f] ? 'border-nebula-crimson/70' : 'border-nebula-sage/20'}`}
      />
      {errs[f] && <span className="block mt-1 text-xs text-nebula-blush" data-testid={`contact-error-${f}`}>{errs[f]}</span>}
    </label>
  );

  return (
    <form onSubmit={submit} noValidate className="p-5 sm:p-6 rounded-2xl bg-nebula-surface-900 border border-nebula-blush/25 shadow-xl space-y-4" data-testid="contact-form">
      <div className="grid sm:grid-cols-2 gap-4">
        {input('full_name', { autoComplete: 'name', maxLength: 120 })}
        {input('company_name', { autoComplete: 'organization', maxLength: 160 })}
        {input('designation', { autoComplete: 'organization-title', maxLength: 120 })}
        {input('work_email', { type: 'email', autoComplete: 'email', inputMode: 'email', maxLength: 254 })}
        {input('mobile_number', { type: 'tel', autoComplete: 'tel', inputMode: 'tel', maxLength: 24, placeholder: '+91 98765 43210' })}
        <label className="block">
          <span className="text-[11px] font-mono uppercase tracking-widest text-nebula-coolgrey">{LABELS.area_of_interest}</span>
          <select
            value={d.area_of_interest}
            onChange={(e) => set('area_of_interest', e.target.value)}
            disabled={state === 'saving'}
            data-testid="contact-area_of_interest"
            className={`mt-1 w-full px-3.5 py-2.5 rounded-xl bg-nebula-surface-800 border text-white text-base focus:outline-none focus:border-nebula-teal ${errs.area_of_interest ? 'border-nebula-crimson/70' : 'border-nebula-sage/20'}`}
          >
            <option value="">Choose…</option>
            {CONTACT_INTERESTS.map((x) => <option key={x} value={x}>{x}</option>)}
          </select>
          {errs.area_of_interest && <span className="block mt-1 text-xs text-nebula-blush" data-testid="contact-error-area_of_interest">{errs.area_of_interest}</span>}
        </label>
      </div>
      <label className="block">
        <span className="text-[11px] font-mono uppercase tracking-widest text-nebula-coolgrey">{LABELS.additional_requirements}</span>
        <textarea
          value={d.additional_requirements}
          onChange={(e) => set('additional_requirements', e.target.value)}
          disabled={state === 'saving'}
          rows={2}
          maxLength={2000}
          data-testid="contact-additional_requirements"
          className="mt-1 w-full px-3.5 py-2.5 rounded-xl bg-nebula-surface-800 border border-nebula-sage/20 text-white text-base focus:outline-none focus:border-nebula-teal resize-none"
        />
      </label>
      <label className="flex items-start gap-3 text-sm text-nebula-warmgrey cursor-pointer">
        <input type="checkbox" checked={d.consent_given} onChange={(e) => set('consent_given', e.target.checked)} disabled={state === 'saving'}
          className="mt-1 w-5 h-5 accent-[#3e7f7a]" data-testid="contact-consent_given" />
        <span>I agree to be contacted by the NEBULA team regarding relevant business opportunities.</span>
      </label>
      {errs.consent_given && <p className="text-xs text-nebula-blush" data-testid="contact-error-consent_given">{errs.consent_given}</p>}
      {state === 'error' && (
        <p className="text-sm text-nebula-blush flex items-center gap-2" role="alert" data-testid="contact-failed">
          <RotateCcw className="w-4 h-4" /> {msg} Nothing you typed is lost — please try again.
        </p>
      )}
      <div className="flex items-center justify-between gap-3">
        <p className="text-[11px] text-nebula-slate max-w-md">Used only by the NEBULA team to follow up with you. Never shown on the exhibition screens.</p>
        <button
          type="submit"
          disabled={state === 'saving'}
          data-testid="contact-submit"
          className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-nebula-terracotta hover:bg-nebula-crimson text-white text-sm font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {state === 'saving' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          {state === 'error' ? 'Try again' : 'Send my details'}
        </button>
      </div>
    </form>
  );
};

/** errors from the server, field by field (FastAPI 422) or one message */
export async function contactError(r: Response): Promise<Error & { fields?: Partial<Record<Field, string>> }> {
  const data = await r.json().catch(() => ({}));
  const err = new Error(typeof data?.detail === 'string' ? data.detail : 'Please check the highlighted fields.') as Error & { fields?: Partial<Record<Field, string>> };
  if (Array.isArray(data?.detail)) {
    err.fields = {};
    for (const x of data.detail) {
      const f = x?.loc?.[x.loc.length - 1];
      if (f) err.fields[f as Field] = String(x.msg || '').replace(/^Value error,\s*/, '');
    }
  }
  return err;
}
