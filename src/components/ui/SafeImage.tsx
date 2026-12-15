"use client";

import React, { useState } from "react";
import { FALLBACK_FOOD_IMAGE } from "@/lib/format";

interface SafeImageProps {
  src?: string | null;
  alt: string;
  className?: string;
}

export function SafeImage({ src, alt, className = "" }: SafeImageProps) {
  const [failed, setFailed] = useState(false);
  const resolved = !failed && src && src.trim().length > 0 ? src : FALLBACK_FOOD_IMAGE;

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={resolved}
      alt={alt}
      className={className}
      loading="lazy"
      onError={() => setFailed(true)}
    />
  );
}
