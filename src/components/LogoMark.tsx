import React from 'react';
import { useNavigate } from 'react-router-dom';
import { LOGO_URL, BUSINESS_NAME } from '../types';

interface LogoMarkProps {
  variant?: 'wordmark' | 'emblem' | 'footer';
  enableAdminTrigger?: boolean;
  className?: string;
}

export const LogoMark: React.FC<LogoMarkProps> = ({
  variant = 'wordmark',
  enableAdminTrigger = false,
  className = '',
}) => {
  const navigate = useNavigate();

  const handleClick = (e: React.MouseEvent) => {
    if (!enableAdminTrigger) return;
    e.preventDefault();
    navigate('/admin');
  };

  if (variant === 'emblem') {
    return (
      <button
        type="button"
        onClick={handleClick}
        className={`relative w-28 h-28 md:w-32 md:h-32 rounded-full overflow-hidden ring-2 ring-[#D9B86A]/85 shadow-2xl bg-[#0B1220] select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E8D097] ${
          enableAdminTrigger ? 'cursor-pointer hover:ring-[#E8D097] transition-all' : ''
        } ${className}`}
        aria-label={BUSINESS_NAME}
      >
        <img
          src={LOGO_URL}
          alt={BUSINESS_NAME}
          className="w-full h-full object-cover scale-[1.04]"
          referrerPolicy="no-referrer"
        />
      </button>
    );
  }

  if (variant === 'footer') {
    return (
      <button
        type="button"
        onClick={handleClick}
        className={`inline-flex items-center gap-3 text-left select-none cursor-pointer focus:outline-none ${className}`}
        aria-label={BUSINESS_NAME}
      >
        <span className="w-12 h-12 rounded-full overflow-hidden ring-1 ring-[#C9A14A]/70 bg-[#0B1220] shrink-0 block">
          <img
            src={LOGO_URL}
            alt={BUSINESS_NAME}
            className="w-full h-full object-cover scale-[1.04]"
            referrerPolicy="no-referrer"
          />
        </span>
        <span className="font-display text-2xl font-semibold tracking-wider text-white whitespace-nowrap">
          {BUSINESS_NAME}
        </span>
      </button>
    );
  }

  // Header brand lockup: circular logo right next to TRILOK HEIGHTS title, single tap opens Admin
  return (
    <button
      type="button"
      onClick={handleClick}
      className={`inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 select-none cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C9A14A] ${className}`}
      aria-label={BUSINESS_NAME}
    >
      <span className="w-9 h-9 rounded-full overflow-hidden ring-1 ring-[#C9A14A]/80 bg-[#0B1220] shrink-0 block shadow-xs">
        <img
          src={LOGO_URL}
          alt=""
          className="w-full h-full object-cover scale-[1.04]"
          referrerPolicy="no-referrer"
        />
      </span>
      <span className="font-display text-xl md:text-2xl font-semibold tracking-[0.08em] leading-none">
        {BUSINESS_NAME}
      </span>
    </button>
  );
};
