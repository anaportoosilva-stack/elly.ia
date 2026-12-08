import React from 'react';
import { Sparkles } from 'lucide-react';

interface EllyLogoProps {
  size?: 'sm' | 'md' | 'lg';
}

export const EllyLogo: React.FC<EllyLogoProps> = ({ size = 'md' }) => {
  const textSize =
    size === 'lg' ? 'text-3xl' : size === 'sm' ? 'text-xl' : 'text-2xl';
  const iconSize = size === 'lg' ? 'h-5 w-5' : 'h-4 w-4';

  return (
    <span className={`inline-flex items-center gap-1.5 font-editorial font-semibold tracking-wide whitespace-nowrap shrink-0 ${textSize}`}>
      <Sparkles className={`${iconSize} text-purple-400`} aria-hidden="true" />
      <span className="bg-gradient-to-r from-[#F5F2FA] via-[#E9D5FF] to-[#A855F7] bg-clip-text text-transparent">
        ELLY<span className="text-purple-400">.ia</span>
      </span>
    </span>
  );
};
