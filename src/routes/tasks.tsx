import { createFileRoute } from "@tanstack/react-router";
import { TasksPage } from "@/components/market/trade";

export const Route = createFileRoute("/tasks")({ component: TasksPage });
