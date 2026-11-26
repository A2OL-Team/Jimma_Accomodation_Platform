import React, { useEffect, useState, useRef } from "react";

// Expected images placed in public/images/hero/*.jpg or .png
const images = [
  "/images/hero/jimma-1.jpg",
  "/images/hero/jimma-2.jpg",
  "/images/hero/jimma-3.jpg",
];

export const HeroCarousel: React.FC = () => {
  const [index, setIndex] = useState(0);
  const timeoutRef = useRef<NodeJS.Timeout | null>(null);

  const next = () => setIndex((i) => (i + 1) % images.length);
  const prev = () => setIndex((i) => (i - 1 + images.length) % images.length);

  useEffect(() => {
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (prefersReduced.matches) return;
    timeoutRef.current = setTimeout(next, 5000);
    return () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    };
  }, [index]);

  return (
    <div className="relative h-64 md:h-96 lg:h-[500px] overflow-hidden">
      {images.map((src, i) => (
        <img
          key={src}
          src={src}
          alt="" // decorative
          className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-1000 ${i === index ? "opacity-100" : "opacity-0"}`}
          onError={(e) => {
            // fallback to brand colour background if image missing
            (e.target as HTMLImageElement).style.display = "none";
          }}
        />
      ))}
      {/* overlay for brand colour */}
      <div className="absolute inset-0 bg-[var(--color-forest-green)] opacity-30" />
      {/* navigation arrows */}
      <button
        aria-label="Previous slide"
        className="absolute left-4 top-1/2 -translate-y-1/2 rounded-full bg-white/70 p-2 hover:bg-white"
        onClick={prev}
      >
        ‹
      </button>
      <button
        aria-label="Next slide"
        className="absolute right-4 top-1/2 -translate-y-1/2 rounded-full bg-white/70 p-2 hover:bg-white"
        onClick={next}
      >
        ›
      </button>
      {/* dot indicators */}
      <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex space-x-2">
        {images.map((_, i) => (
          <button
            key={i}
            aria-label={`Slide ${i + 1}`}
            className={`h-2 w-2 rounded-full ${i === index ? "bg-white" : "bg-white/50"}`}
            onClick={() => setIndex(i)}
          />
        ))}
      </div>
    </div>
  );
};
