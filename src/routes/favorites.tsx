import { createFileRoute } from "@tanstack/react-router";
import { FavoritesPage } from "@/components/market/account";

export const Route = createFileRoute("/favorites")({ component: FavoritesPage });
