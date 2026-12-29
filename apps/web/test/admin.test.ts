import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "../app/api/admin/[change]/route.ts";
import FeesPage from "../app/admin/fees/page.tsx";
import OrganisersPage from "../app/admin/organisers/page.tsx";
import LateRefundsPage from "../app/admin/refunds/page.tsx";
import { findWork, isBarred, type Work } from "../app/dashboard/work.ts";
import { words } from "../lib/words.ts";
import { backendAnswers, shown } from "./visit.ts";

const cookies = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      cookies.has(name) ? { value: cookies.get(name) } : undefined,
  }),
}));
vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({}),
}));
vi.mock("../components/logo.tsx", () => ({ Logo: () => null }));

beforeEach(() => {
  cookies.clear();
  cookies.set("dashboardSession", "my-account");
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

const reads = ["Organization.view", "PlatformSettings.view", "User.view"];

const who = (permissions: string[] | null) => ({
  CurrentUser: {
    currentUser: {
      id: "usr_1",
      name: "Noa Visser",
      email: "support@example.com",
      isShared: true,
      organizationRole: [],
      platformRole: permissions && { roleName: "support", permissions },
    },
  },
});

const organisers = {
  AdminOrganisers: {
    platformOrganizers: {
      organizers: [
        {
          id: "org_1",
          name: "Olga Presents",
          dateCreated: "2026-12-01T10:00:00.000Z",
          isBlocked: false,
        },
      ],
      nextCursor: null,
    },
  },
};

const fees = {
  AdminFees: {
    platformSettings: {
      version: 3,
      languages: ["en", "nl"],
      feeBasisPoints: 400,
      currencyFees: [{ priceCurrency: "EUR", feeInCents: 99 }],
    },
    feePromotions: [],
  },
};

const redirectTo = (path: string) => ({
  digest: expect.stringContaining(path) as string,
});

describe("the pages of Stagedoor", () => {
  it("send someone without a platform role to their account", async () => {
    backendAnswers(who(null));
    await expect(
      OrganisersPage({ searchParams: Promise.resolve({}) }),
    ).rejects.toMatchObject(redirectTo("/account"));
  });

  it("ask nothing that the role may not see", async () => {
    const asked = backendAnswers(who(reads));
    const page = shown(
      await LateRefundsPage({ searchParams: Promise.resolve({}) }),
    );
    expect(page.words).toContain("Your role may not see this.");
    expect(new Set(asked.map((one) => one.name))).toEqual(
      new Set(["CurrentUser"]),
    );
  });

  it("show only the changes that the role may make", async () => {
    backendAnswers({ ...who(reads), ...organisers, ...fees });
    const list = shown(
      await OrganisersPage({ searchParams: Promise.resolve({}) }),
    );
    expect(list.link("Olga Presents")).toBe("/dashboard?organizer=org_1");
    expect(list.buttons).not.toContain("Block");
    expect(list.link("Late refunds")).toBeUndefined();
    const settings = shown(await FeesPage());
    expect(settings.words).toContain("4% plus €0.99 per ticket.");
    expect(settings.buttons).not.toContain("Change fee");
    expect(settings.words).not.toContain("What we earned");
  });

  it("bar a shared demo account only at its own organiser", () => {
    const account = { isShared: true } as Work["account"];
    const role = {} as Work["role"];
    expect(isBarred({ account, role, isVisit: false })).toBe(true);
    expect(isBarred({ account, role, isVisit: true })).toBe(false);
  });

  it("let support look at an organiser, also with a shared account", async () => {
    backendAnswers({ ...who(reads), ...organisers });
    const work = await findWork("/dashboard", "org_1");
    expect(work.role.organizer.name).toBe("Olga Presents");
    expect(isBarred(work)).toBe(false);
  });
});

const change = (name: string, body: object, origin = "http://web") =>
  POST(
    new Request(`http://web/api/admin/${name}`, {
      method: "POST",
      headers: { host: "web", origin },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ change: name }) },
  );

describe("a change by support or an admin", () => {
  it("goes with the token of the account, and only from our own pages", async () => {
    const asked = backendAnswers({ BlockUser: { blockUser: { id: "usr_2" } } });
    const block = { id: "usr_2", reason: "Sold on tickets" };
    expect((await change("block-user", block, "http://evil")).status).toBe(403);
    expect(asked).toEqual([]);
    expect((await change("block-user", block)).status).toBe(200);
    expect(asked[0]!.headers.get("authorization")).toBe("Bearer my-account");
    expect(asked[0]!.variables).toEqual({
      input: { userId: "usr_2", reason: "Sold on tickets" },
    });
  });

  it("turns what was typed into cents and hundredths", async () => {
    const asked = backendAnswers({
      ChangePlatformSettings: { changePlatformSettings: { version: 4 } },
    });
    await change("change-fees", {
      version: 3,
      percentage: "4,5",
      fees: { EUR: "0.99" },
      languages: ["en"],
      reason: "A new year",
    });
    expect(asked[0]!.variables).toMatchObject({
      input: {
        feeBasisPoints: 450,
        currencyFees: [{ priceCurrency: "EUR", feeInCents: 99 }],
      },
    });
  });

  it("names the field that it can't read", async () => {
    backendAnswers({});
    const answer = await change("start-promotion", {
      kind: "percentage",
      value: "10",
      validFrom: "soon",
    });
    expect(await answer.json()).toEqual({
      code: "invalidInput",
      field: "validFrom",
    });
  });

  it("counts the last day of a promotion whole", async () => {
    const asked = backendAnswers({
      StartFeePromotion: { startFeePromotion: { id: "fpr_1" } },
    });
    await change("start-promotion", {
      name: "New year",
      kind: "amount",
      value: "1",
      priceCurrency: "EUR",
      validFrom: "2027-01-01",
      validThrough: "2027-01-07",
    });
    expect(asked[0]!.variables).toEqual({
      input: {
        name: "New year",
        kind: "amount",
        value: 100,
        priceCurrency: "EUR",
        validFrom: "2027-01-01T00:00:00.000Z",
        validThrough: "2027-01-08T00:00:00.000Z",
      },
    });
  });
});

const site = (languages: string[]) => ({
  SiteSettings: { siteSettings: { languages } },
});

describe("the language of a visitor", () => {
  it("is the one that they chose, when the website offers it", async () => {
    cookies.set("language", "nl");
    backendAnswers(site(["en", "nl"]));
    expect((await words()).nav.signIn).toBe("Inloggen");
  });

  it("is English when the website doesn't offer it", async () => {
    cookies.set("language", "nl");
    backendAnswers(site(["en"]));
    expect((await words()).nav.signIn).toBe("Sign in");
  });
});
