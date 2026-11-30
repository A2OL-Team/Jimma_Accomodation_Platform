'use client';

import React, { useEffect, useState, useRef } from 'react';
import Image from 'next/image';

// Expected images placed in public/images/hero/*.jpg
const images = [
  '/images/hero/jimma-1.jpg',
  '/images/hero/jimma-2.jpg',
];

export const HeroCarousel: React.FC = () => {
  const [index, setIndex] = useState(0);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const next = () => setIndex((i) => (i + 1) % images.length);
  const prev = () => setIndex((i) => (i - 1 + images.length) % images.length);

  useEffect(() => {
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (prefersReduced.matches) return;
    timeoutRef.current = setTimeout(() => {
      setIndex((i) => (i + 1) % images.length);
    }, 5000);
    return () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    };
  }, [index]);

  return (
    <div className="relative h-64 w-full overflow-hidden bg-forest-green md:h-96 lg:h-[480px]">
      {images.map((src, i) =>
        failedImages[src] ? null : (
          <Image
            key={src}
            src={src}
            alt="Jimma accommodation landscape"
            fill
            priority={i === 0}
            sizes="100vw"
            className={`object-cover transition-opacity duration-1000 ${
              i === index ? 'opacity-100' : 'opacity-0'
            }`}
            onError={() => {
              setFailedImages((prevFailed) => ({ ...prevFailed, [src]: true }));
            }}
          />
        )
      )}
      {/* Subtle forest-green brand overlay */}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-forest-green/25 via-transparent to-forest-green/45" />

      {/* Navigation arrows */}
      <button
        type="button"
        aria-label="Previous slide"
        className="absolute left-3 top-1/2 -translate-y-1/2 rounded-full bg-white/80 px-3 py-1.5 text-lg font-semibold text-forest-green shadow-sm transition hover:bg-white focus:outline-none focus:ring-2 focus:ring-white sm:left-4"
        onClick={prev}
      >
        ‹
      </button>
      <button
        type="button"
        aria-label="Next slide"
        className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full bg-white/80 px-3 py-1.5 text-lg font-semibold text-forest-green shadow-sm transition hover:bg-white focus:outline-none focus:ring-2 focus:ring-white sm:right-4"
        onClick={next}
      >
        ›
      </button>

      {/* Dot indicators */}
      <div className="absolute bottom-4 left-1/2 flex -translate-x-1/2 space-x-2">
        {images.map((_, i) => (
          <button
            key={i}
            type="button"
            aria-label={`Slide ${i + 1}`}
            className={`h-2.5 w-2.5 rounded-full transition ${
              i === index ? 'bg-white scale-110' : 'bg-white/50 hover:bg-white/75'
            }`}
            onClick={() => setIndex(i)}
          />
        ))}
      </div>
    </div>
  );
};
