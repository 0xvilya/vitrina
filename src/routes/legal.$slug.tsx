import { createFileRoute } from "@tanstack/react-router";
import { LegalPage } from "@/components/market/account";

export const Route = createFileRoute("/legal/$slug")({ component: LegalPage });
