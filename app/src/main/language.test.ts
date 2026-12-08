import { describe, expect, it } from "vitest";
import { resolveLanguage, type LanguageInput } from "./language";
import { currentLang, setCurrentLang, t } from "./i18n";

const base: LanguageInput = { stored: "system", system: ["en-US"] };

describe("resolveLanguage", () => {
  it("falls back to the first de / en system language", () => {
    expect(resolveLanguage({ ...base, system: ["fr-FR", "de-AT", "en-US"] })).toBe("de");
    expect(resolveLanguage({ ...base, system: ["fr-FR", "en-GB", "de"] })).toBe("en");
  });

  it("a system language that is neither de nor en gives German", () => {
    expect(resolveLanguage({ ...base, system: ["fr-FR", "ja"] })).toBe("de");
    expect(resolveLanguage({ ...base, system: [] })).toBe("de");
  });

  it("the stored choice beats the system language", () => {
    expect(resolveLanguage({ ...base, stored: "de", system: ["en-US"] })).toBe("de");
    expect(resolveLanguage({ ...base, stored: "en", system: ["de-DE"] })).toBe("en");
  });

  it("JIDE_LANG beats the stored choice and the system language", () => {
    expect(resolveLanguage({ ...base, env: "de", stored: "en" })).toBe("de");
    expect(resolveLanguage({ ...base, env: "en", stored: "de", system: ["de-DE"] })).toBe("en");
  });

  it("an invalid JIDE_LANG is ignored", () => {
    expect(resolveLanguage({ ...base, env: "fr", stored: "de" })).toBe("de");
    expect(resolveLanguage({ ...base, env: "", system: ["en-US"] })).toBe("en");
    expect(resolveLanguage({ ...base, env: undefined, system: ["en-US"] })).toBe("en");
  });

  it("exam.json beats everything", () => {
    expect(resolveLanguage({ exam: "de", env: "en", stored: "en", system: ["en-US"] })).toBe("de");
    expect(resolveLanguage({ exam: "en", env: "de", stored: "de", system: ["de-DE"] })).toBe("en");
  });

  it("without exam.json language the exam falls through to the other sources", () => {
    expect(resolveLanguage({ exam: undefined, stored: "en", system: ["de-DE"] })).toBe("en");
  });
});

describe("main translator", () => {
  it("follows the current language", () => {
    const before = currentLang();
    try {
      setCurrentLang("de");
      expect(t("msg.invalidRequest")).toBe("Ungültige Anfrage.");
      setCurrentLang("en");
      expect(t("msg.invalidRequest")).toBe("Invalid request.");
      expect(t("msg.practiceHttp", { status: 502 })).toBe("The exercise could not be loaded (error 502).");
    } finally {
      setCurrentLang(before);
    }
  });
});
