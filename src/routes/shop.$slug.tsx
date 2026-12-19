import { createFileRoute } from "@tanstack/react-router";
import { ShopPage } from "@/components/market/browse";

export const Route = createFileRoute("/shop/$slug")({ component: ShopPage });
