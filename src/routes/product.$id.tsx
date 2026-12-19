import { createFileRoute } from "@tanstack/react-router";
import { ProductPage } from "@/components/market/browse";

export const Route = createFileRoute("/product/$id")({ component: ProductPage });
