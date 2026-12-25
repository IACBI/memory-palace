import { describe, expect, it } from "vitest";
import { foldText, foldWithSource, toStoredLowerCase } from "@/lib/fold";

describe("foldText", () => {
  it("gives every Turkish i the same form", () => {
    for (const word of ["IŞIK", "Işık", "ışık", "isik"]) {
      expect(foldText(word)).toBe("isik");
    }
    expect(foldText("İstanbul")).toBe("istanbul");
  });

  it("ignores accents, however they were encoded", () => {
    expect(foldText("Şifre")).toBe("sifre");
    expect(foldText("café")).toBe("cafe");
    expect(foldText("cafe\u0301")).toBe("cafe");
  });

  it("lowers a Greek word the same whether or not it ends in sigma", () => {
    expect(foldText("ΛΟΓΟΣ")).toBe(foldText("λόγος"));
  });

  it("keeps marks that are letters rather than accents", () => {
    // が and か are different words; so are a Hindi consonant with and without
    // its vowel sign.
    expect(foldText("が")).not.toBe(foldText("か"));
    expect(foldText("की")).not.toBe(foldText("क"));
  });
});

describe("foldWithSource", () => {
  it("folds exactly as foldText does", () => {
    for (const text of ["Hot sauce", "İİ kitap", "cafe\u0301 🏛 Işık", ""]) {
      expect(foldWithSource(text).text).toBe(foldText(text));
    }
  });

  it("maps a slice back past characters that changed length", () => {
    const title = "cafe\u0301 🏛 İSTANBUL";
    const { text, toSource } = foldWithSource(title);
    const start = text.indexOf("istanbul");
    const source = toSource(start, start + "istanbul".length);
    expect(title.slice(source.start, source.end)).toBe("İSTANBUL");
  });

  it("takes an accent along with the letter it sits on", () => {
    const title = "cafe\u0301";
    const { toSource } = foldWithSource(title);
    expect(toSource(0, 4)).toEqual({ start: 0, end: 5 });
  });
});

describe("toStoredLowerCase", () => {
  it("keeps accents but not the dot İ leaves behind", () => {
    expect(toStoredLowerCase("İstanbul")).toBe("istanbul");
    expect(toStoredLowerCase("Şifre")).toBe("şifre");
  });
});
