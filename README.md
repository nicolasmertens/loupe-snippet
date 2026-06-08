# Loupe Snippet

Standalone embeddable Loupe feedback snippet. It packages the inspector and
feedback interaction extracted from `nicolasmertens/mrtns-projects` into one
lightweight browser script.

```html
<script
  src="https://loupe-snippet.vercel.app/loupe.js"
  data-endpoint="https://loupe-omega.vercel.app"
  data-repo="nicolasmertens/1test"
  data-project="1test"
  defer
></script>
```

The script reads configuration from `data-*` attributes, renders a floating
feedback launcher, captures selected-element context, optional screenshots,
console errors, and failed network requests, then POSTs to:

```text
POST {data-endpoint}/api/collect
```

The hosted loupe endpoint turns the payload into a GitHub issue in the
configured repository.

## Build

```sh
npm ci
npm run build
```

Output: `dist/loupe.js`.

## Source References

The original app-specific React widgets are preserved in:

- `src/inspector-widget.tsx`
- `src/feedback-widget.tsx`

The bundled entrypoint is the framework-agnostic implementation in
`src/loupe.ts`.
