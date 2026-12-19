import { createFileRoute } from "@tanstack/react-router";
import { SellerPage } from "@/components/market/account";

export const Route = createFileRoute("/seller")({ component: SellerPage });
