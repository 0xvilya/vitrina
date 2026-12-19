import { createFileRoute } from "@tanstack/react-router";
import { SignCard, Shell, Wordmark } from "@/components/market/shell";

export const Route = createFileRoute("/login")({
  component: function Login() {
    return (
      <Shell>
        <div className="space-y-4 px-4 pt-8">
          <Wordmark />
          <SignCard />
        </div>
      </Shell>
    );
  },
});
