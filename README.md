# Decepticon Docs

Source for the Decepticon documentation by Bitter Security, built with [Mintlify](https://mintlify.com).
Site config and navigation live in `docs.json`; pages are MDX under `en/` and `ko/` (kept 1:1).

## Preview locally

```bash
npx mintlify@latest dev
```

## Running checks

CI runs **locally** (we don't use paid GitHub Actions minutes), so run this before opening a PR:

```bash
scripts/ci.sh
```

It runs, in order:

| Step | Command | Fails when |
|---|---|---|
| Build validation | `npx mintlify validate` | `docs.json` / MDX doesn't build |
| Link check | `npx mintlify broken-links` | any internal link points at a missing page |
| EN/KO parity | `node scripts/check-parity.mjs` | navigation, document links, accessibility structure or fenced-example placeholders fail the offline checks described below |
| Parity fixtures | `node --test scripts/check-parity.test.mjs` | a parity checker fixture fails |

Logs go to `/workspace/out/local-ci-<short-sha>/` (`validate.log`, `broken-links.log`, `parity.log`, `parity-tests.log`, `summary.txt`);
override with `CI_OUT_ROOT=/some/dir`. The mintlify CLI version is pinned in the script; override with `MINTLIFY_VERSION=latest`.
Requires Node 20+.

The parity checker also runs offline on its own: `node scripts/check-parity.mjs [docs-root]`.
Pass `--json` for an aggregate-only result, for example `node scripts/check-parity.mjs --json`.
The JSON object contains `schema_version` (1), `status` (`pass` or `fail`), and
`errors` (a nonnegative count); it never includes individual diagnostics. Both
output modes exit nonzero on failure. The offline link check covers literal
Markdown links and quoted MDX `href` values pointing to locale document routes;
it does not validate fragments, assets, external links, or dynamic expressions.
Mintlify's link check remains the broader check.

The offline checker also flags skipped Markdown heading levels (the page title
is treated as h1), duplicate explicit heading `{#id}` or HTML/MDX `id`
anchors within a page, missing literal `<img>` alt attributes, and generic image
alternatives such as "image" or "screenshot". Empty alt text marks an image as
decorative; dynamic MDX alt expressions are not inspected. Frontmatter,
comments, fenced examples and inline code are excluded from these checks.
It compares the counts of explicitly delimited uppercase `${NAME}` and
`{{NAME}}` placeholders in fenced examples between matching EN/KO pages.
This is a structural check, not a translation, image-description quality or
full code-example equivalence review.

When you add a page, add both `en/<path>.mdx` and `ko/<path>.mdx` and list both in `docs.json`.

`.github/workflows/docs-ci.yml` (optional) runs the same script on pull requests if Actions is ever enabled.
