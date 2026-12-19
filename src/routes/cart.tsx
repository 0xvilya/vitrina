import { createFileRoute } from "@tanstack/react-router";
import { CartPage } from "@/components/market/trade";

export const Route = createFileRoute("/cart")({ component: CartPage });
