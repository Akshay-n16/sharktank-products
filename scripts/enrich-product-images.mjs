import * as cheerio from "cheerio";
import fs from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const productsPath = path.join(root, "src", "data", "products.json");
const outReportPath = path.join(root, "data", "processed", "product-image-enrichment-report.json");

const products = JSON.parse(await fs.readFile(productsPath, "utf8"));

const options = parseArgs(process.argv.slice(2));
const concurrency = Number(options.concurrency ?? 18);
const limit = options.limit ? Number(options.limit) : products.length;
const force = Boolean(options.force);

const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36";

const BAD_IMAGE_HINTS = [
  "logo",
  "favicon",
  "icon",
  "sprite",
  "loader",
  "placeholder",
  "blank",
  "avatar",
  "payment",
  "whatsapp",
  "facebook",
  "instagram",
  "linkedin",
  "youtube",
  "twitter",
  "x-logo",
  "seal",
  "badge",
  "footer",
];

const GOOD_IMAGE_HINTS = [
  "product",
  "shop",
  "pack",
  "packaging",
  "catalog",
  "collection",
  "featured",
  "hero",
  "banner",
  "momo",
  "snack",
  "food",
  "bottle",
  "cream",
  "serum",
  "shirt",
  "bag",
  "device",
  "kit",
  "box",
];

const INTERNAL_LINK_HINTS = [
  "shop",
  "product",
  "products",
  "collection",
  "collections",
  "store",
  "buy",
  "menu",
  "catalog",
  "our-products",
];

function parseArgs(args) {
  return args.reduce((acc, arg) => {
    if (arg === "--force") {
      acc.force = true;
      return acc;
    }
    const [key, value] = arg.replace(/^--/, "").split("=");
    acc[key] = value ?? true;
    return acc;
  }, {});
}

function absoluteUrl(value, baseUrl) {
  if (!value || typeof value !== "string") return "";
  const cleaned = value.trim().replace(/^['"]|['"]$/g, "");
  if (!cleaned || cleaned.startsWith("data:") || cleaned.startsWith("blob:")) return "";
  try {
    return new URL(cleaned, baseUrl).href;
  } catch {
    return "";
  }
}

function bestSrcFromSrcset(srcset, baseUrl) {
  if (!srcset) return "";
  const candidates = srcset
    .split(",")
    .map((part) => {
      const [url, descriptor] = part.trim().split(/\s+/);
      const score = descriptor?.endsWith("w")
        ? Number(descriptor.replace("w", ""))
        : descriptor?.endsWith("x")
          ? Number(descriptor.replace("x", "")) * 1000
          : 0;
      return { url: absoluteUrl(url, baseUrl), score };
    })
    .filter((candidate) => candidate.url);
  candidates.sort((a, b) => b.score - a.score);
  return candidates[0]?.url ?? "";
}

function keywordsFor(product) {
  return [
    ...product.brandName.toLowerCase().split(/[^a-z0-9]+/),
    ...product.shortDescription.toLowerCase().split(/[^a-z0-9]+/),
    ...product.category.toLowerCase().split(/[^a-z0-9]+/),
  ].filter((word) => word.length >= 4 && !["and", "with", "from", "india", "product"].includes(word));
}

function scoreImage(candidate, product) {
  const haystack = [
    candidate.url,
    candidate.alt,
    candidate.title,
    candidate.source,
    candidate.pageUrl,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  let score = 0;
  if (candidate.source === "jsonld-product") score += 80;
  if (candidate.source === "jsonld") score += 55;
  if (candidate.source === "meta") score += 44;
  if (candidate.source === "img") score += 35;

  for (const word of keywordsFor(product)) {
    if (haystack.includes(word)) score += 14;
  }
  for (const hint of GOOD_IMAGE_HINTS) {
    if (haystack.includes(hint)) score += 7;
  }
  for (const hint of BAD_IMAGE_HINTS) {
    if (haystack.includes(hint)) score -= 45;
  }
  if (/\.(webp|png|jpe?g|avif)(\?|$)/i.test(candidate.url)) score += 8;
  if (/\/wp-content\/uploads\//i.test(candidate.url)) score += 8;
  if (/\/cdn\/shop\/|cdn\.shopify|images\.ctfassets|cloudinary|imagekit|shopifycdn/i.test(candidate.url)) score += 8;
  if (/(\b|[_-])(150|100|80|64|50|32)x(150|100|80|64|50|32)(\b|[_-])/i.test(candidate.url)) score -= 18;
  if (/svg(\?|$)/i.test(candidate.url)) score -= 30;
  return score;
}

function addCandidate(candidates, candidate) {
  if (!candidate.url) return;
  if (!/^https?:\/\//i.test(candidate.url)) return;
  if (candidates.some((item) => item.url === candidate.url)) return;
  candidates.push(candidate);
}

function collectJsonLdImages($, pageUrl, candidates) {
  $("script[type='application/ld+json']").each((_, element) => {
    const text = $(element).contents().text();
    if (!text.trim()) return;
    try {
      const parsed = JSON.parse(text);
      const nodes = flattenJsonLd(parsed);
      for (const node of nodes) {
        const type = Array.isArray(node["@type"]) ? node["@type"].join(" ") : node["@type"] || "";
        const source = String(type).toLowerCase().includes("product") ? "jsonld-product" : "jsonld";
        const images = Array.isArray(node.image) ? node.image : node.image ? [node.image] : [];
        for (const image of images) {
          const url = typeof image === "string" ? image : image?.url || image?.contentUrl;
          addCandidate(candidates, {
            url: absoluteUrl(url, pageUrl),
            alt: node.name || "",
            title: node.name || "",
            source,
            pageUrl,
          });
        }
      }
    } catch {
      // Ignore invalid JSON-LD; plenty of commerce sites ship malformed snippets.
    }
  });
}

function flattenJsonLd(value) {
  if (!value) return [];
  if (Array.isArray(value)) return value.flatMap(flattenJsonLd);
  if (value["@graph"]) return [value, ...flattenJsonLd(value["@graph"])];
  if (typeof value === "object") return [value];
  return [];
}

function collectPageImages(html, pageUrl) {
  const $ = cheerio.load(html);
  const candidates = [];

  collectJsonLdImages($, pageUrl, candidates);

  const metaSelectors = [
    "meta[property='og:image']",
    "meta[property='og:image:secure_url']",
    "meta[name='twitter:image']",
    "meta[name='twitter:image:src']",
    "link[rel='image_src']",
  ];

  for (const selector of metaSelectors) {
    $(selector).each((_, element) => {
      const url = $(element).attr("content") || $(element).attr("href");
      addCandidate(candidates, {
        url: absoluteUrl(url, pageUrl),
        alt: $("meta[property='og:title']").attr("content") || $("title").text() || "",
        title: $("title").text() || "",
        source: "meta",
        pageUrl,
      });
    });
  }

  $("img").each((_, element) => {
    const image = $(element);
    const src =
      image.attr("data-src") ||
      image.attr("data-lazy-src") ||
      image.attr("data-original") ||
      image.attr("data-ll-src") ||
      image.attr("src") ||
      bestSrcFromSrcset(image.attr("srcset"), pageUrl);
    addCandidate(candidates, {
      url: absoluteUrl(src, pageUrl),
      alt: image.attr("alt") || "",
      title: image.attr("title") || image.attr("aria-label") || "",
      source: "img",
      pageUrl,
    });
  });

  $("source[srcset]").each((_, element) => {
    addCandidate(candidates, {
      url: bestSrcFromSrcset($(element).attr("srcset"), pageUrl),
      alt: "",
      title: "",
      source: "img",
      pageUrl,
    });
  });

  const internalLinks = [];
  $("a[href]").each((_, element) => {
    const href = absoluteUrl($(element).attr("href"), pageUrl);
    if (!href) return;
    try {
      const link = new URL(href);
      const base = new URL(pageUrl);
      if (link.hostname.replace(/^www\./, "") !== base.hostname.replace(/^www\./, "")) return;
      const text = `${$(element).text()} ${link.pathname}`.toLowerCase();
      const score = INTERNAL_LINK_HINTS.reduce((sum, hint) => sum + (text.includes(hint) ? 1 : 0), 0);
      if (score > 0 && !internalLinks.includes(href)) internalLinks.push(href);
    } catch {
      // Ignore broken anchors.
    }
  });

  return { candidates, internalLinks: internalLinks.slice(0, 3) };
}

async function fetchHtml(url) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        "user-agent": USER_AGENT,
        "accept-language": "en-US,en;q=0.9",
        accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      },
      redirect: "follow",
    });
    const contentType = response.headers.get("content-type") || "";
    if (!response.ok || !contentType.includes("text/html")) {
      throw new Error(`HTTP ${response.status} ${contentType}`);
    }
    return { html: await response.text(), finalUrl: response.url };
  } finally {
    clearTimeout(timeout);
  }
}

async function enrichProduct(product) {
  if (!product.officialWebsite) {
    return { slug: product.slug, status: "skipped", reason: "no official website" };
  }
  if (product.imageUrl && !force) {
    return { slug: product.slug, status: "skipped", reason: "already has image" };
  }

  const pageUrls = [];
  const candidates = [];

  try {
    const first = await fetchHtml(product.officialWebsite);
    const main = collectPageImages(first.html, first.finalUrl);
    candidates.push(...main.candidates);
    pageUrls.push(first.finalUrl);

    const keywords = keywordsFor(product);
    const internalLinks = main.internalLinks
      .map((url) => ({
        url,
        score: keywords.reduce((sum, word) => sum + (url.toLowerCase().includes(word) ? 3 : 0), 0),
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 2);

    for (const link of internalLinks) {
      try {
        const fetched = await fetchHtml(link.url);
        const linked = collectPageImages(fetched.html, fetched.finalUrl);
        candidates.push(...linked.candidates);
        pageUrls.push(fetched.finalUrl);
      } catch {
        // A linked shop page failing should not discard the homepage candidate.
      }
    }

    const uniqueCandidates = [];
    for (const candidate of candidates) addCandidate(uniqueCandidates, candidate);
    const ranked = uniqueCandidates
      .map((candidate) => ({ ...candidate, score: scoreImage(candidate, product) }))
      .filter((candidate) => candidate.score > 0)
      .sort((a, b) => b.score - a.score);

    const best = ranked[0];
    if (!best) {
      return { slug: product.slug, brandName: product.brandName, status: "missing", pageUrls, candidateCount: uniqueCandidates.length };
    }

    product.imageUrl = best.url;
    product.imageSourceUrl = best.pageUrl;
    product.imageSourceType = best.source;
    product.imageAlt = best.alt || `${product.brandName} product image`;

    return {
      slug: product.slug,
      brandName: product.brandName,
      status: "enriched",
      imageUrl: best.url,
      imageSourceUrl: best.pageUrl,
      imageSourceType: best.source,
      score: best.score,
      candidateCount: uniqueCandidates.length,
    };
  } catch (error) {
    return {
      slug: product.slug,
      brandName: product.brandName,
      status: "failed",
      reason: error instanceof Error ? error.message : String(error),
    };
  }
}

async function runPool(items, worker, size) {
  const results = [];
  let index = 0;
  async function next() {
    while (index < items.length) {
      const current = index++;
      const result = await worker(items[current], current);
      results[current] = result;
      if ((current + 1) % 25 === 0) {
        const enriched = results.filter((item) => item?.status === "enriched").length;
        process.stdout.write(`Processed ${current + 1}/${items.length}; enriched ${enriched}\n`);
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, next));
  return results;
}

const targets = products.slice(0, limit);
const report = await runPool(targets, enrichProduct, concurrency);

await fs.writeFile(productsPath, `${JSON.stringify(products, null, 2)}\n`);
await fs.mkdir(path.dirname(outReportPath), { recursive: true });
await fs.writeFile(outReportPath, `${JSON.stringify(report, null, 2)}\n`);

const summary = report.reduce(
  (acc, item) => {
    acc[item.status] = (acc[item.status] ?? 0) + 1;
    return acc;
  },
  {},
);

console.log(JSON.stringify({ summary, report: outReportPath }, null, 2));
