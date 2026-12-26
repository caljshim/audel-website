import { afterEach, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import ts from "typescript";
import * as clsxModule from "./clsx.ts";
import * as waitlistModule from "./waitlist.ts";

// Runs the real components/ui/Waitlist.tsx without a browser: a small stand-in
// for React's hooks, and a fake fetch, so nothing is ever sent.

type Node = { type: unknown; props: Record<string, unknown> & { children?: unknown } };
type Call = { body: { email: string; website: string; t?: number }; signal?: AbortSignal; answer: (r: Response) => void; drop: () => void };

const nodeRequire = createRequire(import.meta.url);
const source = ts.transpileModule(
  readFileSync(new URL("../components/ui/Waitlist.tsx", import.meta.url), "utf8"),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } },
).outputText;

const LOADED_AT = 1_800_000_000_000;
const EMAIL = "you@example.com";
const realFetch = globalThis.fetch;
let calls: Call[] = [];

beforeEach(() => {
  mock.timers.enable({ apis: ["setTimeout", "Date"], now: LOADED_AT });
  calls = [];
  globalThis.fetch = ((_url: string, init: RequestInit) =>
    new Promise<Response>((resolve, reject) => {
      calls.push({
        body: JSON.parse(init.body as string),
        signal: init.signal ?? undefined,
        answer: resolve,
        drop: () => reject(new TypeError("network")),
      });
    })) as typeof fetch;
});
afterEach(() => {
  mock.timers.reset();
  globalThis.fetch = realFetch;
});

/** Let pending promises run. setImmediate is not mocked. */
async function settle() {
  for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r));
}
async function wait(ms: number) {
  mock.timers.tick(ms);
  await settle();
}
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

function mount(flag: string | undefined, props: Record<string, unknown> = {}) {
  const slots: unknown[] = [];
  let at = 0;
  const effects: Array<() => void> = [];
  const react = {
    useId: () => "id",
    useState(initial: unknown) {
      const i = at++;
      if (!(i in slots)) slots[i] = initial;
      return [slots[i], (v: unknown) => { slots[i] = v; }];
    },
    useRef(initial: unknown) {
      const i = at++;
      if (!(i in slots)) slots[i] = { current: initial };
      return slots[i];
    },
    useEffect(fn: () => void) {
      const i = at++;
      if (!(i in slots)) { slots[i] = true; effects.push(fn); }
    },
  };
  const modules: Record<string, unknown> = {
    react,
    "lucide-react": { Check: "check" },
    "@/lib/clsx": clsxModule,
    "@/lib/waitlist": waitlistModule,
  };
  const before = process.env.NEXT_PUBLIC_WAITLIST_RETRY;
  if (flag === undefined) delete process.env.NEXT_PUBLIC_WAITLIST_RETRY;
  else process.env.NEXT_PUBLIC_WAITLIST_RETRY = flag;
  const exports: { Waitlist?: (p: object) => Node } = {};
  new Function("require", "exports", source)((id: string) => modules[id] ?? nodeRequire(id), exports);
  if (before === undefined) delete process.env.NEXT_PUBLIC_WAITLIST_RETRY;
  else process.env.NEXT_PUBLIC_WAITLIST_RETRY = before;

  const render = () => { at = 0; return exports.Waitlist!(props); };
  render();
  effects.forEach((fn) => fn());

  const all = (node: unknown): Node[] => {
    if (Array.isArray(node)) return node.flatMap(all);
    if (!node || typeof node !== "object") return [];
    const n = node as Node;
    return [n, ...all(n.props.children)];
  };
  const text = (node: unknown): string => {
    if (Array.isArray(node)) return node.map(text).join(" ");
    if (typeof node === "string") return node;
    return node && typeof node === "object" ? text((node as Node).props.children) : "";
  };
  const find = (match: (n: Node) => boolean) => all(render()).find(match);
  const field = () => find((n) => n.props.type === "email");
  return {
    field,
    button: () => find((n) => n.type === "button"),
    label: () => text(find((n) => n.type === "button")),
    alert: () => text(find((n) => n.props.role === "alert")),
    joined: () => text(find((n) => n.props.role === "status")).includes("on the list"),
    note: () => text(find((n) => n.type === "p")),
    type: (value: string) => (field()!.props.onChange as (e: object) => void)({ target: { value } }),
    /** `taps` land on the same render, as a fast double tap does. */
    async submit(taps = 1) {
      const send = render().props.onSubmit as (e: object) => void;
      for (let i = 0; i < taps; i++) send({ preventDefault() {} });
      await settle();
    },
  };
}

/** A form with the flag on, open long enough that the send is not held. */
async function filled(props = {}) {
  const form = mount("1", props);
  form.type(EMAIL);
  await wait(5_000);
  return form;
}

test("shows success only after the server confirms", async () => {
  const form = await filled();
  await form.submit();
  assert.equal(form.joined(), false);
  assert.equal(form.label(), "Joining…");
  assert.equal(form.note(), "One moment. Keep this page open.");
  assert.equal(form.field()!.props.readOnly, true);
  assert.equal(form.button()!.props["aria-disabled"], true);
  assert.deepEqual(calls[0].body, { email: EMAIL, website: "", t: LOADED_AT });
  calls[0].answer(reply(200, { ok: true }));
  await settle();
  assert.equal(form.joined(), true);
});

test("a failed save keeps the email, says so in an alert and can be retried", async () => {
  for (const variant of ["paper", "on-pine"]) {
    calls = [];
    const form = await filled({ variant });
    await form.submit();
    calls[0].answer(reply(500, { ok: false, error: "Could not save your signup." }));
    await settle();
    assert.match(form.alert(), /not on the list yet\. We couldn’t save your signup\. Your email is still here\./);
    assert.equal(form.label(), "Try again");
    assert.equal(form.field()!.props.value, EMAIL);
    assert.equal(form.field()!.props.readOnly, false);
    assert.equal(form.field()!.props["aria-invalid"], false);

    await form.submit();
    assert.equal(form.alert(), "", "the old alert is gone while sending, so a repeat is announced");
    assert.equal(calls.length, 2);
    assert.equal(calls[1].body.email, EMAIL);
    calls[1].answer(reply(200, { ok: true }));
    await settle();
    assert.equal(form.joined(), true);
  }
});

test("gives up after 10 seconds and ignores an answer that comes later", async () => {
  const form = await filled();
  await form.submit();
  await wait(9_999);
  assert.equal(form.label(), "Joining…");
  await wait(1);
  assert.match(form.alert(), /couldn’t confirm your signup\. No answer from the server\. Trying again won’t add you twice\./);
  assert.equal(form.label(), "Try again");
  assert.equal(form.field()!.props.value, EMAIL);
  assert.equal(calls[0].signal!.aborted, true);

  calls[0].answer(reply(200, { ok: true }));
  await settle();
  assert.equal(form.joined(), false);
  assert.equal(form.label(), "Try again");
});

test("a late answer to the first try does not decide the second", async () => {
  const form = await filled();
  await form.submit();
  await wait(10_000);
  await form.submit();
  calls[0].answer(reply(200, { ok: true }));
  await settle();
  assert.equal(form.label(), "Joining…");
  calls[1].answer(reply(500, { ok: false }));
  await settle();
  assert.equal(form.joined(), false);
  assert.match(form.alert(), /not on the list yet/);
});

test("a reply whose body never finishes also times out", async () => {
  const form = await filled();
  await form.submit();
  calls[0].answer(new Response(new ReadableStream(), { status: 200 }));
  await settle();
  assert.equal(form.label(), "Joining…");
  await wait(10_000);
  assert.match(form.alert(), /couldn’t confirm/);
});

test("extra taps send nothing while a send is under way", async () => {
  const form = await filled();
  await form.submit(3);
  await form.submit();
  assert.equal(calls.length, 1);
});

test("only the signup route's own answer counts as yes or no", async () => {
  const cases: Array<[string, (c: Call) => void, RegExp]> = [
    ["dropped connection", (c) => c.drop(), /couldn’t confirm/],
    ["host error page", (c) => c.answer(new Response("<html>", { status: 504 })), /couldn’t confirm/],
    ["OK page that is not JSON", (c) => c.answer(new Response("<html>", { status: 200 })), /couldn’t confirm/],
    ["error status with ok true", (c) => c.answer(reply(500, { ok: true })), /couldn’t confirm/],
    ["too many attempts", (c) => c.answer(reply(429, { ok: false })), /^Too many attempts\. Wait about 10 minutes, then try again\.$/],
    ["signups closed", (c) => c.answer(reply(503, { ok: false })), /^The waitlist is not accepting signups right now\. ?$/],
  ];
  for (const [name, respond, expected] of cases) {
    calls = [];
    const form = await filled();
    await form.submit();
    respond(calls[0]);
    await settle();
    assert.match(form.alert(), expected, name);
    assert.equal(form.joined(), false, name);
    assert.equal(form.label(), "Try again", name);
  }
});

test("holds a very quick send so the server's bot trap cannot fake a success", async () => {
  const form = mount("1");
  form.type(EMAIL);
  await wait(500);
  await form.submit(2);
  assert.equal(form.label(), "Joining…");
  await wait(2_499);
  assert.equal(calls.length, 0);
  await wait(1);
  assert.equal(calls.length, 1);
  assert.equal(waitlistModule.parseSubmission(calls[0].body, Date.now()).ok, true);
});

test("a bad email gets today's message, no alert and no retry button", async () => {
  const form = await filled();
  form.type("nope");
  await form.submit();
  assert.equal(calls.length, 0);
  assert.equal(form.note(), "Enter a valid email address to join.");
  assert.equal(form.alert(), "");
  assert.equal(form.label(), "Join waitlist");
  assert.equal(form.field()!.props["aria-invalid"], true);
});

test("editing the email after a failure clears the alert", async () => {
  const form = await filled();
  await form.submit();
  calls[0].drop();
  await settle();
  form.type("other@example.com");
  assert.equal(form.alert(), "");
  assert.equal(form.label(), "Join waitlist");
});

test("is off unless the flag is exactly 1, and then behaves as before", async () => {
  for (const flag of [undefined, "", "0", "true"]) {
    calls = [];
    const form = mount(flag);
    form.type(EMAIL);
    await form.submit();
    assert.equal(calls.length, 1, "sent at once, not held");
    assert.equal(form.button()!.props.disabled, true);
    assert.equal(form.field()!.props.readOnly, false);
    await wait(60_000);
    assert.equal(form.label(), "Joining…", "no time limit");
    calls[0].answer(reply(500, { ok: false, error: "Could not save your signup. Please try again." }));
    await settle();
    assert.equal(form.note(), "Could not save your signup. Please try again.");
    assert.equal(form.alert(), "");
    assert.equal(form.label(), "Join waitlist");
  }
});
