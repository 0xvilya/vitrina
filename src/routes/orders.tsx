import { createFileRoute } from "@tanstack/react-router";
import { OrdersPage } from "@/components/market/trade";

export const Route = createFileRoute("/orders")({ component: OrdersPage });
