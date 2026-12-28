import { StatusList } from "../components/status-list.tsx";
import { systemStatus } from "../lib/system-status.ts";

// Asked on every visit. A saved copy would show how things were, not how they are.
export const dynamic = "force-dynamic";

export default async function StatusPage() {
  const backendUrl = process.env["BACKEND_URL"];
  if (!backendUrl) throw new Error("The setting BACKEND_URL is missing");
  return (
    <main>
      <h1>System status</h1>
      <StatusList parts={await systemStatus(backendUrl)} />
    </main>
  );
}
