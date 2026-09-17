# Neuroglancer static client

Prebuilt client of [google/neuroglancer](https://github.com/google/neuroglancer),
embedded same-origin by `viewer/LsdViewerPage.tsx` (route `/thesis/viewer`).

- Version: v2.41.2, commit `e13f1f4c62918f2ea07b12f2116bdcb6767b1499`
- Built: 2026-09-17, Node 24.17, `npm i --allow-git=all && npm run build`, output `dist/client`
- Changes versus the upstream build output: `index.html` renamed to `viewer.html`
  (asset URLs are relative, so this is safe, and it keeps Vite and Azure Static
  Web Apps from treating `/ng/` as a directory index); source maps and the two
  OAuth helper pages (`bossauth.html`, `google_oauth2_redirect.html`) left out.
- Licence: Apache-2.0, Copyright Google Inc. See the upstream repository.

npm 12 refuses git dependencies by default and Neuroglancer pulls its icon set
(`ikonate`) from a pinned GitHub commit, hence `--allow-git=all` for that one
install. The build reports 7 TypeScript errors, all in `tests/kvstore/zip.spec.ts`
(missing `yauzl` types); they do not affect the client bundle.

The data is not here. It lives in Azure Blob Storage, see
`scripts/build_ng_precomputed.py` and `viewer/ngState.ts`.

To upgrade: rebuild from a newer tag, replace the files in this folder, rename
`index.html` again. `staticwebapp.config.json` must keep `/ng/*` in
`navigationFallback.exclude`.
