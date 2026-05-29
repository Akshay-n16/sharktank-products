# Codex Build Prompt

Build an SEO-friendly affiliate directory website for products and brands featured on Shark Tank India.

Use this repository as the starting point. The initial structured data is in `data/processed/sharktank-india-products-seed.csv`, generated from `data/raw/sharktank-rocks-pitches.json`. Treat it as a baseline dataset, not as fully verified editorial copy.

## Product Goal

Create a useful independent directory where users can search Shark Tank India products, understand what each product does, see the pitch/deal information, and click a buy/affiliate link where available.

## Tech Stack

- Next.js App Router with TypeScript.
- Tailwind CSS.
- Use local JSON/CSV data for the MVP. Design the code so it can later move to Postgres/Supabase.
- Use static generation or ISR-friendly pages for SEO.
- Add schema.org structured data for product/detail pages where enough data exists.

## Required Pages

1. Home page
   - Search bar.
   - Season filters.
   - Category highlights.
   - Featured affiliate-ready products.

2. Product listing page
   - Filter by season, category, deal status, shark, and buy availability.
   - Sort by season/episode, deal amount, and brand name.
   - Product cards with brand name, product summary, season/episode, deal badge, and buy button if available.

3. Product detail page
   - Brand/product name.
   - Product image area with fallback.
   - Product description and feature bullets.
   - Founder names if available.
   - Season, episode, air date, pitch number.
   - Original ask, valuation requested, offer/deal status, final deal amount/equity/debt/royalty.
   - Sharks/investors involved.
   - Official website link.
   - Affiliate/buy links section.
   - Source notes and a disclaimer that the site is independent and not affiliated with Shark Tank India or SonyLIV.

4. Season pages
   - `/season/1`, `/season/2`, etc.
   - Summary cards and product list.

5. Category pages
   - SEO-friendly pages like `/category/food-and-beverage`.

6. Legal pages
   - Affiliate disclosure.
   - Privacy policy placeholder.
   - Trademark/independence disclaimer.

## Data Model

Normalize the seed data into this shape:

```ts
type Product = {
  id: string;
  slug: string;
  brandName: string;
  productName?: string;
  season: number;
  episode: number;
  pitchNumber?: number;
  airDate?: string;
  episodeTitle?: string;
  category?: string;
  shortDescription: string;
  features: string[];
  founders: string[];
  city?: string;
  state?: string;
  officialWebsite?: string;
  imageUrl?: string;
  ask: {
    amountLakhs?: number;
    equityPercent?: number;
    valuationLakhs?: number;
  };
  deal: {
    receivedOffer: boolean;
    acceptedOffer: boolean;
    amountLakhs?: number;
    equityPercent?: number;
    debtLakhs?: number;
    debtInterestPercent?: number;
    royaltyPercent?: number;
    royaltyRecoupedLakhs?: number;
    investors: string[];
    note?: string;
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
```

## UX Direction

Make the site feel like a practical shopping and research tool, not a marketing landing page. Use dense but clean lists, clear filters, fast search, and trustworthy source/disclaimer presentation. Keep cards compact. Do not overuse decorative gradients. Use accessible buttons and badges.

## Accuracy Rules

- Phrase funding as "Deal shown/accepted on the show" unless independently verified as closed.
- Keep source URLs on every product.
- Do not scrape SonyLIV gated content or copy episode stills as product photos.
- Use official brand or marketplace images where allowed; otherwise show a neutral fallback.
- Add visible affiliate disclosure near buy links and in the footer.

## MVP Acceptance Criteria

- The site can render all imported pitches from the seed CSV.
- Search and filters work without a backend.
- Every product has a stable SEO slug and detail page.
- Deal/no-deal status is clear.
- Missing founders/images/affiliate links are displayed gracefully.
- Build, lint, and basic browser smoke test pass.
