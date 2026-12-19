import { createFileRoute } from "@tanstack/react-router";
import { TaskPage } from "@/components/market/trade";

export const Route = createFileRoute("/tasks/$id")({ component: TaskPage });
