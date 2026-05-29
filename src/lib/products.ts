import productsJson from "@/data/products.json";
import type { Product } from "./types";

export const products = productsJson as Product[];

export const seasons = [...new Set(products.map((product) => product.season))]
  .filter(Boolean)
  .sort((a, b) => a - b);

export const categories = [...new Set(products.map((product) => product.category))]
  .filter(Boolean)
  .sort((a, b) => a.localeCompare(b));

export function formatLakhs(value?: number) {
  if (!value) return "NA";
  if (value >= 100) {
    const crores = value / 100;
    return `Rs ${Number.isInteger(crores) ? crores : crores.toFixed(1)} Cr`;
  }
  return `Rs ${value.toLocaleString("en-IN")} L`;
}

export function formatPercent(value?: number) {
  if (!value) return "0%";
  return `${Number.isInteger(value) ? value : value.toFixed(2)}%`;
}

export function getDealLabel(product: Product) {
  if (product.deal.acceptedOffer) return "Deal accepted";
  if (product.deal.receivedOffer) return "Offer received";
  return "No deal";
}

export function getInvestors(product: Product) {
  return product.deal.investors.length ? product.deal.investors : ["Not disclosed"];
}

export function getProductBySlug(slug: string) {
  return products.find((product) => product.slug === slug);
}

export function getStats() {
  const deals = products.filter((product) => product.deal.acceptedOffer);
  const totalInvested = deals.reduce((sum, product) => sum + product.deal.amountLakhs, 0);
  return {
    total: products.length,
    deals: deals.length,
    totalInvested,
    categories: categories.length,
    seasons: seasons.length,
  };
}

export function getFeaturedProducts() {
  return products
    .filter((product) => product.deal.acceptedOffer && product.officialWebsite)
    .sort((a, b) => b.deal.amountLakhs - a.deal.amountLakhs)
    .slice(0, 8);
}
