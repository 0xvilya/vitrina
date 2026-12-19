import { createFileRoute } from "@tanstack/react-router";
import { NotesPage } from "@/components/market/account";

export const Route = createFileRoute("/notifications")({ component: NotesPage });
