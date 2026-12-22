import { describe, expect, it } from "vitest";
import { buscasDoEndereco, linksDeMapa } from "../src/locais/dominio.js";

describe("buscasDoEndereco", () => {
  it("vai da rua ao bairro e à cidade", () => {
    expect(buscasDoEndereco("R. Alm. Henrique Pinheiro Guedes, 240 - Duque de Caxias, Cuiabá - MT")).toEqual([
      { q: "Rua Almirante Henrique Pinheiro Guedes, 240, Duque de Caxias, Cuiabá, MT", precisao: "aproximada" },
      { q: "Duque de Caxias, Cuiabá, MT", precisao: "bairro" },
      { q: "Cuiabá, MT", precisao: "cidade" },
    ]);
  });
  it("sem rua, não promete posição aproximada", () => {
    expect(buscasDoEndereco("Centro Politico, Cuiabá").map((b) => b.precisao)).toEqual(["bairro", "cidade"]);
    expect(buscasDoEndereco("Cuiabá")).toEqual([{ q: "Cuiabá", precisao: "cidade" }]);
    expect(buscasDoEndereco(" - ")).toEqual([]);
  });
});

describe("linksDeMapa", () => {
  const local = { name: "Bar & Cia", location: "Centro, Cuiabá", lat: null, lng: null };
  it("sem ponto, manda o texto escapado", () => {
    const [google, waze] = linksDeMapa(local);
    expect(google!.url).toBe("https://www.google.com/maps/search/?api=1&query=Bar%20%26%20Cia%2C%20Centro%2C%20Cuiab%C3%A1");
    expect(waze!.url).toContain("waze.com/ul?q=Bar%20%26%20Cia");
  });
  it("com ponto, manda as coordenadas", () => {
    const urls = linksDeMapa({ ...local, lat: -15.6, lng: -56.1 }).map((l) => l.url);
    expect(urls.every((u) => u.includes("-15.6,-56.1"))).toBe(true);
  });
});
