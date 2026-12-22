import React, { useEffect, useState } from 'react';
import { Check, Mail } from 'lucide-react';
import nabardLogo from '../assets/images/nabard.svg';
import misteoLogo from '../assets/images/misteo.png';
import imdLogo from '../assets/images/imd.png';
import { useI18n } from '../i18n';

// The NABARD, IMD and mistEO logos in their own colours, and the DiCRA copyright worded as on the DiCRA home page.
// Box sizes keep each logo's own proportions (NABARD 44 by 57, mistEO 480 by 94, IMD 200 by 350). IMD's is the file
// mausam.imd.gov.in serves, whole: the lion capital above the seal is part of the logo, and a crop of it is not IMD's logo.
// The support address is the one on the DiCRA home page, with an icon and no label so it needs no translation.
const SUPPORT = 'dicra.support@nabard.org';

export const SiteFooter: React.FC = () => {
  const { t } = useI18n();
  // A mailto link does nothing on a computer with no mail app set up, so a click also copies the address and says so.
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 4000);
    return () => window.clearTimeout(timer);
  }, [copied]);
  const copy = () => {
    navigator.clipboard?.writeText(SUPPORT).then(() => setCopied(true), () => undefined); // refused: the address is still on screen
  };

  return (
    <footer className="max-w-7xl mx-auto px-4 sm:px-6 mt-10">
      <div className="flex flex-col sm:flex-row items-center justify-between gap-4 border-t border-olive/15 pt-6 text-xs text-slate">
        <div className="flex flex-col items-center sm:items-start gap-3">
          <div className="flex items-center gap-5">
            <a href="https://www.nabard.org/" target="_blank" rel="noopener noreferrer" className="shrink-0">
              <img src={nabardLogo} alt="NABARD" className="block h-11 w-[34px]" />
            </a>
            <span className="h-9 w-px bg-ashgray" aria-hidden="true" />
            <a href="https://mausam.imd.gov.in/" target="_blank" rel="noopener noreferrer" className="shrink-0">
              <img src={imdLogo} alt="India Meteorological Department" className="block h-16 w-[37px]" />
            </a>
            <span className="h-9 w-px bg-ashgray" aria-hidden="true" />
            <a href="https://misteo.co/" target="_blank" rel="noopener noreferrer" className="shrink-0">
              <img src={misteoLogo} alt="mistEO" className="block h-6 w-[123px]" />
            </a>
          </div>
          <p className="text-center sm:text-start">{t('footer.dataSource')}</p>
        </div>
        <div className="flex flex-col items-center sm:items-end gap-1.5">
          <a
            href={`mailto:${SUPPORT}`}
            onClick={copy}
            dir="ltr"
            className="inline-flex items-center gap-1.5 text-olive hover:text-terracotta transition-colors"
          >
            <Mail size={14} aria-hidden="true" />
            {SUPPORT}
          </a>
          {/* always in the page so a screen reader hears the change; it takes room only while it has words */}
          <p role="status" className={copied ? 'inline-flex items-center gap-1 font-semibold text-success' : 'sr-only'}>
            {copied && <Check size={14} aria-hidden="true" />}
            {copied ? t('footer.copied') : ''}
          </p>
          <p className="text-center sm:text-end">{t('footer.copyright', { year: new Date().getFullYear() })}</p>
        </div>
      </div>
    </footer>
  );
};
