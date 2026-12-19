import { createFileRoute } from "@tanstack/react-router";
import { SupportPage } from "@/components/market/account";

export const Route = createFileRoute("/support")({ component: SupportPage });
