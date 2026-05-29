"use client";

import { useState } from "react";
import { clsx } from "clsx";
import type { Product } from "@/lib/types";

const categoryIcon: Record<string, string> = {
  "Food and Beverage": "FB",
  "Beauty/Fashion": "BF",
  "Beauty/Personal Care": "BP",
  Technology: "TX",
  "Medical/Health": "MH",
  "Health/Wellness": "HW",
  Manufacturing: "MF",
  "Lifestyle/Home": "LH",
};

export function ProductVisual({ product, large = false }: { product: Product; large?: boolean }) {
  const [imageFailed, setImageFailed] = useState(false);
  const initials = product.brandName
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();

  const code = categoryIcon[product.category] ?? initials.slice(0, 2);
  const hasRealImage = Boolean(product.imageUrl && !imageFailed);
  const sourceLabels: Record<string, string> = {
    "official-product": "official product",
    "official-site": "official site",
    "official-meta": "official site",
    "official-img": "official site",
    "sharktankseason-img": "show source",
    "sharktankseason-meta": "show source",
    "sharktankseason-brand-card": "show source",
    "brand-visual-placeholder": "brand visual",
  };
  const sourceLabel = product.imageSourceType
    ? sourceLabels[product.imageSourceType] ?? product.imageSourceType.replace(/-/g, " ")
    : "verified image";

  return (
    <div className={clsx("product-visual", large && "large", hasRealImage && "real-photo")}>
      {hasRealImage ? (
        <>
          <img
            src={product.imageUrl}
            alt={product.imageAlt || `${product.brandName} product photo`}
            loading={large ? "eager" : "lazy"}
            referrerPolicy="no-referrer"
            onError={() => setImageFailed(true)}
          />
          <div className="photo-sheen" />
          <span className="photo-source">{sourceLabel}</span>
        </>
      ) : (
        <>
          <div className="visual-orbit" />
          <div className="visual-pack">
            <span>{code}</span>
            <strong>{initials}</strong>
          </div>
          <div className="visual-shelf" />
        </>
      )}
    </div>
  );
}
