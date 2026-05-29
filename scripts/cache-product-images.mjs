import fs from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const productsPath = path.join(root, "src", "data", "products.json");
const imageDir = path.join(root, "public", "product-images");
const reportPath = path.join(root, "data", "processed", "product-image-cache-report.json");
const products = JSON.parse(await fs.readFile(productsPath, "utf8"));
const concurrency = Number(parseArgs(process.argv.slice(2)).concurrency ?? 18);

function parseArgs(args) {
  return args.reduce((acc, arg) => {
    const [key, value] = arg.replace(/^--/, "").split("=");
    acc[key] = value ?? true;
    return acc;
  }, {});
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

function hash(value) {
  let output = 0;
  for (let index = 0; index < value.length; index += 1) {
    output = (output * 31 + value.charCodeAt(index)) >>> 0;
  }
  return output % 100000;
}

async function fetchImage(url) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      redirect: "follow",
      headers: {
        "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36",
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

function svgFallback(product) {
  const safeBrand = escapeXml(product.brandName);
  const safeCategory = escapeXml(product.category || "Product");
  return Buffer.from(`<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="800" height="500" viewBox="0 0 800 500">
  <defs>
    <linearGradient id="bg" x1="0" x2="1" y1="0" y2="1">
      <stop offset="0" stop-color="#063645"/>
      <stop offset="0.5" stop-color="#09111a"/>
      <stop offset="1" stop-color="#1b2b12"/>
    </linearGradient>
    <linearGradient id="pack" x1="0" x2="1" y1="0" y2="1">
      <stop offset="0" stop-color="#f7d77b"/>
      <stop offset="1" stop-color="#25e39a"/>
    </linearGradient>
  </defs>
  <rect width="800" height="500" fill="url(#bg)"/>
  <circle cx="165" cy="110" r="120" fill="#45e7ff" opacity="0.18"/>
  <circle cx="620" cy="135" r="130" fill="#f5bf52" opacity="0.2"/>
  <ellipse cx="398" cy="268" rx="260" ry="92" fill="none" stroke="#45e7ff" stroke-width="2" opacity="0.42" transform="rotate(-14 398 268)"/>
  <rect x="345" y="154" width="112" height="156" rx="18" fill="url(#pack)" transform="rotate(-7 401 232)"/>
  <text x="401" y="232" font-family="Arial, sans-serif" font-size="22" font-weight="700" text-anchor="middle" fill="#04130f">${safeCategory.slice(0, 18)}</text>
  <rect x="220" y="354" width="360" height="10" rx="5" fill="#45e7ff" opacity="0.34"/>
  <text x="400" y="420" font-family="Arial, sans-serif" font-size="34" font-weight="800" text-anchor="middle" fill="#f4fbff">${safeBrand.slice(0, 34)}</text>
</svg>`);
}

function escapeXml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

async function cacheProduct(product) {
  const originalImageUrl = product.imageUrl;
  const attempts = [originalImageUrl].filter(Boolean);
  let lastError = "";

  for (const url of [...new Set(attempts)]) {
    try {
      const fetched = await fetchImage(url);
      const ext = extFor(fetched.contentType, fetched.finalUrl);
      const filename = `${product.slug}.${ext}`;
      const outPath = path.join(imageDir, filename);
      await fs.writeFile(outPath, fetched.bytes);
      product.remoteImageUrl = originalImageUrl;
      product.imageUrl = `/product-images/${filename}`;
      product.cachedImagePath = product.imageUrl;
      return {
        slug: product.slug,
        brandName: product.brandName,
        status: "cached",
        imageUrl: product.imageUrl,
        source: url,
        bytes: fetched.bytes.length,
      };
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
    }
  }

  const filename = `${product.slug}.svg`;
  await fs.writeFile(path.join(imageDir, filename), svgFallback(product));
  product.remoteImageUrl = originalImageUrl;
  product.imageUrl = `/product-images/${filename}`;
  product.cachedImagePath = product.imageUrl;
  product.imageSourceType = "brand-visual-placeholder";
  product.imageAlt = `${product.brandName} category visual`;
  return {
    slug: product.slug,
    brandName: product.brandName,
    status: "local-fallback",
    imageUrl: product.imageUrl,
    reason: lastError,
  };
}

async function runPool(items, worker, size) {
  const results = [];
  let index = 0;
  async function next() {
    while (index < items.length) {
      const current = index++;
      results[current] = await worker(items[current], current);
      if ((current + 1) % 50 === 0) process.stdout.write(`Cached ${current + 1}/${items.length}\n`);
    }
  }
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, next));
  return results;
}

await fs.mkdir(imageDir, { recursive: true });
const report = await runPool(products, cacheProduct, concurrency);

await fs.writeFile(productsPath, `${JSON.stringify(products, null, 2)}\n`);
await fs.writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`);

const summary = report.reduce((acc, item) => {
  acc[item.status] = (acc[item.status] ?? 0) + 1;
  return acc;
}, {});

console.log(
  JSON.stringify(
    {
      summary,
      total: products.length,
      localImages: products.filter((product) => product.imageUrl?.startsWith("/product-images/")).length,
      report: reportPath,
    },
    null,
    2,
  ),
);
