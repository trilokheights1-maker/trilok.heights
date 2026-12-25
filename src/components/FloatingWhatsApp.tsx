import React from 'react';
import { MessageCircle } from 'lucide-react';
import { WHATSAPP_URL } from '../types';

export const FloatingWhatsApp: React.FC = () => {
  return (
    <a
      href={WHATSAPP_URL}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Chat on WhatsApp"
      className="fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-40 inline-flex items-center gap-2 rounded-full bg-[#1F7A4D] hover:bg-[#196640] text-white px-4 py-2.5 sm:px-5 sm:py-3 text-xs sm:text-sm font-medium shadow-lg transition-transform duration-200 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F7A4D] focus-visible:ring-offset-2 whitespace-nowrap shrink-0"
    >
      <MessageCircle className="w-4 h-4 sm:w-5 sm:h-5 shrink-0" />
      <span>Chat on WhatsApp</span>
    </a>
  );
};
