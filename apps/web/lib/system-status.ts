import { graphql } from "../generated/index.ts";
import type { SystemPartName, SystemPartsQuery } from "../generated/graphql.ts";

const query = graphql(`
  query SystemParts {
    systemParts {
      name
      works
    }
  }
`);

export type Status = "works" | "broken" | "unknown";
export type Part = { label: string; status: Status };

const labels: Record<SystemPartName, string> = {
  database: "Database",
  worker: "Worker",
  paymentSimulator: "Payment simulator",
  emailSimulator: "Email simulator",
};

/** Every part of the system, as far as the web app can tell right now. */
export async function systemStatus(backendUrl: string): Promise<Part[]> {
  const behind = await askBackend(backendUrl);
  return [
    // This code runs in the web app, so the web app works if anyone can read the answer.
    { label: "Web app", status: "works" },
    { label: "Backend", status: behind ? "works" : "broken" },
    ...Object.entries(labels).map(([name, label]): Part => {
      const works = behind?.find((part) => part.name === name)?.works;
      return {
        label,
        status: works === undefined ? "unknown" : works ? "works" : "broken",
      };
    }),
  ];
}

async function askBackend(backendUrl: string) {
  try {
    const url = new URL("/graphql", backendUrl);
    url.searchParams.set("id", query["__meta__"]!["hash"] as string);
    const response = await fetch(url, {
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    const body = (await response.json()) as { data?: SystemPartsQuery | null };
    return body.data?.systemParts;
  } catch (error) {
    console.log(
      JSON.stringify({
        level: "error",
        message: "no answer from the backend",
        error: String(error),
      }),
    );
    return undefined;
  }
}
