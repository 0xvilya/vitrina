import { createFileRoute } from "@tanstack/react-router";
import { CatalogPage } from "@/components/market/browse";

type CatalogSearch = { q: string; category: string; sort: string };

export const Route = createFileRoute("/catalog")({
  validateSearch: (search: Record<string, unknown>): CatalogSearch => ({
    q: typeof search.q === "string" ? search.q : "",
    category: typeof search.category === "string" ? search.category : "",
    sort: typeof search.sort === "string" ? search.sort : "new",
  }),
  component: CatalogPage,
});
