import fs from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const productsPath = path.join(root, "src", "data", "products.json");
const reportPath = path.join(root, "data", "processed", "product-image-validation-report.json");
const products = JSON.parse(await fs.readFile(productsPath, "utf8"));

const concurrency = Number(parseArgs(process.argv.slice(2)).concurrency ?? 24);

function parseArgs(args) {
  return args.reduce((acc, arg) => {
    const [key, value] = arg.replace(/^--/, "").split("=");
    acc[key] = value ?? true;
    return acc;
  }, {});
}

async function probe(url) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 9000);
  try {
    const response = await fetch(url, {
      method: "GET",
      signal: controller.signal,
      redirect: "follow",
      headers: {
        "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36",
        accept: "image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8",
        range: "bytes=0-2047",
      },
    });
    const contentType = response.headers.get("content-type") || "";
    if (!response.ok) return { ok: false, reason: `HTTP ${response.status}` };
    if (!contentType.toLowerCase().startsWith("image/")) {
      return { ok: false, reason: `not image: ${contentType || "unknown content-type"}` };
    }
    return { ok: true, finalUrl: response.url, contentType };
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : String(error) };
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
      if ((current + 1) % 50 === 0) process.stdout.write(`Validated ${current + 1}/${items.length}\n`);
    }
  }
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, next));
  return results;
}

const withImages = products.filter((product) => product.imageUrl);
const report = await runPool(
  withImages,
  async (product) => {
    const result = await probe(product.imageUrl);
    if (!result.ok) {
      const removedUrl = product.imageUrl;
      delete product.imageUrl;
      delete product.imageSourceUrl;
      delete product.imageSourceType;
      delete product.imageAlt;
      return { slug: product.slug, brandName: product.brandName, status: "removed", removedUrl, reason: result.reason };
    }
    if (result.finalUrl && result.finalUrl !== product.imageUrl) product.imageUrl = result.finalUrl;
    return { slug: product.slug, brandName: product.brandName, status: "valid", imageUrl: product.imageUrl, contentType: result.contentType };
  },
  concurrency,
);

await fs.writeFile(productsPath, `${JSON.stringify(products, null, 2)}\n`);
await fs.writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`);

const summary = report.reduce((acc, item) => {
  acc[item.status] = (acc[item.status] ?? 0) + 1;
  return acc;
}, {});

console.log(JSON.stringify({ summary, withImagesAfterValidation: products.filter((product) => product.imageUrl).length, report: reportPath }, null, 2));
