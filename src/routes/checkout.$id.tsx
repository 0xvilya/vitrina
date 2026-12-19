import { createFileRoute } from "@tanstack/react-router";
import { CheckoutPage } from "@/components/market/trade";

export const Route = createFileRoute("/checkout/$id")({ component: CheckoutPage });
