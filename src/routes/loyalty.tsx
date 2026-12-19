import { createFileRoute } from "@tanstack/react-router";
import { LoyaltyPage } from "@/components/market/account";

export const Route = createFileRoute("/loyalty")({ component: LoyaltyPage });
