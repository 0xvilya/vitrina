import { createFileRoute } from "@tanstack/react-router";
import { SettingsPage } from "@/components/market/account";

export const Route = createFileRoute("/settings")({ component: SettingsPage });
