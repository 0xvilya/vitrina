import { createFileRoute } from "@tanstack/react-router";
import { HomePage } from "@/components/market/browse";

export const Route = createFileRoute("/")({ component: HomePage });
