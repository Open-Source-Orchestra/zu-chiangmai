/* Peps 🧪 on zuchiangmai.app — local page glue for the real GPL-3.0 peps-rules.js bundle.
   Zero network calls: every check, sample and diary entry stays in this browser. */
(function () {
  "use strict";

  var P = window.PepsRules || {};
  var DISCLAIMER = P.DISCLAIMER || "Paperwork check only — not medical advice, not a lab test, not a recommendation. Talk to a licensed clinician.";
  var EMERGENCY = P.EMERGENCY_THAILAND_LINE || "Call your local emergency number now — Thailand: 1669 (or go to the nearest emergency room / ask someone nearby to call for you).";
  var DEFAULT_SAMPLE_NOTE = "Tap a sample to fill the form and see a real result right away — made-up names only, never a real product or lab.";

  function byId(id) { return document.getElementById(id); }

  function makeEmergencyLine(extraClass) {
    var p = document.createElement("p");
    p.className = "result-emergency" + (extraClass ? " " + extraClass : "");
    p.textContent = EMERGENCY;
    return p;
  }

  // Enrich each verdict card rendered by peps-rules.js with the visible emergency line and a data-verdict hook.
  var resultBox = byId("coa-result");
  function decorateResult() {
    if (!resultBox) return;
    var card = resultBox.querySelector(".result-card");
    if (!card) {
      if (!resultBox.children.length) resultBox.removeAttribute("data-verdict");
      return;
    }
    if (!card.querySelector(".result-emergency")) {
      var disclaimer = card.querySelector(".result-disclaimer");
      var line = makeEmergencyLine("");
      if (disclaimer && disclaimer.parentNode === card) card.insertBefore(line, disclaimer);
      else card.appendChild(line);
    }
    var codeEl = card.querySelector(".status-code");
    if (codeEl) resultBox.setAttribute("data-verdict", codeEl.textContent.trim());
  }

  if (resultBox && typeof MutationObserver === "function") {
    new MutationObserver(decorateResult).observe(resultBox, { childList: true, subtree: true });
  }

  function renderEmergencyStop() {
    if (!resultBox) return;
    resultBox.removeAttribute("data-verdict");
    var summary = byId("sheet-summary");
    if (summary) summary.replaceChildren();
    var q = byId("clinician-questions");
    if (q) q.replaceChildren();

    var card = document.createElement("div");
    card.className = "result-card emergency-stop-card";
    var kicker = document.createElement("p");
    kicker.className = "emergency-kicker";
    kicker.textContent = "please get medical help now";
    var body = document.createElement("p");
    body.textContent = "Peps stops here — no paperwork score, no trends and no guesses about symptoms. Real medical care comes first: use local emergency services or ask someone nearby to help you reach them.";
    var disc = document.createElement("p");
    disc.className = "result-disclaimer";
    disc.textContent = DISCLAIMER;
    card.appendChild(kicker);
    card.appendChild(makeEmergencyLine(""));
    card.appendChild(body);
    card.appendChild(disc);
    resultBox.replaceChildren(card);
    resultBox.setAttribute("data-verdict", "EMERGENCY_STOP");
  }

  var form = byId("coa-form");
  if (form) {
    // Capture phase: run Peps's symptom stop BEFORE scoring fields, exactly like the Peps door.
    form.addEventListener("submit", function (ev) {
      if (typeof P.detectEmergencyWords !== "function") return;
      var ids = ["pep-name", "batch-id", "lab-name", "adverse-flags"];
      var hit = ids.some(function (id) {
        var el = byId(id);
        return el && P.detectEmergencyWords(String(el.value || ""));
      });
      if (hit) {
        ev.preventDefault();
        ev.stopImmediatePropagation();
        renderEmergencyStop();
      }
    }, true);
  }

  var clearBtn = byId("coa-clear");
  if (clearBtn) {
    clearBtn.addEventListener("click", function () {
      ["pep-name", "batch-id", "purity", "coa-date", "lab-name", "net-mg", "adverse-flags"].forEach(function (id) {
        var el = byId(id);
        if (el) el.value = "";
      });
      var mismatch = byId("id-mismatch");
      if (mismatch) mismatch.checked = false;
      ["coa-result", "sheet-summary", "clinician-questions"].forEach(function (id) {
        var el = byId(id);
        if (el) el.replaceChildren();
      });
      if (resultBox) resultBox.removeAttribute("data-verdict");
      var note = byId("sample-note");
      if (note) note.textContent = DEFAULT_SAMPLE_NOTE;
      var first = byId("pep-name");
      if (first && typeof first.focus === "function") first.focus();
    });
  }

  // Keep emergency visibility helpers available for tests and assistive debugging (never network).
  window.PepsHome = {
    decorateResult: decorateResult,
    renderEmergencyStop: renderEmergencyStop,
    emergencyLine: EMERGENCY,
    disclaimer: DISCLAIMER
  };
})();
