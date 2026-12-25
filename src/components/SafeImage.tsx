import React, { useState } from 'react';
import { Building2 } from 'lucide-react';
import { safeExternalUrl } from '../lib/firebase';

interface SafeImageProps {
  src: string;
  alt: string;
  className?: string;
  loading?: 'lazy' | 'eager';
}

export const SafeImage: React.FC<SafeImageProps> = ({
  src,
  alt,
  className = '',
  loading = 'lazy',
}) => {
  const [failed, setFailed] = useState(false);
  const safeSrc = safeExternalUrl(src);

  if (failed || !safeSrc || safeSrc === '#') {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#F1EFEA] to-[#E5E2DC] dark:from-[#131C31] dark:to-[#0B1220] text-[#64748B] dark:text-[#94A3B8] p-6 text-center ${className}`}
      >
        <Building2 className="w-8 h-8 text-[#A87E2D] dark:text-[#D9B86A] opacity-80" />
        <span className="mt-2 text-xs font-medium line-clamp-2">{alt}</span>
      </div>
    );
  }

  return (
    <img
      src={safeSrc}
      alt={alt}
      loading={loading}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
};
