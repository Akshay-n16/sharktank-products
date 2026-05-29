# Tank Finds India

An independent Shark Tank India product directory and affiliate-ready website.

## What Is Built

- Next.js App Router website with TypeScript.
- Searchable product directory using the local Shark Tank India seed data.
- Filters for season, category, deal status, and sorting.
- Product detail pages for all imported pitches.
- Deal status, original ask, funding shown, equity, investors, and official outbound links.
- Product images for every imported product, cached locally under `public/product-images/`.
- Generated cinematic hero asset in `public/assets/tank-finds-hero.png`.
- Affiliate disclosure and independence disclaimer.

## Data

The app reads normalized product data from:

```text
src/data/products.json
```

The source export and refresh script are:

```text
data/raw/sharktank-rocks-pitches.json
scripts/fetch-sharktank-rocks.ps1
```

Current data is a broad seed import. Founder names, real product photos, and affiliate links should be added through a second enrichment pass before publishing.

Product image enrichment is handled by:

```text
scripts/enrich-product-images.mjs
scripts/fill-missing-product-images.mjs
scripts/validate-product-images.mjs
scripts/cache-product-images.mjs
```

The pipeline first visits official product/brand websites from the seed data and extracts OpenGraph, Twitter card, JSON-LD product, and visible image candidates. Missing entries are filled with public photo fallbacks, then every image is cached locally so the website does not depend on third-party hotlink availability at render time.

## Run Locally

```bash
npm install
npm run dev -- --hostname 127.0.0.1 -p 3002
```

Open:

```text
http://127.0.0.1:3002
```

## Verify

```bash
npm run build
```

The latest verified build statically generated 702 product detail pages.
