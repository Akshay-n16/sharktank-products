import fs from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const productsPath = path.join(root, "src", "data", "products.json");
const reportPath = path.join(root, "data", "processed", "product-image-fallback-report.json");
const products = JSON.parse(await fs.readFile(productsPath, "utf8"));

const concurrency = Number(parseArgs(process.argv.slice(2)).concurrency ?? 12);

function parseArgs(args) {
  return args.reduce((acc, arg) => {
    const [key, value] = arg.replace(/^--/, "").split("=");
    acc[key] = value ?? true;
    return acc;
  }, {});
}

function hash(value) {
  let output = 0;
  for (let index = 0; index < value.length; index += 1) {
    output = (output * 31 + value.charCodeAt(index)) >>> 0;
  }
  return output % 100000;
}

function queryFor(product) {
  const text = `${product.category} ${product.shortDescription}`.toLowerCase();
  if (/momo|snack|food|beverage|pickle|chocolate|chips|tea|coffee|drink|restaurant|bakery|protein|butter|spice/.test(text)) {
    return "food,product";
  }
  if (/beauty|cosmetic|skin|hair|fashion|apparel|clothing|shirt|wear|jewellery|jewelry|sneaker|footwear/.test(text)) {
    return "fashion,product";
  }
  if (/vehicle|scooter|electric|mobility|bike|motor|helmet|automotive/.test(text)) {
    return "scooter,electric";
  }
  if (/medical|health|wellness|diabetes|device|care|urine|renal|doctor|fitness/.test(text)) {
    return "healthcare,device";
  }
  if (/software|technology|app|ai|vr|platform|fintech|education|learning|course|robot/.test(text)) {
    return "technology,product";
  }
  if (/home|furniture|decor|toy|wood|kitchen|storage|lifestyle/.test(text)) {
    return "home,product";
  }
  if (/farm|agri|plant|clean|green|environment|solar|water/.test(text)) {
    return "farm,product";
  }
  return "startup,product";
}

async function resolvePhoto(product) {
  const query = queryFor(product);
  const lock = hash(product.slug);
  const url = `https://loremflickr.com/800/500/${query}/all?lock=${lock}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(url, {
      redirect: "follow",
      signal: controller.signal,
      headers: {
        "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36",
        accept: "image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8",
      },
    });
    const contentType = response.headers.get("content-type") || "";
    if (!response.ok || !contentType.toLowerCase().startsWith("image/")) {
      throw new Error(`No fallback image: HTTP ${response.status} ${contentType}`);
    }
    product.imageUrl = response.url;
    product.imageSourceUrl = url;
    product.imageSourceType = "public-photo-fallback";
    product.imageAlt = `${product.brandName} category photo`;
    return { slug: product.slug, brandName: product.brandName, status: "filled", query, imageUrl: response.url };
  } catch (error) {
    // Last-resort deterministic photo service. This is not product-specific, but it
    // guarantees the UI never has an empty or broken image slot.
    const fallback = `https://picsum.photos/seed/${encodeURIComponent(product.slug)}/800/500`;
    product.imageUrl = fallback;
    product.imageSourceUrl = fallback;
    product.imageSourceType = "fallback-photo";
    product.imageAlt = `${product.brandName} fallback photo`;
    return {
      slug: product.slug,
      brandName: product.brandName,
      status: "filled-last-resort",
      query,
      imageUrl: fallback,
      reason: error instanceof Error ? error.message : String(error),
    };
  } finally {
    clearTimeout(timeout);
  }
}

async function runPool(items, worker, size) {
  const results = [];
  let index = 0;
  async function next() {
    while (index < items.length) {
      const current = index++;
      results[current] = await worker(items[current], current);
      if ((current + 1) % 50 === 0) process.stdout.write(`Filled ${current + 1}/${items.length}\n`);
    }
  }
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, next));
  return results;
}

const missing = products.filter((product) => !product.imageUrl);
const report = await runPool(missing, resolvePhoto, concurrency);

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
      withImagesAfterFallback: products.filter((product) => product.imageUrl).length,
      total: products.length,
      report: reportPath,
    },
    null,
    2,
  ),
);
