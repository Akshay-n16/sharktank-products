export type Product = {
  id: string;
  slug: string;
  brandName: string;
  season: number;
  episode: number;
  pitchNumber: number;
  airDate?: string;
  episodeTitle?: string;
  category: string;
  categorySlug: string;
  shortDescription: string;
  city?: string;
  state?: string;
  officialWebsite?: string;
  founders: string[];
  features: string[];
  editorial?: {
    summary: string;
    productDescription?: string;
    conclusion?: string;
    sourceLabel: string;
    sourceUrl?: string;
    checkedAt: string;
  };
  businessMetrics?: {
    startedIn?: string;
    presenterCount?: number;
    malePresenters?: number;
    femalePresenters?: number;
    transgenderPresenters?: number;
    couplePresenters?: boolean;
    pitchersAverageAge?: string;
    yearlyRevenueLakhs?: number;
    monthlySalesLakhs?: number;
    grossMarginPercent?: number;
    netMarginPercent?: number;
    ebitdaLakhs?: number;
    cashBurn?: string;
    skuCount?: number;
    hasPatents?: boolean | string;
    bootstrapped?: boolean | string;
    partOfMatchoff?: boolean;
  };
  imageUrl?: string;
  imageSourceUrl?: string;
  imageSourceType?: string;
  imageAlt?: string;
  remoteImageUrl?: string;
  cachedImagePath?: string;
  ask: {
    amountLakhs: number;
    equityPercent: number;
    valuationLakhs: number;
  };
  deal: {
    receivedOffer: boolean;
    acceptedOffer: boolean;
    amountLakhs: number;
    equityPercent: number;
    debtLakhs: number;
    debtInterestPercent: number;
    royaltyPercent: number;
    royaltyRecoupedLakhs: number;
    investors: string[];
  };
  commerce: {
    affiliateReady: boolean;
    links: Array<{
      label: string;
      url: string;
      network?: string;
      affiliate: boolean;
      lastCheckedAt?: string;
    }>;
  };
  verification: {
    status: "raw_imported" | "cross_checked" | "brand_verified" | "affiliate_ready";
    sources: Array<{ label: string; url: string; checkedAt: string }>;
  };
};
