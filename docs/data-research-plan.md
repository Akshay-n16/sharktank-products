# Shark Tank India Product Data Plan

Goal: build a verified, affiliate-ready product directory for brands featured on Shark Tank India.

## Data Layers

1. Pitch facts
   - Season, episode, pitch number, air date, brand name, product summary, category.
   - Original ask, valuation, whether an offer was received, whether a deal was accepted, deal amount, equity, debt, royalty, and sharks involved.

2. Brand facts
   - Founder names, brand website, social links, city/state, current status, product availability.

3. Commerce facts
   - Product image URL, product variants, selling platforms, affiliate network, affiliate URL, price, stock status, last checked date.

4. Editorial facts
   - Short description, feature bullets, buying guide copy, source notes, verification status.

## Sources To Use

- `https://sharktank.rocks/api/pitches` for a broad structured baseline across seasons.
- SharkTankSeason company pages for per-company pages, images, websites, pitch summaries, ask/deal text, and investor names.
- Shark Tank India Wiki/Fandom for episode-by-episode cross-checking.
- SonyLIV/SET India episode pages or official clips only for manual verification. Do not scrape gated video or copy copyrighted episode stills.
- Official brand websites and marketplace pages for product images, founder names, current product features, and buy links.

## Verification Statuses

- `raw_imported`: imported from a public dataset, not yet checked.
- `cross_checked`: pitch/deal details match at least two public sources.
- `brand_verified`: product/founder/details confirmed from official brand or marketplace source.
- `affiliate_ready`: product has a valid affiliate or trackable outbound buy link plus disclosure text.

## Important Caveats

- Treat show deals as "deal shown/accepted on the show" unless a source confirms the deal closed after filming.
- Different sources count pitches differently because unseen, gateway, and special episodes may be included or excluded.
- Product photos should come from official brand/marketplace sources with attribution or be stored only when usage rights are acceptable.
- Avoid presenting the site as official Shark Tank India or SonyLIV property.
