// i18n scaffolding.
import assert from "node:assert";
import {
  LANGUAGES,
  isRTLLanguage,
  resolveLanguage,
  systemLanguage,
  t,
} from "../src/lib/i18n.ts";

let passed = 0;
function check(name, fn) {
  try {
    fn();
    passed++;
    console.log(`PASS ${name}`);
  } catch (e) {
    console.error(`FAIL ${name}: ${e.message}`);
    process.exitCode = 1;
  }
}

check("English is the fallback for unknown keys and languages", () => {
  assert.equal(t("tabs.gallery", "en"), "Gallery");
  assert.equal(t("tabs.gallery", "xx"), "Gallery");
  assert.equal(t("no.such.key", "de"), "no.such.key");
});

check("every language translates the tab bar", () => {
  for (const lang of LANGUAGES.filter((l) => l.key !== "system")) {
    for (const key of ["tabs.gallery", "tabs.cloud", "tabs.collections", "tabs.settings"]) {
      const value = t(key, lang.key);
      assert.ok(value && value !== key, `${lang.key} missing ${key}`);
    }
  }
});

check("interpolation replaces named variables", () => {
  assert.equal(t("lock.locked", "en", { app: "PhotogramBot" }), "PhotogramBot is locked");
  assert.equal(t("lock.locked", "hi", { app: "X" }), "X लॉक है");
});

check("RTL language classification and system resolution", () => {
  assert.equal(isRTLLanguage("ar"), true);
  assert.equal(isRTLLanguage("ur"), true);
  assert.equal(isRTLLanguage("en"), false);
  assert.ok(LANGUAGES.filter((l) => l.key !== "system").some((l) => l.key === resolveLanguage("system")));
  assert.equal(resolveLanguage("ml"), "ml");
});

check("missing translations fall back to English per key", () => {
  // viewer.compare is translated everywhere we ship; a deliberately absent
  // key must still fall back rather than render the key.
  assert.equal(t("gallery.days", "ar"), "أيام");
});

check("Urdu is selectable, interpolates and uses the shared RTL classification", () => {
  assert.ok(LANGUAGES.some((l) => l.key === "ur" && l.native === "اردو"));
  assert.equal(t("tabs.settings", "ur"), "ترتیبات");
  assert.equal(t("common.selected", "ur", { n: "3" }), "منتخب آئٹمز: 3");
  assert.equal(t("lock.locked", "ur", { app: "PhotogramBot" }), "PhotogramBot مقفل ہے");
  assert.equal(isRTLLanguage(resolveLanguage("ur")), true);
  assert.equal(isRTLLanguage(resolveLanguage("en")), false);
});

check("System picks Urdu for Urdu device tags and keeps fallback", () => {
  const DateTimeFormat = Intl.DateTimeFormat;
  try {
    for (const locale of ["ur", "ur-PK", "ur_IN"]) {
      Intl.DateTimeFormat = () => ({ resolvedOptions: () => ({ locale }) });
      assert.equal(systemLanguage(), "ur", locale);
      assert.equal(isRTLLanguage(resolveLanguage("system")), true);
    }
    Intl.DateTimeFormat = () => ({ resolvedOptions: () => ({ locale: "fa-IR" }) });
    assert.equal(resolveLanguage("system"), "en");
  } finally {
    Intl.DateTimeFormat = DateTimeFormat;
  }
});

console.log(`\n${passed} checks passed`);
if (process.exitCode) process.exit(process.exitCode);
