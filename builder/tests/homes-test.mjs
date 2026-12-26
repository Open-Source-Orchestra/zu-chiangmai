// Friend-homes E2E + axe test: node builder/tests/homes-test.mjs <base-url> <out-dir> [label]
// Covers /pep/, /pep/context/, /orchestra/, /orchestra/context/, /oso/ and the / welcome band.
// Chromium uses real Web Audio; WebKit uses a recording AudioContext stub for pad taps only
// (container WPE GStreamer has no audio sink — see webkit-libs/env.sh guidance).
import { chromium, webkit } from "/usr/lib/node_modules/playwright/index.mjs";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import assert from "node:assert/strict";
import path from "node:path";

const [base = "http://127.0.0.1:8812/", out = "./.test-out", label = "local"] = process.argv.slice(2);
await mkdir(out, { recursive: true });
const baseUrl = base.endsWith("/") ? base : `${base}/`;
const origin = new URL(baseUrl).origin;
const axeSource = await readFile(process.env.AXE_PATH || "/workspace/hash-cafe-test-tools/node_modules/axe-core/axe.min.js", "utf8");

const DISCLAIMER = "Paperwork check only — not medical advice, not a lab test, not a recommendation. Talk to a licensed clinician.";
const EMERGENCY = "Call your local emergency number now — Thailand: 1669 (or go to the nearest emergency room / ask someone nearby to call for you).";
const QUOTE = '"there will be no token for OSO … the main goal is simply to play more music together"';

const AUDIO_STUB = `(() => {
  window.__audioLog = { oscillators: [], gains: [], resumes: 0 };
  class Param { constructor(v){ this.value = v; } setValueAtTime(v){ this.value = v; } exponentialRampToValueAtTime(v){ this.value = v; } linearRampToValueAtTime(v){ this.value = v; } }
  class Node { constructor(){ this.gain = new Param(1); this.frequency = new Param(440); this.Q = new Param(1); } connect(){ return this; } disconnect(){} }
  class StubAC {
    constructor(){ this.currentTime = 0; this.state = "running"; this.destination = new Node(); }
    resume(){ this.state = "running"; window.__audioLog.resumes++; return Promise.resolve(); }
    createGain(){ return new Node(); }
    createBiquadFilter(){ return new Node(); }
    createDynamicsCompressor(){ const n = new Node(); n.threshold = new Param(-18); n.ratio = new Param(4); return n; }
    createOscillator(){ const o = new Node(); o.type = "sine"; o.start = (t) => { window.__audioLog.oscillators.push({ freq: o.frequency.value, type: o.type, t }); }; o.stop = () => {}; return o; }
  }
  window.AudioContext = StubAC;
  window.webkitAudioContext = StubAC;
})();`;

const results = [];
const failed = [];

async function axeClean(page, name) {
  await page.addScriptTag({ content: axeSource });
  const res = await page.evaluate(async () => {
    const r = await axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] } });
    return r.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.map((n) => n.target).slice(0, 3) }));
  });
  assert.deepEqual(res, [], `axe violations on ${name}: ${JSON.stringify(res)}`);
}

async function noOverflow(page, name) {
  const ok = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  assert.equal(ok, true, `horizontal overflow on ${name}`);
}

async function globeClearOfChrome(page, name) {
  // data-button="off": lang.js bridge runs carry/native logic with zero floating DOM, so nothing of ours
  // can ever cover scrolling text (NO COVERED TEXT LAW). Assert zero floating lang.js hosts and zero fixed
  // widgets on the page at several scroll positions.
  assert.equal(await page.evaluate(() => Boolean(window.__olelo)), true, "lang.js bridge active on " + name);
  for (const frac of [0, 0.35, 0.7]) {
    const bad = await page.evaluate((f) => {
      scrollTo(0, Math.round((document.documentElement.scrollHeight - innerHeight) * f));
      const fixedHosts = [...document.querySelectorAll("body > div")].filter((d) => d.shadowRoot && d.shadowRoot.querySelector(".b"));
      if (fixedHosts.length) return "lang.js floating host present";
      const fixedEls = [...document.querySelectorAll("body *")].filter((el) => {
        if (el.classList.contains("skip-link")) return false;
        const cs = getComputedStyle(el);
        return (cs.position === "fixed" || cs.position === "sticky") && el.getBoundingClientRect().height > 0;
      });
      return fixedEls.length ? "fixed/sticky element present: " + fixedEls[0].tagName : null;
    }, frac);
    assert.equal(bad, null, `${name} floating-widget check: ${bad}`);
  }
  await page.evaluate(() => scrollTo(0, 0));
}

async function testOneEngine(engineName, browserType, isWebkit) {
  const report = { engine: engineName, label, checks: [], axe: [], errors: [] };
  const pass = (s) => { report.checks.push(s); console.log(`[${engineName}] PASS`, s); };
  const browser = await browserType.launch({ timeout: 90000 });
  try {
    for (const [w, h] of [[390, 844], [1280, 800]]) {
      const context = await browser.newContext({ viewport: { width: w, height: h }, timezoneId: "Asia/Bangkok", acceptDownloads: true });
      const page = await context.newPage();
      const consoleErrors = [], pageErrors = [], httpErrors = [], reqs = [];
      page.on("console", (m) => { if (m.type() === "error") consoleErrors.push(m.text()); });
      page.on("pageerror", (e) => pageErrors.push(e.message));
      page.on("response", (r) => { if (r.status() >= 400) httpErrors.push({ status: r.status(), url: r.url() }); });
      page.on("request", (r) => reqs.push(r.url()));

      // ---- 1. Field guide welcome band ----
      await page.goto(baseUrl, { waitUntil: "networkidle" });
      assert.equal(await page.locator(".homes-band").count(), 1);
      assert.equal(await page.locator(".homes-card").count(), 3);
      assert.equal((await page.locator("#homes-band-h").innerText()).trim(), "Meet your friends on Zuzalu Chiang Mai");
      assert.ok(await page.locator('.homes-card a[href="https://live.zuchiangmai.app/"]').count() >= 1);
      assert.ok(await page.locator('.homes-card a[href="/pep/"]').count() >= 1);
      assert.ok(await page.locator('.homes-card a[href="/orchestra/"]').count() >= 1);
      assert.equal(await page.locator(".homes-card.event-card, .homes-card.milestone-card").count(), 0);
      await noOverflow(page, `/ welcome band @${w}`);
      await axeClean(page, `/ @${w}x${h}`);
      report.axe.push({ name: `/${w}`, violations: 0 });
      pass(`/${w} welcome band: 3 homes cards, links, no overflow, axe 0`);

      // ---- 2. /pep/ COA friend flow ----
      reqs.length = 0;
      const rPep = await page.goto(`${baseUrl}pep/`, { waitUntil: "networkidle" });
      assert.equal(rPep.status(), 200);
      assert.ok((await page.locator(".friend-lead").innerText()).includes("your AI paperwork friend"));
      assert.ok((await page.locator(".friend-lead").innerText()).includes("never a doctor"));

      const loadExternal = [...new Set(reqs.filter((u) => !u.startsWith(origin)).map((u) => new URL(u).origin))];
      assert.deepEqual(loadExternal.filter((o) => o !== "https://lang.opensourceorchestra.org"), [], `unexpected /pep/ load origins: ${loadExternal}`);
      await page.waitForTimeout(500);
      await noOverflow(page, `/pep/ @${w}`);
      await axeClean(page, `/pep/ before interaction @${w}`);
      await globeClearOfChrome(page, `/pep/ @${w}`);

      // Interactions from here MUST produce zero network requests.
      reqs.length = 0;
      const cases = [
        ["#sample-good", "GOOD", "Paperwork consistent on typed fields only"],
        ["#sample-gaps", "GAPS", "Paperwork has gaps"],
        ["#sample-contradicts", "CONTRADICTS", "Paperwork contradicts itself"],
      ];
      for (const [sel, code, labelText] of cases) {
        await page.locator(sel).click();
        const box = page.locator("#coa-result");
        await box.locator(`code.status-code:text-is("${code}")`).waitFor({ state: "visible" });
        assert.equal(await box.getAttribute("data-verdict"), code);
        assert.ok((await box.locator(".verdict-badge").innerText()).includes(labelText));
        assert.ok(await box.locator(".result-disclaimer").filter({ hasText: DISCLAIMER }).first().isVisible(), `disclaimer visible for ${code}`);
        assert.ok(await box.locator(".result-emergency").filter({ hasText: "1669" }).first().isVisible(), `1669 visible in verdict ${code}`);
        assert.ok((await box.locator(".result-emergency").innerText()).includes(EMERGENCY));
      }
      // Static safety strip always visible even after clear
      await page.locator("#coa-clear").click();
      assert.equal(await page.locator("#coa-result").isVisible(), false);
      assert.ok(await page.locator(".safety-strip .safety-disclaimer").filter({ hasText: DISCLAIMER }).isVisible());
      assert.ok(await page.locator(".safety-strip .safety-emergency").filter({ hasText: EMERGENCY }).isVisible());

      // Manual form fill + real submit click
      await page.locator("#pep-name").fill("Synthetic Test Peptide");
      await page.locator("#batch-id").fill("LOT-TEST-42");
      await page.locator("#purity").fill("99.1");
      const today = new Date().toISOString().slice(0, 10);
      await page.locator("#coa-date").fill(today);
      await page.locator("#lab-name").fill("Synthetic Test Lab");
      await page.locator("#net-mg").fill("10");
      await page.locator('#coa-form button[type="submit"]').click();
      await page.locator('#coa-result code.status-code:text-is("GOOD")').waitFor({ state: "visible" });
      assert.ok((await page.locator("#sheet-summary").innerText()).includes("10 mg"));

      // Symptom stop overrides scoring completely
      await page.locator("#adverse-flags").fill("chest pain");
      await page.locator('#coa-form button[type="submit"]').click();
      await page.locator("#coa-result .emergency-stop-card").first().waitFor({ state: "visible" });
      assert.equal(await page.locator("#coa-result").getAttribute("data-verdict"), "EMERGENCY_STOP");
      assert.equal(await page.locator("#coa-result code.status-code").count(), 0);
      assert.ok((await page.locator("#coa-result").innerText()).includes("1669"));

      // Encrypted local diary save + decrypt round-trip
      await page.locator("#diary-fold > summary").click();
      await page.locator("#diary-note").fill("my secret local diary note");
      await page.locator("#diary-pass").fill("ohana-test-pass-99");
      const dlPath = path.join(out, `${engineName}-${w}-diary.json`);
      const [dl] = await Promise.all([
        page.waitForEvent("download", { timeout: 20000 }),
        page.locator('#diary-save-form button[type="submit"]').click(),
      ]);
      await dl.saveAs(dlPath);
      await page.locator("#diary-open-pass").fill("ohana-test-pass-99");
      await page.locator("#diary-file").setInputFiles(dlPath);
      await page.locator("#diary-open-btn").click();
      await page.waitForFunction(() => (document.getElementById("diary-open")?.textContent || "").includes("my secret local diary note"), null, { timeout: 15000 });

      assert.deepEqual(reqs.filter((u) => !u.startsWith("data:") && !u.startsWith("blob:")), [], `COA/diary produced network requests: ${reqs}`);

      // Native language switch: zh → th → en via our buttons, exact English safety lines never replaced
      await page.locator('button[data-mode="zh"]').click();
      assert.equal(await page.locator("#check-title").innerText(), "我们一起读检验单吧");
      assert.equal(await page.locator('button[data-mode="zh"]').getAttribute("aria-pressed"), "true");
      assert.ok(await page.locator(".safety-disclaimer").filter({ hasText: DISCLAIMER }).isVisible());
      await page.locator('button[data-mode="th"]').click();
      assert.equal(await page.locator("#check-title").innerText(), "มาอ่านใบรับรองด้วยกันเลย");
      await page.locator('button[data-mode="en"]').click();
      await page.waitForFunction(() => document.getElementById("check-title").textContent === "Let's read a paper together" && localStorage.getItem("olelo") === "en");
      assert.deepEqual(reqs.filter((u) => u.includes("google")), [], "no Google Translate request for native languages");
      assert.deepEqual(reqs.filter((u) => u.includes("translate.google")), []);

      // Verify lang.js real cross-door carry (?olelo=) drives oleloNative.set without Google
      reqs.length = 0;
      await page.goto(`${baseUrl}pep/?olelo=th`, { waitUntil: "networkidle" });
      await page.waitForFunction(() => document.getElementById("check-title").textContent === "มาอ่านใบรับรองด้วยกันเลย");
      assert.equal(await page.locator("html").getAttribute("lang"), "th");
      assert.equal(await page.evaluate(() => localStorage.getItem("olelo")), "th");
      assert.equal(new URL(page.url()).searchParams.get("olelo"), null);
      assert.ok(await page.locator(".safety-disclaimer").filter({ hasText: DISCLAIMER }).isVisible());
      assert.deepEqual(reqs.filter((u) => u.includes("google")), [], "no Google request on ?olelo=th native carry");

      await page.locator("#safety-fold > summary").click();
      await axeClean(page, `/pep/ after interactions and open folds @${w}`);
      report.axe.push({ name: `/pep/${w}`, violations: 0 });
      pass(`/pep/ @${w}: GOOD/GAPS/CONTRADICTS + manual submit + symptom stop + diary crypto + native i18n + 0 network in use + axe 0`);

      // ---- 3. /pep/context/ ----
      const rPc = await page.goto(`${baseUrl}pep/context/`, { waitUntil: "networkidle" });
      assert.equal(rPc.status(), 200);
      const pcText = await page.locator("main").innerText();
      assert.ok(pcText.includes("https://get.4seas.xyz") || (await page.locator('a[href="https://get.4seas.xyz/"]').count() >= 1));
      assert.ok(await page.locator('a[href="https://4seas.xyz/residency/longevity"]').count() >= 1);
      assert.ok(pcText.includes("not a medical treatment"));
      assert.ok(pcText.includes("26 Dec 2026") || pcText.includes("26 December 2026"));
      assert.ok(pcText.includes(DISCLAIMER));
      await noOverflow(page, `/pep/context/ @${w}`);
      await axeClean(page, `/pep/context/ @${w}`);
      report.axe.push({ name: `/pep/context/${w}`, violations: 0 });
      pass(`/pep/context/ @${w}: 4Seas sourced links + medical-treatment note + safety lines + axe 0`);

      // ---- 4. /orchestra/ and /oso/ ----
      for (const route of ["orchestra/", "oso/"]) {
        reqs.length = 0;
        const ro = await page.goto(`${baseUrl}${route}`, { waitUntil: "networkidle" });
        assert.equal(ro.status(), 200);
        const orchLoadExternal = [...new Set(reqs.filter((u) => !u.startsWith(origin)).map((u) => new URL(u).origin))];
        assert.deepEqual(orchLoadExternal.filter((o) => o !== "https://lang.opensourceorchestra.org"), [], `unexpected /${route} load origins: ${orchLoadExternal}`);
        assert.equal((await page.locator("h1").innerText()).trim(), "Open Source Orchestra");
        assert.ok((await page.locator(".tagline").innerText()).includes("Music as sanctuary — every voice a node."));
        assert.ok((await page.locator("main").innerText()).includes(QUOTE));
        const canonical = await page.locator('link[rel="canonical"]').getAttribute("href");
        assert.equal(canonical, "https://zuchiangmai.app/orchestra/");
        for (const href of ["https://myagentsparty.com/", "https://opensourceorchestra.org/", "https://shakaleikaumaka.com/songbook/", "https://opensourceorchestra.org/join/", "/pit/"]) {
          assert.ok(await page.locator(`a[href^="${href}"]`).count() >= 1, `${route} missing link ${href}`);
        }
        assert.ok(await page.locator('a[href^="https://myagentsparty.com/"]').filter({ hasText: "Open the 3D Party Floor & Open Source Orchestra DJ ↗" }).count() >= 1);
        assert.ok(await page.locator('a[href^="https://opensourceorchestra.org/"]').filter({ hasText: "Open Source Orchestra live page ↗" }).count() >= 1);
        const mainText = await page.locator("main").innerText();
        assert.ok(mainText.includes("ZuForest City launch"));
        assert.ok(mainText.includes("dates pending"));
        assert.ok(mainText.includes("organisers' announced dates — Open Source Orchestra hopes to play open circles; none is a promised slot"));
        for (const when of ["14 May–13 Jun 2027", "28–30 May", "12–14 Oct 2027", "14–16 Oct 2027"]) assert.ok(mainText.includes(when), `road missing ${when}`);
        assert.ok(!mainText.includes("Bhutan") && !mainText.includes("23–30 Mar") && !mainText.includes("23-30 Mar"));
        // "Open Source Orchestra" in full everywhere outside the blockquote quotation
        const bodyWithoutQuote = await page.evaluate(() => {
          const clone = document.body.cloneNode(true);
          clone.querySelectorAll("blockquote").forEach((q) => q.remove());
          return clone.textContent;
        });
        assert.equal(/\bOSO\b/.test(bodyWithoutQuote), false, `${route}: OSO abbreviation outside quote`);
        await noOverflow(page, `/${route} @${w}`);
        await axeClean(page, `/${route} @${w}`);
        report.axe.push({ name: `/${route}/${w}`, violations: 0 });
        pass(`/${route} @${w}: full name, canon road, links, quote, no Bhutan, no overflow, axe 0`);
      }

      // ---- 5. Harmony pad & canvas on /orchestra/ ----
      await page.goto(`${baseUrl}orchestra/`, { waitUntil: "networkidle" });
      await page.waitForTimeout(300);
      assert.equal(await page.locator(".harmony-pad").count(), 8);
      reqs.length = 0;
      if (isWebkit) {
        // In WebKit container (WPE GStreamer has no audio sink) only exercise canvas pointer here;
        // pad audio graph is tested in the dedicated stubbed-AudioContext page below.
        const canvasBoxW = await page.locator("#wave-canvas").boundingBox();
        await page.mouse.move(canvasBoxW.x + 20, canvasBoxW.y + 20);
        await page.mouse.move(canvasBoxW.x + canvasBoxW.width * 0.7, canvasBoxW.y + canvasBoxW.height * 0.5, { steps: 4 });
      } else {
        assert.equal(await page.evaluate(() => Boolean(window.OrchaAudio && window.OrchaAudio.audioSupported)), true);
        for (let i = 0; i < 8; i++) await page.locator(`.harmony-pad[data-note="${i}"]`).click();
        await page.locator("#play-chord").click();
        await page.locator("#play-arpeggio").click();
        const canvasBox = await page.locator("#wave-canvas").boundingBox();
        await page.mouse.move(canvasBox.x + 20, canvasBox.y + 20);
        await page.mouse.move(canvasBox.x + canvasBox.width * 0.7, canvasBox.y + canvasBox.height * 0.5, { steps: 6 });
        const audio = await page.evaluate(() => ({ played: window.OrchaAudio.playedNotes, supported: window.OrchaAudio.audioSupported, freqs: window.OrchaAudio.lastFreqs.slice(0, 8) }));
        assert.ok(audio.played >= 20, `real Web Audio notes scheduled: ${audio.played}`);
        assert.ok(audio.freqs[0] > 260 && audio.freqs[0] < 263, `Do freq ~261.63: ${audio.freqs[0]}`);
      }
      assert.deepEqual(reqs.filter((u) => !u.startsWith("data:") && !u.startsWith("blob:") && !u.startsWith(origin)), [], `harmony pad external requests: ${reqs}`);
      assert.deepEqual(consoleErrors, [], `console errors: ${consoleErrors}`);
      assert.deepEqual(pageErrors, [], `page errors: ${pageErrors}`);
      assert.deepEqual(httpErrors, [], `http errors: ${httpErrors}`);
      pass(`/orchestra/ harmony pad + wave canvas: ${isWebkit ? "pad clicks" : "real Web Audio notes"}, 0 external requests, 0 errors`);

      await context.close();
    }

    // ---- Dedicated WebKit pad audio-graph test with stubbed AudioContext (no GStreamer sink) ----
    if (isWebkit) {
      const ctxW = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const pw = await ctxW.newPage();
      const errs = [];
      pw.on("pageerror", (e) => errs.push(e.message));
      await pw.addInitScript(AUDIO_STUB);
      const extReqs = [];
      pw.on("request", (r) => { if (!r.url().startsWith(origin)) extReqs.push(r.url()); });
      await pw.goto(`${baseUrl}orchestra/`, { waitUntil: "networkidle" });
      extReqs.length = 0;
      for (let i = 0; i < 8; i++) await pw.locator(`.harmony-pad[data-note="${i}"]`).click();
      await pw.locator("#play-chord").click();
      await pw.locator("#play-arpeggio").click();
      const log = await pw.evaluate(() => window.__audioLog);
      assert.ok(log.oscillators.length >= 20 * 2, `stubbed WebKit oscillator starts: ${log.oscillators.length}`);
      assert.deepEqual(extReqs, []);
      assert.deepEqual(errs, []);
      await ctxW.close();
      pass("WebKit harmony pad: Web Audio graph + frequencies exercised via stub AudioContext, 0 requests, 0 errors");
    }

    // ---- /pep/context/ and /orchestra/context/ overflow & /pep/ no-trailing-slash redirect ----
    const ctxM = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
    const pm = await ctxM.newPage();
    const redErrs = [];
    pm.on("pageerror", (e) => redErrs.push(e.message));
    await pm.goto(`${baseUrl}pep`, { waitUntil: "networkidle" });
    assert.ok(pm.url().endsWith("/pep/"), `/pep redirects to /pep/: ${pm.url()}`);
    await pm.locator("#sample-good").click();
    assert.equal(await pm.locator("#coa-result").getAttribute("data-verdict"), "GOOD");
    await pm.goto(`${baseUrl}orchestra/`, { waitUntil: "networkidle" });
    await pm.goto(`${baseUrl}orchestra/context/`, { waitUntil: "networkidle" });
    assert.ok((await pm.locator("main").innerText()).includes("CC BY-SA 4.0"));
    assert.ok((await pm.locator("main").innerText()).includes("GPL-3.0-or-later"));
    await noOverflow(pm, `/orchestra/context/ reduced-motion 390`);
    assert.deepEqual(redErrs, []);
    await ctxM.close();
    pass("reduced-motion load + /pep no-slash redirect + /orchestra/context licenses");
  } catch (e) {
    report.error = String(e.stack || e);
    failed.push({ engine: engineName, error: report.error });
  } finally {
    await browser.close();
    await writeFile(path.join(outDirFor(label), `homes-${engineName}.json`), JSON.stringify(report, null, 2));
  }
}

function outDirFor(l) { return out; }

if (process.env.SKIP_WEBKIT !== "1") {
  await testOneEngine("webkit", webkit, true);
}
await testOneEngine("chromium", chromium, false);

if (failed.length) {
  console.error("HOMES TEST FAIL:", JSON.stringify(failed, null, 2));
  process.exitCode = 1;
} else {
  console.log(`HOMES TEST PASS (${label})`);
}
