'use client';

import React from 'react';
import Image from 'next/image';

interface BrandLogoProps {
  className?: string;
  priority?: boolean;
  alt?: string;
}

export function BrandLogo({
  className = 'h-8 w-auto rounded-md object-contain',
  priority = false,
  alt = 'YOOYA',
}: BrandLogoProps) {
  return (
    <Image
      src="/images/logo/photo_1_2026-12-01_00-46-53.jpg"
      alt={alt}
      width={1280}
      height={441}
      priority={priority}
      className={className}
    />
  );
}
