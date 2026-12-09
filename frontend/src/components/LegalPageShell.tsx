import React from 'react';
import { Link } from 'react-router-dom';

export type LegalLang = 'id' | 'en';

interface LegalPageShellProps {
  lang: LegalLang;
  onLangChange: (lang: LegalLang) => void;
  otherLinkTo: '/terms' | '/privacy';
  otherLinkLabel: string;
  backLabel: string;
  children: React.ReactNode;
}

export const LegalPageShell: React.FC<LegalPageShellProps> = ({
  lang,
  onLangChange,
  otherLinkTo,
  otherLinkLabel,
  backLabel,
  children,
}) => {
  return (
    <div className="min-h-screen bg-white text-[#18181B]">
      <header className="border-b border-[#E5E7EB]">
        <div className="max-w-2xl mx-auto px-6 py-5 flex flex-wrap items-center justify-between gap-4">
          <Link to="/login" className="inline-flex items-center">
            <img
              src="/chryspar-wordmark.webp"
              alt="Chryspar"
              className="h-7 w-auto object-contain brightness-0"
            />
          </Link>

          <div className="flex items-center gap-4 text-sm">
            <Link to={otherLinkTo} className="text-[#52525B] hover:text-[#18181B] underline-offset-4 hover:underline">
              {otherLinkLabel}
            </Link>
            <Link to="/login" className="text-[#52525B] hover:text-[#18181B] underline-offset-4 hover:underline">
              {backLabel}
            </Link>
            <div className="inline-flex border border-[#E5E7EB] rounded-lg overflow-hidden text-xs font-medium">
              <button
                type="button"
                onClick={() => onLangChange('id')}
                className={`px-2.5 py-1 transition-colors ${
                  lang === 'id' ? 'bg-[#18181B] text-white' : 'bg-white text-[#52525B] hover:text-[#18181B]'
                }`}
              >
                ID
              </button>
              <button
                type="button"
                onClick={() => onLangChange('en')}
                className={`px-2.5 py-1 transition-colors ${
                  lang === 'en' ? 'bg-[#18181B] text-white' : 'bg-white text-[#52525B] hover:text-[#18181B]'
                }`}
              >
                EN
              </button>
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-2xl mx-auto px-6 py-10">
        {children}
      </main>
    </div>
  );
};
