import { createFileRoute } from "@tanstack/react-router";
import { SellPage } from "@/components/market/account";

export const Route = createFileRoute("/sell")({ component: SellPage });
