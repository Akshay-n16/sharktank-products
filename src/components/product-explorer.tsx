"use client";

import { useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowUpRight,
  BarChart3,
  CheckCircle2,
  ChevronRight,
  CircleDollarSign,
  Filter,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
} from "lucide-react";
import { clsx } from "clsx";
import type { Product } from "@/lib/types";
import { formatLakhs, formatPercent, getDealLabel } from "@/lib/products";
import { ProductVisual } from "./product-visual";

type ExplorerProps = {
  products: Product[];
  featuredProducts: Product[];
  stats: {
    total: number;
    deals: number;
    totalInvested: number;
    categories: number;
    seasons: number;
  };
};

type SortMode = "episode" | "funding" | "brand";

const allValue = "all";

export function ProductExplorer({ products, featuredProducts, stats }: ExplorerProps) {
  const [search, setSearch] = useState("");
  const [season, setSeason] = useState(allValue);
  const [category, setCategory] = useState(allValue);
  const [dealStatus, setDealStatus] = useState(allValue);
  const [sort, setSort] = useState<SortMode>("episode");

  const seasons = useMemo(
    () => [...new Set(products.map((product) => product.season))].sort((a, b) => a - b),
    [products],
  );
  const categories = useMemo(
    () => [...new Set(products.map((product) => product.category))].sort((a, b) => a.localeCompare(b)).slice(0, 28),
    [products],
  );

  const filteredProducts = useMemo(() => {
    const query = search.trim().toLowerCase();
    return products
      .filter((product) => {
        const matchesSearch =
          !query ||
          product.brandName.toLowerCase().includes(query) ||
          product.shortDescription.toLowerCase().includes(query) ||
          product.category.toLowerCase().includes(query) ||
          product.deal.investors.join(" ").toLowerCase().includes(query);
        const matchesSeason = season === allValue || product.season === Number(season);
        const matchesCategory = category === allValue || product.category === category;
        const matchesDeal =
          dealStatus === allValue ||
          (dealStatus === "funded" && product.deal.acceptedOffer) ||
          (dealStatus === "offer" && product.deal.receivedOffer && !product.deal.acceptedOffer) ||
          (dealStatus === "no-deal" && !product.deal.receivedOffer);
        return matchesSearch && matchesSeason && matchesCategory && matchesDeal;
      })
      .sort((a, b) => {
        if (sort === "funding") return b.deal.amountLakhs - a.deal.amountLakhs;
        if (sort === "brand") return a.brandName.localeCompare(b.brandName);
        return a.pitchNumber - b.pitchNumber;
      });
  }, [category, dealStatus, products, search, season, sort]);

  const topCategories = useMemo(() => {
    const counts = new Map<string, number>();
    products.forEach((product) => counts.set(product.category, (counts.get(product.category) ?? 0) + 1));
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
  }, [products]);

  return (
    <main className="site-shell">
      <div className="motion-noise" />
      <header className="topbar">
        <Link className="brand" href="/">
          <span className="brand-mark">TF</span>
          <span>Tank Finds India</span>
        </Link>
        <nav>
          <a href="#directory">Directory</a>
          <a href="#featured">Featured</a>
          <a href="#seasons">Seasons</a>
          <a href="#disclosure">Affiliate disclosure</a>
        </nav>
      </header>

      <section className="hero-section">
        <Image
          className="hero-image"
          src="/assets/tank-finds-hero.png"
          alt="Cinematic startup product showcase"
          priority
          width={1536}
          height={1024}
        />
        <div className="hero-vignette" />
        <div className="hero-content">
          <div className="hero-copy">
            <h1>Discover Shark Tank India Products</h1>
            <p>
              Search a growing independent directory of featured brands, pitch asks,
              deal terms, investors, categories, and buy links.
            </p>
            <div className="hero-search">
              <Search size={20} />
              <input
                aria-label="Search products"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search by brand, category, season, or shark"
              />
              <a href="#directory">Browse Products</a>
            </div>
          </div>

          <div className="hero-panel" aria-label="Directory stats">
            <div className="panel-header">
              <span>Live seed data</span>
              <Sparkles size={18} />
            </div>
            <div className="stat-grid">
              <StatCard label="Products" value={stats.total.toLocaleString("en-IN")} icon={<BarChart3 size={18} />} />
              <StatCard label="Deals" value={stats.deals.toLocaleString("en-IN")} icon={<CheckCircle2 size={18} />} />
              <StatCard label="Funding shown" value={formatLakhs(stats.totalInvested)} icon={<CircleDollarSign size={18} />} />
              <StatCard label="Seasons" value={String(stats.seasons)} icon={<SlidersHorizontal size={18} />} />
            </div>
            <div className="spotlight-row">
              {featuredProducts.slice(0, 3).map((product) => (
                <Link key={product.id} href={`/product/${product.slug}`}>
                  <ProductVisual product={product} />
                  <span>{product.brandName}</span>
                  <ChevronRight size={16} />
                </Link>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="ticker" aria-label="Popular categories">
        <div>
          {topCategories.map(([name, count]) => (
            <button key={name} onClick={() => setCategory(name)}>
              {name}
              <span>{count}</span>
            </button>
          ))}
        </div>
      </section>

      <section id="directory" className="directory-section">
        <div className="section-heading">
          <div>
            <h2>Product Directory</h2>
            <p>{filteredProducts.length.toLocaleString("en-IN")} products match your current view.</p>
          </div>
          <div className="filter-icon">
            <Filter size={18} />
          </div>
        </div>

        <div className="filters">
          <label>
            Season
            <select value={season} onChange={(event) => setSeason(event.target.value)}>
              <option value={allValue}>All seasons</option>
              {seasons.map((value) => (
                <option key={value} value={value}>Season {value}</option>
              ))}
            </select>
          </label>
          <label>
            Category
            <select value={category} onChange={(event) => setCategory(event.target.value)}>
              <option value={allValue}>All categories</option>
              {categories.map((value) => (
                <option key={value} value={value}>{value}</option>
              ))}
            </select>
          </label>
          <label>
            Deal status
            <select value={dealStatus} onChange={(event) => setDealStatus(event.target.value)}>
              <option value={allValue}>All pitches</option>
              <option value="funded">Deal accepted</option>
              <option value="offer">Offer received</option>
              <option value="no-deal">No deal</option>
            </select>
          </label>
          <label>
            Sort
            <select value={sort} onChange={(event) => setSort(event.target.value as SortMode)}>
              <option value="episode">Episode order</option>
              <option value="funding">Funding amount</option>
              <option value="brand">Brand name</option>
            </select>
          </label>
        </div>

        <div className="product-grid">
          {filteredProducts.slice(0, 48).map((product, index) => (
            <ProductCard key={product.id} product={product} index={index} />
          ))}
        </div>
      </section>

      <section id="featured" className="featured-section">
        <div className="section-heading">
          <div>
            <h2>Featured Funded Products</h2>
            <p>High-funding pitches with official outbound links ready for affiliate enrichment.</p>
          </div>
        </div>
        <div className="feature-rail">
          {featuredProducts.slice(0, 6).map((product) => (
            <Link className="feature-card" key={product.id} href={`/product/${product.slug}`}>
              <ProductVisual product={product} large />
              <div>
                <span>Season {product.season} / Episode {product.episode}</span>
                <h3>{product.brandName}</h3>
                <p>{product.shortDescription}</p>
                <strong>{formatLakhs(product.deal.amountLakhs)} for {formatPercent(product.deal.equityPercent)}</strong>
              </div>
            </Link>
          ))}
        </div>
      </section>

      <section id="seasons" className="season-section">
        <div className="section-heading">
          <div>
            <h2>Explore By Season</h2>
            <p>Season pages can become SEO landing pages as the editorial data is enriched.</p>
          </div>
        </div>
        <div className="season-grid">
          {seasons.map((value) => {
            const seasonProducts = products.filter((product) => product.season === value);
            const deals = seasonProducts.filter((product) => product.deal.acceptedOffer).length;
            return (
              <button key={value} onClick={() => setSeason(String(value))}>
                <span>Season {value}</span>
                <strong>{seasonProducts.length}</strong>
                <small>{deals} deals accepted</small>
              </button>
            );
          })}
        </div>
      </section>

      <footer id="disclosure" className="footer">
        <div>
          <strong>Tank Finds India</strong>
          <p>
            Independent product directory. Not affiliated with Shark Tank India, SonyLIV, or SET India.
            Deal data is imported as public pitch/show data and should be cross-checked before final editorial publishing.
          </p>
        </div>
        <p>
          Affiliate disclosure: some outbound links may become affiliate links. If users buy through those links,
          the site may earn a commission at no additional cost to them.
        </p>
      </footer>
    </main>
  );
}

function StatCard({ label, value, icon }: { label: string; value: string; icon: React.ReactNode }) {
  return (
    <div className="stat-card">
      <span>{icon}</span>
      <strong>{value}</strong>
      <small>{label}</small>
    </div>
  );
}

function ProductCard({ product, index }: { product: Product; index: number }) {
  const status = getDealLabel(product);
  return (
    <article className="product-card" style={{ animationDelay: `${Math.min(index, 12) * 45}ms` }}>
      <ProductVisual product={product} />
      <div className="product-card-copy">
        <div className="card-topline">
          <span>S{product.season} E{product.episode}</span>
          <span className={clsx("status-chip", product.deal.acceptedOffer ? "funded" : "unfunded")}>{status}</span>
        </div>
        <h3>{product.brandName}</h3>
        <p>{product.shortDescription}</p>
        <div className="deal-strip">
          <span>
            Ask
            <strong>{formatLakhs(product.ask.amountLakhs)}</strong>
          </span>
          <span>
            Deal
            <strong>{product.deal.acceptedOffer ? formatLakhs(product.deal.amountLakhs) : "None"}</strong>
          </span>
        </div>
        <div className="card-actions">
          <Link href={`/product/${product.slug}`}>Details</Link>
          {product.officialWebsite ? (
            <a href={product.officialWebsite} target="_blank" rel="noreferrer">
              Buy product
              <ArrowUpRight size={14} />
            </a>
          ) : (
            <span>Link pending</span>
          )}
        </div>
      </div>
      <div className="verification">
        <ShieldCheck size={14} />
        Source imported
      </div>
    </article>
  );
}
