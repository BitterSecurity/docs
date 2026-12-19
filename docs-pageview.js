// Privacy-preserving docs analytics scaffold. Disabled until a dedicated,
// first-party collector and its privacy disclosure are verified.
// Route allowlist comes from the public routes in docs.json.
(() => {
  const collector = ""; // Keep blank in this PR: no network requests.
  if (location.origin !== "https://docs.decepticon.red" || !collector) return;

  const endpoint = new URL(collector);
  if (endpoint.origin !== "https://decepticon.red" || endpoint.username ||
      endpoint.password || endpoint.search || endpoint.hash) return;

  const publicRoutes = new Set([
    "/en/architecture/agents",
    "/en/architecture/infrastructure",
    "/en/architecture/middleware-stack",
    "/en/cli-reference",
    "/en/concepts/mitre-attack",
    "/en/concepts/red-team-lifecycle",
    "/en/concepts/roles-and-cells",
    "/en/concepts/threat-emulation",
    "/en/concepts/tradecraft",
    "/en/contributing/contributing-guide",
    "/en/contributing/developer-setup",
    "/en/features/autonomous-execution",
    "/en/features/benchmark-evaluation",
    "/en/features/c2-integration",
    "/en/features/dynamic-infrastructure",
    "/en/features/engagement-planning",
    "/en/features/knowledge-graph",
    "/en/features/multi-model-routing",
    "/en/features/offensive-vaccine-pipeline",
    "/en/features/opplan-system",
    "/en/features/skill-system",
    "/en/getting-started/configuration",
    "/en/getting-started/library-usage",
    "/en/getting-started/quick-start",
    "/en/introduction/history-and-evolution",
    "/en/introduction/overview",
    "/en/introduction/pentesting-vs-redteaming",
    "/en/introduction/roadmap",
    "/en/vision/autonomous-hacking",
    "/en/vision/core-philosophy",
    "/en/vision/target-architecture",
    "/en/vision/why-open-source",
    "/ko/architecture/agents",
    "/ko/architecture/infrastructure",
    "/ko/architecture/middleware-stack",
    "/ko/cli-reference",
    "/ko/concepts/mitre-attack",
    "/ko/concepts/red-team-lifecycle",
    "/ko/concepts/roles-and-cells",
    "/ko/concepts/threat-emulation",
    "/ko/concepts/tradecraft",
    "/ko/contributing/contributing-guide",
    "/ko/contributing/developer-setup",
    "/ko/features/autonomous-execution",
    "/ko/features/benchmark-evaluation",
    "/ko/features/c2-integration",
    "/ko/features/dynamic-infrastructure",
    "/ko/features/engagement-planning",
    "/ko/features/knowledge-graph",
    "/ko/features/multi-model-routing",
    "/ko/features/offensive-vaccine-pipeline",
    "/ko/features/opplan-system",
    "/ko/features/skill-system",
    "/ko/getting-started/configuration",
    "/ko/getting-started/library-usage",
    "/ko/getting-started/quick-start",
    "/ko/introduction/history-and-evolution",
    "/ko/introduction/overview",
    "/ko/introduction/pentesting-vs-redteaming",
    "/ko/introduction/roadmap",
    "/ko/vision/autonomous-hacking",
    "/ko/vision/core-philosophy",
    "/ko/vision/target-architecture",
    "/ko/vision/why-open-source"
  ]);
  const doNotTrack = () =>
    navigator.globalPrivacyControl === true ||
    [navigator.doNotTrack, window.doNotTrack, navigator.msDoNotTrack]
      .some((value) => value === "1" || value === 1 || value === "yes");

  let lastPath;
  function pageview() {
    if (document.prerendering || doNotTrack()) return;
    const path = location.pathname.replace(/\/$/, "");
    if (path === lastPath) return;
    lastPath = path;
    if (!publicRoutes.has(path)) return;

    void fetch(endpoint.href, {
      method: "POST",
      mode: "cors",
      credentials: "omit",
      referrerPolicy: "no-referrer",
      redirect: "error",
      keepalive: true,
      headers: { "content-type": "text/plain;charset=UTF-8" },
      body: JSON.stringify({ path }),
    }).catch(() => {});
  }

  document.addEventListener("mintlify:navigate", pageview);
  document.addEventListener("prerenderingchange", pageview, { once: true });
  pageview();
})();
