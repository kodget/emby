// Route handlers run in memory. Only storage, auth and external services are replaced.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const path = require("node:path");
const root = path.join(__dirname, "..");
function harness(profiles, modelReply = "Unknown source [2].") {
  const cache = new Map(),
    files = new Map(),
    calls = [];
  class Conflict extends Error {}
  const blob = {
    BlobPreconditionFailedError: Conflict,
    get: async (key, opts) => {
      assert.equal(opts.access, "private");
      assert.equal(opts.useCache, false);
      const item = files.get(key);
      return item
        ? { stream: item.value, blob: { etag: item.etag }, statusCode: 200 }
        : null;
    },
    put: async (key, value, opts) => {
      assert.equal(opts.access, "private");
      const old = files.get(key);
      if (old?.etag !== opts.ifMatch) throw new Conflict();
      files.set(key, { value, etag: String(Number(old?.etag || 0) + 1) });
    },
  };
  async function fetch(url, opts) {
    if (url === "https://test.invalid/auth/profile/") {
      const id = Number(opts.headers.Authorization.split(" ")[1]);
      if (profiles) {
        const account = profiles.find((p) => p.user_id === id);
        return account
          ? Response.json(account)
          : Response.json({}, { status: 401 });
      }
      if (!id) return Response.json({}, { status: 401 });
      return Response.json({
        user_id: id,
        id: id + 100,
        full_name: "Student " + id,
        is_premium: id !== 3,
        email_verified: id !== 4,
        onboarding_completed: true,
        streak: 3,
      });
    }
    calls.push([url, opts]);
    if (url.startsWith("https://www.ebi.ac.uk/"))
      return Response.json({
        resultList: {
          result: [
            {
              id: "111",
              title: "Test title",
              source: "MED",
              abstractText: "Text used only in an isolated test. ".repeat(8),
            },
            {
              id: "222",
              title: "Another paper",
              source: "MED",
              isRetracted: "Y",
              abstractText: "Retracted. ".repeat(50),
            },
          ],
        },
      });
    assert.equal(url, "https://ai-gateway.vercel.sh/v1/chat/completions");
    return Response.json({
      choices: [{ finish_reason: "stop", message: { content: modelReply } }],
    });
  }
  function load(name) {
    if (name === "@vercel/blob") return blob;
    if (name.startsWith("node:")) return require(name);
    const id = name.replace(/^@\//, "").replace(/^\.\//, "lib/student/");
    if (cache.has(id)) return cache.get(id);
    const result = {};
    cache.set(id, result);
    const source = fs.readFileSync(path.join(root, id + ".ts"), "utf8");
    const compiled = ts.transpileModule(source, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    }).outputText;
    new Function("exports", "require", "fetch", "process", compiled)(
      result,
      load,
      fetch,
      {
        env: {
          NEXT_PUBLIC_API_URL: "https://test.invalid",
          VERCEL_OIDC_TOKEN: "test-only",
        },
      },
    );
    return result;
  }
  const api = load("app/api/student/[...path]/route");
  async function request(id, path, method = "GET", body) {
    const headers = { "content-type": "application/json" };
    if (id) headers.authorization = "Bearer " + id;
    const res = await api[method](
      new Request("https://test.invalid/" + path, {
        method,
        headers,
        body: JSON.stringify(body),
      }),
      { params: Promise.resolve({ path: path.split("?")[0].split("/") }) },
    );
    return { status: res.status, ...(await res.json()) };
  }
  return { request, calls, load, files };
}
module.exports = { harness };
