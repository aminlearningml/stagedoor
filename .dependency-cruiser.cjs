// Keeps the parts apart (ADR-002 and ADR-006).
module.exports = {
  forbidden: [
    {
      name: "module-inside",
      comment: "Use a module through its index.ts, never through its inside.",
      severity: "error",
      from: { pathNot: ["^apps/backend/test/", "^apps/backend/src/modules/"] },
      to: {
        path: "^apps/backend/src/modules/[^/]+/",
        pathNot: "^apps/backend/src/modules/[^/]+/index\\.ts$",
      },
    },
    {
      name: "module-inside-from-module",
      comment: "A module uses another module only through its index.ts.",
      severity: "error",
      from: { path: "^apps/backend/src/modules/([^/]+)/" },
      to: {
        path: "^apps/backend/src/modules/[^/]+/",
        pathNot: [
          "^apps/backend/src/modules/$1/",
          "^apps/backend/src/modules/[^/]+/index\\.ts$",
        ],
      },
    },
    {
      name: "apps-apart",
      comment:
        "An app never imports code from another app. They talk over the network.",
      severity: "error",
      from: { path: "^apps/([^/]+)/" },
      to: { path: "^apps/", pathNot: "^apps/$1/" },
    },
    {
      name: "declared-packages",
      comment:
        "A package must be listed in package.json. npm alone would not notice.",
      severity: "error",
      from: {},
      to: { dependencyTypes: ["npm-no-pkg", "npm-unknown"] },
    },
    {
      name: "no-circle",
      severity: "error",
      from: {},
      to: { circular: true },
    },
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    exclude: { path: "(^|/)(generated|\\.next)/" },
    combinedDependencies: true,
    tsPreCompilationDeps: true,
    tsConfig: { fileName: "tsconfig.base.json" },
  },
};
