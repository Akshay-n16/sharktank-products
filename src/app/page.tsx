import { ProductExplorer } from "@/components/product-explorer";
import { getFeaturedProducts, getStats, products } from "@/lib/products";

export default function Home() {
  return (
    <ProductExplorer
      products={products}
      featuredProducts={getFeaturedProducts()}
      stats={getStats()}
    />
  );
}
