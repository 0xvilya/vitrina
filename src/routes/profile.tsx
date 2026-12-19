import { createFileRoute } from "@tanstack/react-router";
import { ProfilePage } from "@/components/market/account";

export const Route = createFileRoute("/profile")({ component: ProfilePage });
