import * as cheerio from "cheerio";
import fs from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const productsPath = path.join(root, "src", "data", "products.json");
const imageDir = path.join(root, "public", "product-images");
const reportPath = path.join(root, "data", "processed", "product-image-research-report.json");
const products = JSON.parse(await fs.readFile(productsPath, "utf8"));

const options = parseArgs(process.argv.slice(2));
const concurrency = Number(options.concurrency ?? 6);
const limit = options.limit ? Number(options.limit) : products.length;

const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36";

const RANDOM_HINTS = ["loremflickr.com", "picsum.photos", "fastly.picsum.photos"];
const BAD_IMAGE_HINTS = [
  "favicon",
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
  "youtube-logo",
  "x-logo",
  "seal",
  "badge",
  "footer",
  "expired-domain",
  "expireddomains",
  "domain-product",
  "open-graph.png",
  "amazon-solimo",
  "googleusercontent",
  "logo-32",
  "cropped-logo",
];

const GENERIC_PHRASES = [
  "sharktankseason-landing",
  "shark-tank-india-season",
  "product_management_roadmap",
  "default-image",
  "no-image",
  "coming-soon",
];

const GOOD_IMAGE_HINTS = [
  "product",
  "products",
  "shop",
  "pack",
  "packaging",
  "catalog",
  "collection",
  "featured",
  "hero",
  "banner",
  "front",
  "main",
  "bottle",
  "cream",
  "serum",
  "kit",
  "box",
  "device",
  "bike",
  "scooter",
  "shoe",
  "bag",
  "snack",
  "food",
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
  "all-products",
];

function parseArgs(args) {
  return args.reduce((acc, arg) => {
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

function brandSlug(value) {
  return String(value)
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function canonicalToken(value) {
  return String(value)
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function keywordsFor(product) {
  const stop = new Set([
    "and",
    "with",
    "from",
    "india",
    "product",
    "products",
    "private",
    "business",
    "service",
    "services",
    "online",
    "based",
  ]);
  return [
    ...canonicalToken(product.brandName).split(/\s+/),
    ...canonicalToken(product.shortDescription).split(/\s+/),
    ...canonicalToken(product.category).split(/\s+/),
  ].filter((word) => word.length >= 4 && !stop.has(word));
}

function brandTokens(product) {
  return canonicalToken(product.brandName)
    .split(/\s+/)
    .filter((word) => word.length >= 3 && !["and", "the", "india", "co"].includes(word));
}

function hasBrandMatch(candidate, product) {
  const haystack = candidateHaystack(candidate);
  return brandTokens(product).some((word) => haystack.includes(word));
}

function hasDirectBrandMatch(candidate, product) {
  const haystack = [candidate.url, candidate.alt, candidate.title, candidate.source]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return brandTokens(product).some((word) => haystack.includes(word));
}

function hasImageLevelBrandMatch(candidate, product) {
  const haystack = [candidate.url, candidate.alt].filter(Boolean).join(" ").toLowerCase();
  return brandTokens(product).some((word) => haystack.includes(word));
}

function candidateHaystack(candidate) {
  return [candidate.url, candidate.alt, candidate.title, candidate.pageUrl, candidate.source]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

function isBadImageUrl(url = "") {
  const lower = url.toLowerCase();
  return BAD_IMAGE_HINTS.some((hint) => lower.includes(hint)) || GENERIC_PHRASES.some((hint) => lower.includes(hint));
}

function isRandomFallback(product) {
  const text = JSON.stringify({
    imageSourceType: product.imageSourceType,
    imageSourceUrl: product.imageSourceUrl,
    remoteImageUrl: product.remoteImageUrl,
    imageUrl: product.imageUrl,
  }).toLowerCase();
  return RANDOM_HINTS.some((hint) => text.includes(hint)) || String(product.imageSourceType || "").includes("fallback");
}

function confidenceScore(product) {
  const current = {
    url: product.remoteImageUrl || product.imageUrl || "",
    alt: product.imageAlt || "",
    title: "",
    pageUrl: product.imageSourceUrl || "",
    source: product.imageSourceType || "",
  };
  if (!current.url) return -100;
  if (isRandomFallback(product)) return -100;
  if (isBadImageUrl(current.url)) return -60;
  return scoreImage(current, product);
}

function needsResearch(product) {
  const source = String(product.imageSourceType || "");
  const mismatchedShowImage =
    source === "sharktankseason-img" &&
    !hasImageLevelBrandMatch(
      {
        url: product.remoteImageUrl || "",
        alt: product.imageAlt || "",
        title: "",
        pageUrl: product.imageSourceUrl || "",
        source,
      },
      product,
    );
  return isRandomFallback(product) || mismatchedShowImage || confidenceScore(product) < 40 || !product.imageUrl || !product.imageSourceType;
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

function addCandidate(candidates, candidate) {
  if (!candidate.url || !/^https?:\/\//i.test(candidate.url)) return;
  if (candidate.url.length > 1000) return;
  if (candidates.some((item) => item.url === candidate.url)) return;
  candidates.push(candidate);
}

function flattenJsonLd(value) {
  if (!value) return [];
  if (Array.isArray(value)) return value.flatMap(flattenJsonLd);
  if (value["@graph"]) return [value, ...flattenJsonLd(value["@graph"])];
  if (typeof value === "object") return [value];
  return [];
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
        const source = String(type).toLowerCase().includes("product") ? "official-product" : "official-site";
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
      // Ignore malformed JSON-LD snippets.
    }
  });
}

function collectPageImages(html, pageUrl, product, sourcePrefix = "official") {
  const $ = cheerio.load(html);
  const candidates = [];
  const internalLinks = [];

  collectJsonLdImages($, pageUrl, candidates);

  const title = $("title").text() || "";
  const ogTitle = $("meta[property='og:title']").attr("content") || "";

  [
    "meta[property='og:image']",
    "meta[property='og:image:secure_url']",
    "meta[name='twitter:image']",
    "meta[name='twitter:image:src']",
    "link[rel='image_src']",
  ].forEach((selector) => {
    $(selector).each((_, element) => {
      const url = $(element).attr("content") || $(element).attr("href");
      addCandidate(candidates, {
        url: absoluteUrl(url, pageUrl),
        alt: ogTitle || title,
        title,
        source: `${sourcePrefix}-meta`,
        pageUrl,
      });
    });
  });

  $("img").each((_, element) => {
    const image = $(element);
    const src =
      image.attr("data-src") ||
      image.attr("data-lazy-src") ||
      image.attr("data-original") ||
      image.attr("data-ll-src") ||
      image.attr("data-image") ||
      image.attr("src") ||
      bestSrcFromSrcset(image.attr("srcset"), pageUrl);
    const width = Number(image.attr("width") || 0);
    const height = Number(image.attr("height") || 0);
    addCandidate(candidates, {
      url: absoluteUrl(src, pageUrl),
      alt: image.attr("alt") || "",
      title: image.attr("title") || image.attr("aria-label") || "",
      source: `${sourcePrefix}-img`,
      pageUrl,
      width,
      height,
    });
  });

  $("source[srcset]").each((_, element) => {
    addCandidate(candidates, {
      url: bestSrcFromSrcset($(element).attr("srcset"), pageUrl),
      alt: "",
      title: "",
      source: `${sourcePrefix}-img`,
      pageUrl,
    });
  });

  $("a[href]").each((_, element) => {
    const href = absoluteUrl($(element).attr("href"), pageUrl);
    if (!href) return;
    try {
      const link = new URL(href);
      const base = new URL(pageUrl);
      if (link.hostname.replace(/^www\./, "") !== base.hostname.replace(/^www\./, "")) return;
      const text = `${$(element).text()} ${link.pathname}`.toLowerCase();
      const keywordScore = keywordsFor(product).reduce((sum, word) => sum + (text.includes(word) ? 3 : 0), 0);
      const intentScore = INTERNAL_LINK_HINTS.reduce((sum, hint) => sum + (text.includes(hint) ? 2 : 0), 0);
      const score = keywordScore + intentScore;
      if (score > 0 && !internalLinks.some((item) => item.url === href)) internalLinks.push({ url: href, score });
    } catch {
      // Ignore malformed links.
    }
  });

  return { candidates, internalLinks };
}

async function fetchHtml(url) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      redirect: "follow",
      headers: {
        "user-agent": USER_AGENT,
        "accept-language": "en-US,en;q=0.9",
        accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      },
    });
    const contentType = response.headers.get("content-type") || "";
    if (!response.ok || !contentType.includes("text/html")) {
      throw new Error(`HTTP ${response.status} ${contentType || "unknown content-type"}`);
    }
    return { html: await response.text(), finalUrl: response.url };
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchJson(url) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      redirect: "follow",
      headers: {
        "user-agent": USER_AGENT,
        "accept-language": "en-US,en;q=0.9",
        accept: "application/json,text/plain,*/*",
      },
    });
    const contentType = response.headers.get("content-type") || "";
    if (!response.ok || !contentType.toLowerCase().includes("json")) {
      throw new Error(`HTTP ${response.status} ${contentType || "unknown content-type"}`);
    }
    return { json: await response.json(), finalUrl: response.url };
  } finally {
    clearTimeout(timeout);
  }
}

async function collectCommerceJson(product, candidates) {
  if (!product.officialWebsite) return;
  let origin = "";
  try {
    origin = new URL(product.officialWebsite).origin;
  } catch {
    return;
  }

  const shopifyUrls = [`${origin}/products.json?limit=50`, `${origin}/collections/all/products.json?limit=50`];
  for (const url of shopifyUrls) {
    try {
      const { json, finalUrl } = await fetchJson(url);
      const list = Array.isArray(json?.products) ? json.products : [];
      for (const item of list) {
        const images = Array.isArray(item.images) ? item.images : [];
        const productText = `${item.title || ""} ${item.handle || ""} ${item.body_html || ""}`;
        for (const image of images.slice(0, 3)) {
          addCandidate(candidates, {
            url: absoluteUrl(image.src, finalUrl),
            alt: image.alt || productText,
            title: item.title || "",
            source: "official-product",
            pageUrl: finalUrl,
          });
        }
      }
    } catch {
      // Many non-Shopify sites do not expose this endpoint.
    }
  }

  try {
    const { json, finalUrl } = await fetchJson(`${origin}/wp-json/wc/store/products?per_page=50`);
    const list = Array.isArray(json) ? json : [];
    for (const item of list) {
      const images = Array.isArray(item.images) ? item.images : [];
      for (const image of images.slice(0, 3)) {
        addCandidate(candidates, {
          url: absoluteUrl(image.src, finalUrl),
          alt: image.alt || item.name || "",
          title: item.name || "",
          source: "official-product",
          pageUrl: finalUrl,
        });
      }
    }
  } catch {
    // WordPress stores may not expose WooCommerce Store API.
  }
}

function scoreImage(candidate, product) {
  const haystack = candidateHaystack(candidate);
  let score = 0;

  if (candidate.source === "official-product") score += 90;
  else if (candidate.source?.includes("official-meta")) score += 55;
  else if (candidate.source?.includes("official-img")) score += 45;
  else if (candidate.source?.includes("sharktankseason")) score += 35;
  else if (candidate.source?.includes("official-site")) score += 50;

  if (hasBrandMatch(candidate, product)) score += 36;
  for (const word of keywordsFor(product)) {
    if (haystack.includes(word)) score += 10;
  }
  for (const hint of GOOD_IMAGE_HINTS) {
    if (haystack.includes(hint)) score += 6;
  }
  for (const hint of BAD_IMAGE_HINTS) {
    if (haystack.includes(hint)) score -= 60;
  }
  for (const hint of GENERIC_PHRASES) {
    if (haystack.includes(hint)) score -= 42;
  }

  if (/\.(webp|png|jpe?g|avif)(\?|$)/i.test(candidate.url)) score += 8;
  if (/\/wp-content\/uploads\//i.test(candidate.url)) score += 10;
  if (/\/cdn\/shop\/|cdn\.shopify|shopifycdn|images\.ctfassets|cloudinary|imagekit|static\.wixstatic/i.test(candidate.url)) score += 10;
  if (/\/products?\/|\/collections?\/|\/shop\/|\/store\//i.test(candidate.pageUrl || "")) score += 18;
  if (/(\b|[_-])(150|120|100|80|64|50|32)x(150|120|100|80|64|50|32)(\b|[_-])/i.test(candidate.url)) score -= 22;
  if (/svg(\?|$)/i.test(candidate.url)) score -= 24;
  if (candidate.width && candidate.width < 180) score -= 20;
  if (candidate.height && candidate.height < 140) score -= 20;

  return score;
}

async function collectOfficialCandidates(product) {
  const candidates = [];
  if (!product.officialWebsite) return candidates;

  try {
    const first = await fetchHtml(product.officialWebsite);
    const main = collectPageImages(first.html, first.finalUrl, product, "official");
    main.candidates.forEach((candidate) => addCandidate(candidates, candidate));

    const internalLinks = main.internalLinks.sort((a, b) => b.score - a.score).slice(0, 5);
    for (const link of internalLinks) {
      try {
        const fetched = await fetchHtml(link.url);
        const linked = collectPageImages(fetched.html, fetched.finalUrl, product, "official");
        linked.candidates.forEach((candidate) => addCandidate(candidates, candidate));
      } catch {
        // Ignore individual linked pages that fail.
      }
    }
  } catch {
    // Official websites often expire or block non-browser traffic.
  }

  await collectCommerceJson(product, candidates);
  return candidates;
}

async function collectSharkTankSeasonCandidates(product) {
  const candidates = [];
  const baseSlugs = [
    product.slug.replace(/-s\d+-e\d+$/i, ""),
    brandSlug(product.brandName),
    brandSlug(product.brandName.replace(/\b(and|india|private|limited|pvt|ltd)\b/gi, "")),
  ].filter(Boolean);
  const uniqueSlugs = [...new Set(baseSlugs)];

  for (const slug of uniqueSlugs.slice(0, 3)) {
    const url = `https://sharktankseason.com/shark-tank-india-season/season-${product.season}/${slug}`;
    try {
      const fetched = await fetchHtml(url);
      const title = cheerio.load(fetched.html)("title").text().toLowerCase();
      if (!title.includes(product.brandName.toLowerCase().split(/\s+/)[0]) && !fetched.html.toLowerCase().includes(product.brandName.toLowerCase())) {
        continue;
      }
      const page = collectPageImages(fetched.html, fetched.finalUrl, product, "sharktankseason");
      for (const candidate of page.candidates) {
        const haystack = candidateHaystack(candidate);
        const altMatchesBrand = hasImageLevelBrandMatch(candidate, product);
        const genericSeasonImage = candidate.url.includes("/assets/shark-tank-india/shark-tank-india-season-");
        const unbrandedPageImage = candidate.source?.includes("-img") && !altMatchesBrand;
        const unrelatedYoutube = candidate.url.includes("i.ytimg.com") && !altMatchesBrand;
        if (unbrandedPageImage) continue;
        if (unrelatedYoutube) continue;
        if (genericSeasonImage && !altMatchesBrand) continue;
        addCandidate(candidates, {
          ...candidate,
          source: genericSeasonImage ? "sharktankseason-brand-card" : candidate.source,
          title: candidate.title || title,
          alt: candidate.alt || product.brandName,
        });
        if (altMatchesBrand && haystack.includes("i.ytimg.com")) break;
      }
      if (candidates.length) break;
    } catch {
      // Some names do not have a matching page slug.
    }
  }

  return candidates;
}

async function fetchImage(url) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      redirect: "follow",
      headers: {
        "user-agent": USER_AGENT,
        accept: "image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8",
      },
    });
    const contentType = response.headers.get("content-type") || "";
    if (!response.ok || !contentType.toLowerCase().startsWith("image/")) {
      throw new Error(`HTTP ${response.status} ${contentType || "unknown content-type"}`);
    }
    return {
      bytes: Buffer.from(await response.arrayBuffer()),
      contentType,
      finalUrl: response.url,
    };
  } finally {
    clearTimeout(timeout);
  }
}

function extFor(contentType, url) {
  const lower = `${contentType} ${url}`.toLowerCase();
  if (lower.includes("image/png") || lower.includes(".png")) return "png";
  if (lower.includes("image/webp") || lower.includes(".webp")) return "webp";
  if (lower.includes("image/avif") || lower.includes(".avif")) return "avif";
  if (lower.includes("image/gif") || lower.includes(".gif")) return "gif";
  if (lower.includes("image/svg") || lower.includes(".svg")) return "svg";
  return "jpg";
}

function escapeXml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function cleanText(value, fallback) {
  const cleaned = String(value || "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/\s+/g, " ")
    .trim();
  return (cleaned || fallback).slice(0, 180);
}

function initialsFor(product) {
  return product.brandName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
}

function categoryShape(category) {
  const c = category.toLowerCase();
  if (c.includes("food") || c.includes("beverage")) {
    return `<rect x="280" y="150" width="96" height="155" rx="14" fill="#f7d77b"/><rect x="401" y="125" width="82" height="190" rx="28" fill="#25e39a"/><rect x="421" y="92" width="42" height="42" rx="10" fill="#45e7ff"/><path d="M276 330h220l-32 54H308z" fill="#ffffff" opacity=".16"/>`;
  }
  if (c.includes("beauty") || c.includes("fashion")) {
    return `<rect x="303" y="142" width="78" height="188" rx="28" fill="#f7d77b"/><path d="M430 126h60l-14 205h-96z" fill="#25e39a"/><circle cx="342" cy="119" r="27" fill="#45e7ff"/><path d="M270 355h260" stroke="#ffffff" stroke-width="16" opacity=".14"/>`;
  }
  if (c.includes("vehicle")) {
    return `<path d="M236 286h214l58-74h55l-46 102H276z" fill="#25e39a"/><circle cx="297" cy="335" r="42" fill="none" stroke="#f7d77b" stroke-width="20"/><circle cx="520" cy="335" r="42" fill="none" stroke="#f7d77b" stroke-width="20"/><path d="M430 207h98" stroke="#45e7ff" stroke-width="18" stroke-linecap="round"/>`;
  }
  if (c.includes("technology") || c.includes("software") || c.includes("electronics")) {
    return `<rect x="245" y="160" width="310" height="178" rx="18" fill="#102235" stroke="#45e7ff" stroke-width="10"/><rect x="286" y="195" width="228" height="104" rx="8" fill="#25e39a" opacity=".88"/><path d="M205 366h390l-42 30H247z" fill="#f7d77b"/>`;
  }
  if (c.includes("medical") || c.includes("health")) {
    return `<rect x="288" y="128" width="224" height="224" rx="48" fill="#f7d77b"/><rect x="378" y="170" width="44" height="140" rx="12" fill="#08202a"/><rect x="330" y="218" width="140" height="44" rx="12" fill="#08202a"/><path d="M260 382c64-34 202-34 280 0" stroke="#45e7ff" stroke-width="15" fill="none" opacity=".75"/>`;
  }
  if (c.includes("home") || c.includes("lifestyle")) {
    return `<path d="M272 250l128-102 128 102v113H272z" fill="#25e39a"/><path d="M238 256l162-129 162 129" fill="none" stroke="#f7d77b" stroke-width="24" stroke-linecap="round"/><rect x="368" y="278" width="64" height="85" rx="14" fill="#08202a"/>`;
  }
  return `<rect x="260" y="162" width="280" height="178" rx="32" fill="#25e39a"/><path d="M260 218l140 78 140-78" fill="none" stroke="#08202a" stroke-width="20" opacity=".5"/><path d="M310 368h180" stroke="#f7d77b" stroke-width="20" stroke-linecap="round"/>`;
}

function placeholderSvg(product) {
  const safeBrand = escapeXml(product.brandName).slice(0, 34);
  const safeCategory = escapeXml(product.category || "Product").slice(0, 28);
  const safeInitials = escapeXml(initialsFor(product));
  return Buffer.from(`<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="800" height="500" viewBox="0 0 800 500">
  <defs>
    <linearGradient id="bg" x1="0" x2="1" y1="0" y2="1">
      <stop offset="0" stop-color="#052835"/>
      <stop offset=".58" stop-color="#09131d"/>
      <stop offset="1" stop-color="#122714"/>
    </linearGradient>
  </defs>
  <rect width="800" height="500" fill="url(#bg)"/>
  <path d="M72 120h656M72 380h656" stroke="#45e7ff" stroke-width="1" opacity=".22"/>
  <text x="400" y="78" font-family="Arial, sans-serif" font-size="24" font-weight="800" text-anchor="middle" fill="#45e7ff">${safeCategory}</text>
  ${categoryShape(product.category)}
  <circle cx="400" cy="250" r="62" fill="#07131b" opacity=".82"/>
  <text x="400" y="266" font-family="Arial, sans-serif" font-size="42" font-weight="900" text-anchor="middle" fill="#f4fbff">${safeInitials}</text>
  <text x="400" y="442" font-family="Arial, sans-serif" font-size="34" font-weight="900" text-anchor="middle" fill="#f4fbff">${safeBrand}</text>
</svg>`);
}

async function cacheCandidate(product, candidate) {
  const fetched = await fetchImage(candidate.url);
  if (fetched.bytes.length < 2500) throw new Error("image too small");
  const ext = extFor(fetched.contentType, fetched.finalUrl);
  const filename = `${product.slug}.${ext}`;
  const outPath = path.join(imageDir, filename);
  await fs.writeFile(outPath, fetched.bytes);
  product.imageUrl = `/product-images/${filename}`;
  product.cachedImagePath = product.imageUrl;
  product.remoteImageUrl = fetched.finalUrl;
  product.imageSourceUrl = candidate.pageUrl || fetched.finalUrl;
  product.imageSourceType = candidate.source;
  product.imageAlt = cleanText(candidate.alt || candidate.title, `${product.brandName} product image`);
}

async function writePlaceholder(product) {
  const filename = `${product.slug}.svg`;
  await fs.writeFile(path.join(imageDir, filename), placeholderSvg(product));
  product.imageUrl = `/product-images/${filename}`;
  product.cachedImagePath = product.imageUrl;
  product.remoteImageUrl = "";
  product.imageSourceUrl = "";
  product.imageSourceType = "brand-visual-placeholder";
  product.imageAlt = `${product.brandName} category visual`;
}

function clearImageFields(product) {
  delete product.imageUrl;
  delete product.imageSourceUrl;
  delete product.imageSourceType;
  delete product.imageAlt;
  delete product.remoteImageUrl;
  delete product.cachedImagePath;
}

async function researchProduct(product) {
  const beforeScore = confidenceScore(product);
  if (!needsResearch(product)) {
    return {
      slug: product.slug,
      brandName: product.brandName,
      status: "kept",
      imageSourceType: product.imageSourceType,
      score: beforeScore,
    };
  }

  clearImageFields(product);

  const candidates = [];
  const officialCandidates = await collectOfficialCandidates(product);
  officialCandidates.forEach((candidate) => addCandidate(candidates, candidate));

  if (candidates.length < 4) {
    const showCandidates = await collectSharkTankSeasonCandidates(product);
    showCandidates.forEach((candidate) => addCandidate(candidates, candidate));
  }

  const ranked = candidates
    .map((candidate) => ({ ...candidate, score: scoreImage(candidate, product) }))
    .filter((candidate) => candidate.score >= 40 && !isBadImageUrl(candidate.url))
    .sort((a, b) => b.score - a.score)
    .slice(0, 12);

  let lastError = "";
  for (const candidate of ranked) {
    try {
      await cacheCandidate(product, candidate);
      return {
        slug: product.slug,
        brandName: product.brandName,
        status: "researched",
        imageSourceType: product.imageSourceType,
        remoteImageUrl: product.remoteImageUrl,
        score: candidate.score,
        candidateCount: candidates.length,
      };
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
    }
  }

  await writePlaceholder(product);
  return {
    slug: product.slug,
    brandName: product.brandName,
    status: "brand-visual-placeholder",
    reason: lastError || "no credible public image candidate",
    candidateCount: candidates.length,
  };
}

async function runPool(items, worker, size) {
  const results = [];
  let index = 0;
  async function next() {
    while (index < items.length) {
      const current = index++;
      results[current] = await worker(items[current], current);
      if ((current + 1) % 25 === 0) {
        const researched = results.filter((item) => item?.status === "researched").length;
        const placeholders = results.filter((item) => item?.status === "brand-visual-placeholder").length;
        process.stdout.write(`Audited ${current + 1}/${items.length}; researched ${researched}; placeholders ${placeholders}\n`);
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, next));
  return results;
}

await fs.mkdir(imageDir, { recursive: true });
const targets = products.slice(0, limit);
const report = await runPool(targets, researchProduct, concurrency);

for (const product of products) {
  if (product.imageAlt) product.imageAlt = cleanText(product.imageAlt, `${product.brandName} product image`);
}

await fs.writeFile(productsPath, `${JSON.stringify(products, null, 2)}\n`);
await fs.mkdir(path.dirname(reportPath), { recursive: true });
await fs.writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`);

const summary = report.reduce((acc, item) => {
  acc[item.status] = (acc[item.status] ?? 0) + 1;
  return acc;
}, {});

const sourceCounts = products.reduce((acc, product) => {
  acc[product.imageSourceType || "none"] = (acc[product.imageSourceType || "none"] ?? 0) + 1;
  return acc;
}, {});

console.log(
  JSON.stringify(
    {
      summary,
      sourceCounts,
      total: products.length,
      report: reportPath,
    },
    null,
    2,
  ),
);
