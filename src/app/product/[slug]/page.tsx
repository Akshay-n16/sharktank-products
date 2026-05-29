import Link from "next/link";
import { notFound } from "next/navigation";
import {
  formatLakhs,
  formatPercent,
  getDealLabel,
  getInvestors,
  getProductBySlug,
  products,
} from "@/lib/products";
import { ProductVisual } from "@/components/product-visual";
import { ArrowLeft, ExternalLink, ShieldCheck } from "lucide-react";
import type { Product } from "@/lib/types";

export function generateStaticParams() {
  return products.map((product) => ({ slug: product.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const product = getProductBySlug(slug);
  if (!product) return {};
  return {
    title: `${product.brandName} | Shark Tank India Product Details`,
    description: `${product.brandName}: ${product.shortDescription}. Season ${product.season}, Episode ${product.episode}.`,
  };
}

export default async function ProductPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const product = getProductBySlug(slug);
  if (!product) notFound();

  const dealLabel = getDealLabel(product);
  const metrics = getBusinessSnapshot(product);
  const founders = product.founders?.length ? product.founders : ["Founder details not verified yet"];
  const summary = product.editorial?.summary || product.shortDescription;
  const productDescription = product.editorial?.productDescription || product.shortDescription;

  return (
    <main className="detail-shell">
      <div className="detail-bg" />
      <div className="detail-wrap">
        <Link className="back-link" href="/">
          <ArrowLeft size={18} />
          Back to directory
        </Link>

        <section className="detail-hero">
          <ProductVisual product={product} large />
          <div className="detail-copy">
            <span className={`status-chip ${product.deal.acceptedOffer ? "funded" : "unfunded"}`}>
              {dealLabel}
            </span>
            <h1>{product.brandName}</h1>
            <p>{product.shortDescription}</p>
            <div className="detail-meta">
              <span>Season {product.season}</span>
              <span>Episode {product.episode}</span>
              <span>{product.category}</span>
              {product.city && <span>{product.city}</span>}
            </div>
            <div className="detail-actions">
              {product.officialWebsite ? (
                <a className="primary-link" href={product.officialWebsite} target="_blank" rel="noreferrer">
                  Visit official site
                  <ExternalLink size={16} />
                </a>
              ) : (
                <span className="primary-link disabled">Buy link pending</span>
              )}
              <span className="source-note">
                <ShieldCheck size={16} />
                {product.verification.status.replace("_", " ")}
              </span>
            </div>
          </div>
        </section>

        <section className="story-panel">
          <div>
            <span className="eyebrow">Product brief</span>
            <h2>About {product.brandName}</h2>
          </div>
          <p>{summary}</p>
          {product.editorial?.conclusion && <p className="muted-copy">{product.editorial.conclusion}</p>}
          <div className="source-row">
            <span>{product.editorial?.sourceLabel || "Local dataset summary"}</span>
            {product.editorial?.sourceUrl && (
              <a href={product.editorial.sourceUrl} target="_blank" rel="noreferrer">
                View source
                <ExternalLink size={14} />
              </a>
            )}
          </div>
        </section>

        <section className="detail-grid">
          <article className="detail-panel">
            <h2>Pitch Ask</h2>
            <dl>
              <div>
                <dt>Ask amount</dt>
                <dd>{formatLakhs(product.ask.amountLakhs)}</dd>
              </div>
              <div>
                <dt>Equity offered</dt>
                <dd>{formatPercent(product.ask.equityPercent)}</dd>
              </div>
              <div>
                <dt>Requested valuation</dt>
                <dd>{formatLakhs(product.ask.valuationLakhs)}</dd>
              </div>
            </dl>
          </article>

          <article className="detail-panel highlighted">
            <h2>Deal Shown</h2>
            <dl>
              <div>
                <dt>Funding</dt>
                <dd>{product.deal.acceptedOffer ? formatLakhs(product.deal.amountLakhs) : "No accepted deal"}</dd>
              </div>
              <div>
                <dt>Equity</dt>
                <dd>{formatPercent(product.deal.equityPercent)}</dd>
              </div>
              <div>
                <dt>Debt</dt>
                <dd>{product.deal.debtLakhs ? `${formatLakhs(product.deal.debtLakhs)} at ${formatPercent(product.deal.debtInterestPercent)}` : "None shown"}</dd>
              </div>
            </dl>
          </article>

          <article className="detail-panel wide">
            <h2>Investors</h2>
            <div className="investor-list">
              {getInvestors(product).map((investor) => (
                <span key={investor}>{investor}</span>
              ))}
            </div>
          </article>

          <article className="detail-panel wide">
            <h2>Founders & Presenters</h2>
            <div className="investor-list">
              {founders.map((founder) => (
                <span key={founder}>{founder}</span>
              ))}
            </div>
            {product.businessMetrics?.presenterCount ? (
              <p className="panel-note">
                {product.businessMetrics.presenterCount} presenter{product.businessMetrics.presenterCount > 1 ? "s" : ""} appeared on the pitch
                {product.businessMetrics.pitchersAverageAge ? `; pitcher age band listed as ${product.businessMetrics.pitchersAverageAge.toLowerCase()}.` : "."}
              </p>
            ) : (
              <p className="panel-note">Presenter count is not available in the current dataset.</p>
            )}
          </article>

          <article className="detail-panel">
            <h2>Product</h2>
            <dl>
              <div>
                <dt>What they sell</dt>
                <dd>{productDescription}</dd>
              </div>
              <div>
                <dt>Category</dt>
                <dd>{product.category}</dd>
              </div>
              <div>
                <dt>Location</dt>
                <dd>{[product.city, product.state].filter(Boolean).join(", ") || "Not disclosed"}</dd>
              </div>
            </dl>
          </article>

          <article className="detail-panel highlighted">
            <h2>Business Snapshot</h2>
            <dl>
              {metrics.map((metric) => (
                <div key={metric.label}>
                  <dt>{metric.label}</dt>
                  <dd>{metric.value}</dd>
                </div>
              ))}
            </dl>
          </article>
        </section>

        <section className="story-panel compact">
          <div>
            <span className="eyebrow">Highlights</span>
            <h2>Product Features & Notes</h2>
          </div>
          <ul className="feature-list">
            {(product.features?.length ? product.features : [`Product focus: ${product.shortDescription}.`]).slice(0, 8).map((feature) => (
              <li key={feature}>{feature}</li>
            ))}
          </ul>
        </section>

        <section className="disclaimer">
          Deal figures are stored as pitch/show data from public sources. The final post-show closing status should be verified separately before publishing editorial claims. This site is independent and not affiliated with Shark Tank India, SonyLIV, or SET India.
        </section>
      </div>
    </main>
  );
}

function getBusinessSnapshot(product: Product) {
  const metrics = product.businessMetrics;
  return [
    { label: "Started in", value: metrics?.startedIn || "Not shown" },
    { label: "Monthly sales", value: formatMetricLakhs(metrics?.monthlySalesLakhs) },
    { label: "Yearly revenue", value: formatMetricLakhs(metrics?.yearlyRevenueLakhs) },
    { label: "Gross margin", value: formatMetricPercent(metrics?.grossMarginPercent) },
    { label: "Net margin", value: formatMetricPercent(metrics?.netMarginPercent) },
    { label: "SKUs", value: metrics?.skuCount ? metrics.skuCount.toLocaleString("en-IN") : "Not shown" },
  ];
}

function formatMetricLakhs(value?: number) {
  if (value === undefined || value === null) return "Not shown";
  if (value >= 100) {
    const crores = value / 100;
    return `Rs ${Number.isInteger(crores) ? crores : crores.toFixed(1)} Cr`;
  }
  return `Rs ${value.toLocaleString("en-IN")} L`;
}

function formatMetricPercent(value?: number) {
  if (value === undefined || value === null) return "Not shown";
  return `${Number.isInteger(value) ? value : value.toFixed(2)}%`;
}
