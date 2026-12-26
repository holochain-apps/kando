// Import this first: ui/src/stores/kando.ts reads `window` when it loads. A Syn session also asks
// whether it runs in Moss, and then the Holochain client looks for a protocol and a Blob.
Object.assign(globalThis, { window: { location: { protocol: 'http:' }, Blob } });
