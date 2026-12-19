import { createFileRoute } from "@tanstack/react-router";
import { AdminPage } from "@/components/market/account";

export const Route = createFileRoute("/admin")({ component: AdminPage });
