# `@cloudflare/vite-plugin` overrides child environment `outDir`

Minimal reproduction for a bug where `@cloudflare/vite-plugin` unconditionally overrides the `build.outDir` for child environments (like `ssr`), ignoring config set by prior plugins.

## The bug

When using `childEnvironments: ['ssr']` and `cloudflare()` is registered **before** another plugin that sets `environments.ssr.build.outDir`, the cloudflare plugin's value wins because Vite's `config` hook merge is "first value wins" for scalar properties.

Spiceflow deliberately nests SSR output inside the RSC directory (`dist/rsc/ssr`) so workerd can resolve the import. But the cloudflare plugin always computes `dist/ssr` (sibling), which causes a 500 on every page render:

```
Error: No such module "../ssr/index.js"
```

The RSC entry at `dist/rsc/index.js` imports `"../ssr/index.js"`, which resolves on the filesystem when SSR is at `dist/ssr/`, but fails in workerd because module resolution can't traverse above the entry root.

## Root cause

`@cloudflare/vite-plugin` creates environment options in [`src/plugins/config.ts`](https://github.com/cloudflare/workers-sdk/blob/main/packages/vite-plugin-cloudflare/src/plugins/config.ts#L216-L226):

```ts
const childConfigs = childEnvironmentNames.map(
  (childEnvironmentName) => [
    childEnvironmentName,
    createCloudflareEnvironmentOptions({
      ...sharedOptions,
      environmentName: childEnvironmentName,
    }),
  ]
);
```

`createCloudflareEnvironmentOptions` always sets:

```ts
build: {
  outDir: getOutputDirectory(userConfig, environmentName),
}
```

This reads from the raw `userConfig` and always computes `dist/<envName>`, ignoring any existing `environments.<name>.build.outDir` from prior plugins.

## Reproduce

```bash
pnpm install
pnpm build
```

Check where SSR landed:

```bash
ls dist/ssr/index.js        # exists (wrong: sibling)
ls dist/rsc/ssr/index.js    # does not exist (should be here: nested)
```

Check the import path in the RSC entry:

```bash
grep 'ssr/index' dist/rsc/index.js
# import("../ssr/index.js") — can't resolve in workerd
```

## Plugin order matters

Swap cloudflare to **after** spiceflow in `vite.config.ts` and rebuild. SSR output moves to `dist/rsc/ssr/` (correct). This works because Vite's config merge gives the first setter priority.

## Expected fix

`getOutputDirectory` should check whether `userConfig.environments?.[environmentName]?.build?.outDir` is already set (by a prior plugin's config merge) and respect it, rather than always computing a new path.

## Versions

- `vite`: 8.0.11 (also reproduces on 8.0.8, 8.0.10)
- `@cloudflare/vite-plugin`: 1.36.3 (also on 1.34.0)
- `spiceflow`: 1.24.1-rsc.0 (also on 1.23.1-rsc.0)
