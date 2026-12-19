import { createFileRoute } from "@tanstack/react-router";
import { OrderPage } from "@/components/market/trade";

export const Route = createFileRoute("/orders/$id")({ component: OrderPage });
