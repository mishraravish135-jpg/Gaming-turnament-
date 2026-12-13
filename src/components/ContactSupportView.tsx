import { Headphones, Mail, MessageCircle, Phone, ShieldCheck, Ticket } from 'lucide-react';
import type { SupportSettings } from '../types';
import { PlayerAiAssistant } from './player/PlayerAiAssistant';

interface ContactSupportViewProps {
  supportSettings?: SupportSettings;
  onOpenDashboardSupport: () => void;
}

export function ContactSupportView({
  supportSettings,
  onOpenDashboardSupport,
}: ContactSupportViewProps) {
  const phone = supportSettings?.supportPhone?.trim() || '';
  const whatsapp = supportSettings?.whatsappNumber?.trim() || '';
  const whatsappEnabled = Boolean(supportSettings?.whatsappEnabled) && Boolean(whatsapp);
  const email = supportSettings?.supportEmail?.trim() || '';
  const message =
    supportSettings?.supportMessage?.trim() ||
    'Need help with squad registration, UPI UTR verification, or match lobby support? Reach out using our verified official channels below.';

  const whatsappDigits = whatsapp.replace(/[^\d]/g, '');
  const telHref = phone ? `tel:${phone.replace(/[^\d+]/g, '')}` : '';

  return (
    <div className="mx-auto max-w-[1040px] px-4 sm:px-6 py-8 sm:py-12 space-y-6 pb-16">
      <section className="rounded-2xl border border-[#00D4FF]/30 bg-gradient-to-br from-[#0D1017] via-[#090B12] to-[#110C1D] p-5 sm:p-8 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#00D4FF]">
            <Headphones className="h-4 w-4 shrink-0" />
            <span>BOOYAH ARENA · PLAYER SUPPORT DESK</span>
          </div>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-300">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>Admin-Verified Official Channels</span>
          </span>
        </div>

        <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-white tracking-tight">
          Contact Support
        </h1>

        <p className="text-sm text-slate-300 leading-relaxed max-w-2xl break-words">
          {message}
        </p>
      </section>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Support Mobile Phone */}
        <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-5 flex flex-col justify-between gap-4 min-w-0">
          <div className="space-y-2">
            <div className="h-10 w-10 rounded-lg bg-[#00D4FF]/15 border border-[#00D4FF]/30 flex items-center justify-center text-[#00D4FF]">
              <Phone className="h-5 w-5" />
            </div>
            <h2 className="font-display text-xl font-bold text-white">Support Helpline</h2>
            <p className="text-xs text-slate-400">
              Direct call support for urgent lobby check-in or slot assistance.
            </p>
          </div>
          {phone ? (
            <div className="space-y-2.5">
              <p className="font-mono text-sm font-bold text-white break-all">{phone}</p>
              <a
                href={telHref}
                className="w-auto self-start inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-[#06070B] bg-[#00D4FF] hover:bg-[#38BDF8] rounded-md transition-colors whitespace-nowrap"
              >
                <Phone className="h-3.5 w-3.5" />
                <span>Call Support</span>
              </a>
            </div>
          ) : (
            <p className="text-xs text-slate-500 italic">
              Helpline phone not configured yet by Admin.
            </p>
          )}
        </div>

        {/* WhatsApp Support */}
        <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-5 flex flex-col justify-between gap-4 min-w-0">
          <div className="space-y-2">
            <div className="h-10 w-10 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
              <MessageCircle className="h-5 w-5" />
            </div>
            <h2 className="font-display text-xl font-bold text-white">WhatsApp Desk</h2>
            <p className="text-xs text-slate-400">
              Share UTR screenshots or tournament verification queries on WhatsApp.
            </p>
          </div>
          {whatsappEnabled && whatsappDigits ? (
            <div className="space-y-2.5">
              <p className="font-mono text-sm font-bold text-emerald-300 break-all">{whatsapp}</p>
              <a
                href={`https://wa.me/${whatsappDigits}`}
                target="_blank"
                rel="noopener noreferrer"
                className="w-auto self-start inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-[#06070B] bg-emerald-400 hover:bg-emerald-300 rounded-md transition-colors whitespace-nowrap"
              >
                <MessageCircle className="h-3.5 w-3.5" />
                <span>Chat on WhatsApp</span>
              </a>
            </div>
          ) : (
            <p className="text-xs text-slate-500 italic">
              {supportSettings?.whatsappEnabled === false
                ? 'WhatsApp support is currently disabled by Admin.'
                : 'WhatsApp number not configured yet by Admin.'}
            </p>
          )}
        </div>

        {/* Support Email */}
        <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-5 flex flex-col justify-between gap-4 min-w-0">
          <div className="space-y-2">
            <div className="h-10 w-10 rounded-lg bg-[#A855F7]/15 border border-[#A855F7]/30 flex items-center justify-center text-[#A855F7]">
              <Mail className="h-5 w-5" />
            </div>
            <h2 className="font-display text-xl font-bold text-white">Official Email</h2>
            <p className="text-xs text-slate-400">
              For account disputes, prize settlement follow-ups, and official reports.
            </p>
          </div>
          {email ? (
            <div className="space-y-2.5">
              <p className="font-mono text-sm font-bold text-[#E9D5FF] break-all">{email}</p>
              <a
                href={`mailto:${encodeURIComponent(email)}`}
                className="w-auto self-start inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-white bg-[#A855F7] hover:bg-[#9333EA] rounded-md transition-colors whitespace-nowrap"
              >
                <Mail className="h-3.5 w-3.5" />
                <span>Send Email</span>
              </a>
            </div>
          ) : (
            <p className="text-xs text-slate-500 italic">
              Support email not configured yet by Admin.
            </p>
          )}
        </div>
      </div>

      {/* In-App Support Tickets CTA */}
      <section className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <h3 className="font-display text-xl font-bold text-white flex items-center gap-2">
            <Ticket className="h-4 w-4 text-[#00D4FF] shrink-0" />
            <span>In-App Support Tickets &amp; Match Disputes</span>
          </h3>
          <p className="text-xs text-slate-400">
            Track UTR re-submission notices, registration verification, and support replies inside your Player Dashboard.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenDashboardSupport}
          className="w-auto self-start sm:self-auto px-3.5 py-1.5 text-xs font-bold text-[#06070B] bg-[#00D4FF] hover:bg-[#38BDF8] rounded-md transition-colors whitespace-nowrap shrink-0 text-center"
        >
          Open Dashboard Support
        </button>
      </section>

      {/* Player Communication AI Assistant */}
      <PlayerAiAssistant compact={false} />
    </div>
  );
}
