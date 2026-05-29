import * as cheerio from "cheerio";
import fs from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const productsPath = path.join(root, "src", "data", "products.json");
const rawPath = path.join(root, "data", "raw", "sharktank-rocks-pitches.json");
const reportPath = path.join(root, "data", "processed", "product-detail-enrichment-report.json");

const products = JSON.parse(await fs.readFile(productsPath, "utf8"));
const rawText = (await fs.readFile(rawPath, "utf8")).replace(/^\uFEFF/, "");
const rawPayload = JSON.parse(rawText);
const rawRows = Array.isArray(rawPayload) ? rawPayload : rawPayload.data || [];

const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36";

function normalizeKey(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "")
    .trim();
}

function cleanText(value) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .replace(/\u00a0/g, " ")
    .trim();
}

function valueOrUndefined(value) {
  if (value === "" || value === null || value === undefined) return undefined;
  return value;
}

function rawKey(row) {
  return `${row.seasonNumber}-${row.episodeNumber}-${row.pitchNumber}-${normalizeKey(row.startupName)}`;
}

function productRawKey(product) {
  return `${product.season}-${product.episode}-${product.pitchNumber}-${normalizeKey(product.brandName)}`;
}

function setBusinessMetrics(product, row) {
  product.businessMetrics = {
    startedIn: valueOrUndefined(row.startedIn),
    presenterCount: valueOrUndefined(row.numberOfPresenters),
    malePresenters: valueOrUndefined(row.malePresenters),
    femalePresenters: valueOrUndefined(row.femalePresenters),
    transgenderPresenters: valueOrUndefined(row.transgenderPresenters),
    couplePresenters: valueOrUndefined(row.couplePresenters),
    pitchersAverageAge: valueOrUndefined(row.pitchersAverageAge),
    yearlyRevenueLakhs: valueOrUndefined(row.yearlyRevenue),
    monthlySalesLakhs: valueOrUndefined(row.monthlySales),
    grossMarginPercent: valueOrUndefined(row.grossMargin),
    netMarginPercent: valueOrUndefined(row.netMargin),
    ebitdaLakhs: valueOrUndefined(row.ebitda),
    cashBurn: valueOrUndefined(row.cashBurn),
    skuCount: valueOrUndefined(row.skus),
    hasPatents: valueOrUndefined(row.hasPatents),
    bootstrapped: valueOrUndefined(row.bootstrapped),
    partOfMatchoff: valueOrUndefined(row.partOfMatchoff),
  };
}

async function fetchText(url) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      redirect: "follow",
      headers: {
        "user-agent": USER_AGENT,
        accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "accept-language": "en-US,en;q=0.9",
      },
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.text();
  } finally {
    clearTimeout(timeout);
  }
}

async function loadSitemapUrls() {
  const index = await fetchText("https://sharktank-india.com/sitemap.xml");
  const sitemapUrls = [...index.matchAll(/<loc>(.*?)<\/loc>/g)]
    .map((match) => match[1])
    .filter((url) => /post-sitemap\d+\.xml$/.test(url));

  const urls = [];
  for (const sitemapUrl of sitemapUrls) {
    const xml = await fetchText(sitemapUrl);
    for (const block of xml.matchAll(/<url>([\s\S]*?)<\/url>/g)) {
      const loc = block[1].match(/<loc>(.*?)<\/loc>/)?.[1];
      if (!loc || loc.endsWith("/latest/")) continue;
      urls.push(loc);
    }
  }
  return [...new Set(urls)];
}

function extractValue(paragraphs, labelPattern) {
  const regex = new RegExp(`^(?:${labelPattern})\\s*:\\s*(.+)$`, "i");
  const direct = paragraphs.find((paragraph) => regex.test(paragraph));
  if (direct) return cleanText(direct.match(regex)?.[1] || "");

  const joined = paragraphs.join(" ");
  const inline = joined.match(new RegExp(`(?:${labelPattern})\\s*:\\s*(.*?)(?=\\s(?:Company Name|Founder|Founders|Co-Founder|City|Product|Highlights|Pitch Details|Ask|Deal|Investors|Conclusion)\\s*:|\\s(?:Highlights|Pitch Details)\\b|$)`, "i"));
  return cleanText(inline?.[1] || "");
}

function splitFounders(value) {
  if (!value) return [];
  return value
    .replace(/\b(co-?founders?|founders?)\b/gi, "")
    .split(/,| and | & |\+|\//i)
    .map((name) => cleanText(name).replace(/^[-:]+|[-:]+$/g, ""))
    .filter((name) => name.length > 1 && !/^(na|n\/a|not disclosed|no deal)$/i.test(name))
    .slice(0, 8);
}

function splitHighlights(paragraphs) {
  const start = paragraphs.findIndex((paragraph) => /^highlights$/i.test(paragraph));
  if (start === -1) return [];
  const output = [];
  for (const paragraph of paragraphs.slice(start + 1)) {
    if (/^(pitch details|ask:|deal:|investors:|conclusion:|key takeaways|comment)$/i.test(paragraph)) break;
    const pieces = paragraph
      .replace(/(\d+)\.\s*/g, "\n$1. ")
      .split(/\n+/)
      .map((item) => cleanText(item).replace(/^\d+\.\s*/, ""))
      .filter(Boolean);
    output.push(...pieces);
  }
  return output.filter((item) => item.length > 8).slice(0, 8);
}

function parseArticle(url, html) {
  const $ = cheerio.load(html);
  const title = cleanText($("h1").first().text() || $("title").text());
  const paragraphs = $("article p, main p, .entry-content p")
    .map((_, element) => cleanText($(element).text()))
    .get()
    .filter((paragraph) => paragraph && !/^comment$/i.test(paragraph) && !/^save my name/i.test(paragraph));

  const companyName = extractValue(paragraphs, "Company Name");
  const founderText = extractValue(paragraphs, "Founders?|Co-Founder(?:s)?|Founder(?:s)? / Co-Founder(?:s)?");
  const productDescription = extractValue(paragraphs, "Product");
  const city = extractValue(paragraphs, "City");
  const conclusion = extractValue(paragraphs, "Conclusion");
  const summary =
    paragraphs.find(
      (paragraph) =>
        paragraph.length > 60 &&
        !/^(company name|founder|city|product|highlights|pitch details|ask:|deal:|investors:|conclusion:)/i.test(paragraph),
    ) || "";

  return {
    url,
    title,
    companyName,
    founders: splitFounders(founderText),
    productDescription,
    city,
    summary,
    highlights: splitHighlights(paragraphs),
    conclusion,
  };
}

async function runPool(items, worker, size) {
  const results = [];
  let index = 0;
  async function next() {
    while (index < items.length) {
      const current = index++;
      results[current] = await worker(items[current], current);
      if ((current + 1) % 40 === 0) process.stdout.write(`Fetched ${current + 1}/${items.length}\n`);
    }
  }
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, next));
  return results;
}

function fallbackSummary(product) {
  const location = [product.city, product.state].filter(Boolean).join(", ");
  const dealText = product.deal.acceptedOffer
    ? `The pitch shows an accepted deal of ${product.deal.amountLakhs} lakhs for ${product.deal.equityPercent}% equity.`
    : product.deal.receivedOffer
      ? "The pitch received an offer on the show, but no accepted deal is recorded in the current dataset."
      : "The current dataset records no accepted deal for this pitch.";
  return `${product.brandName} appeared on Shark Tank India Season ${product.season}, Episode ${product.episode} with ${product.shortDescription.toLowerCase()}. ${location ? `The brand is listed from ${location}. ` : ""}${dealText}`;
}

function fallbackHighlights(product) {
  const highlights = [];
  if (product.shortDescription) highlights.push(`Product focus: ${product.shortDescription}.`);
  if (product.category) highlights.push(`Category: ${product.category}.`);
  if (product.officialWebsite) highlights.push("Official website is available for follow-up and commerce-link research.");
  if (product.ask.amountLakhs) {
    highlights.push(`Original ask: ${product.ask.amountLakhs} lakhs for ${product.ask.equityPercent}% equity.`);
  }
  return highlights;
}

const rawByKey = new Map(rawRows.map((row) => [rawKey(row), row]));
const rawByBrand = new Map(rawRows.map((row) => [normalizeKey(row.startupName), row]));

for (const product of products) {
  const row = rawByKey.get(productRawKey(product)) || rawByBrand.get(normalizeKey(product.brandName));
  if (row) setBusinessMetrics(product, row);
}

const sitemapUrls = await loadSitemapUrls();
const scraped = (
  await runPool(
    sitemapUrls,
    async (url) => {
      try {
        return parseArticle(url, await fetchText(url));
      } catch (error) {
        return { url, error: error instanceof Error ? error.message : String(error) };
      }
    },
    8,
  )
).filter((item) => item && !item.error && item.companyName);

const detailsByCompany = new Map();
for (const item of scraped) {
  detailsByCompany.set(normalizeKey(item.companyName), item);
}

const detailReport = [];
const today = new Date().toISOString().slice(0, 10);

for (const product of products) {
  const detail = detailsByCompany.get(normalizeKey(product.brandName));

  if (detail) {
    product.founders = detail.founders;
    if (detail.productDescription) product.shortDescription = detail.productDescription;
    if (detail.city && !product.city) product.city = detail.city;
    product.features = detail.highlights.length ? detail.highlights : fallbackHighlights(product);
    product.editorial = {
      summary: detail.summary || fallbackSummary(product),
      productDescription: detail.productDescription || product.shortDescription,
      conclusion: detail.conclusion || undefined,
      sourceLabel: "sharktank-india.com",
      sourceUrl: detail.url,
      checkedAt: today,
    };
    product.verification.sources = [
      ...product.verification.sources.filter((source) => source.url !== detail.url),
      { label: "SharkTank-India article", url: detail.url, checkedAt: today },
    ];
    detailReport.push({ slug: product.slug, brandName: product.brandName, status: "enriched", founders: product.founders.length, features: product.features.length, sourceUrl: detail.url });
  } else {
    product.features = product.features?.length ? product.features : fallbackHighlights(product);
    product.editorial = product.editorial || {
      summary: fallbackSummary(product),
      productDescription: product.shortDescription,
      sourceLabel: "Local dataset summary",
      sourceUrl: "",
      checkedAt: today,
    };
    detailReport.push({ slug: product.slug, brandName: product.brandName, status: "fallback-summary" });
  }
}

await fs.writeFile(productsPath, `${JSON.stringify(products, null, 2)}\n`);
await fs.mkdir(path.dirname(reportPath), { recursive: true });
await fs.writeFile(reportPath, `${JSON.stringify({ sitemapUrls: sitemapUrls.length, scraped: scraped.length, products: detailReport }, null, 2)}\n`);

const summary = detailReport.reduce((acc, item) => {
  acc[item.status] = (acc[item.status] ?? 0) + 1;
  return acc;
}, {});

console.log(
  JSON.stringify(
    {
      summary,
      sitemapUrls: sitemapUrls.length,
      scraped: scraped.length,
      productsWithFounders: products.filter((product) => product.founders?.length).length,
      productsWithFeatures: products.filter((product) => product.features?.length).length,
      productsWithEditorial: products.filter((product) => product.editorial?.summary).length,
      report: reportPath,
    },
    null,
    2,
  ),
);
