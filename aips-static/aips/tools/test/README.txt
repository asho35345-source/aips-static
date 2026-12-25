engine.test.mjs  — pure Node, checks the JS tree against sklearn outputs (fixtures/).
ui.test.mjs      — end-to-end smoke test (needs Playwright + Chromium):  node tools/serve.mjs 8099 &  BASE=http://localhost:8099/ node tools/test/ui.test.mjs
