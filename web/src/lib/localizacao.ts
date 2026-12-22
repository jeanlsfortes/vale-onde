import type { Ponto } from "@dominio";
import { useCallback, useState } from "react";

export type EstadoPosicao =
  | { tipo: "parado" }
  | { tipo: "buscando" }
  /** `cidade` = digitada pela pessoa que não liberou a localização; aí não há precisão. */
  | { tipo: "pronta"; ponto: Ponto; precisaoM: number; origem: "gps" }
  | { tipo: "pronta"; ponto: Ponto; origem: "cidade"; nome: string }
  | { tipo: "erro"; mensagem: string };

/** Centro usado quando a pessoa não libera a localização: Cuiabá, onde estão os locais do piloto. */
export const CENTRO_PADRAO: Ponto = { lat: -15.601, lng: -56.097 };

function mensagemDeErro(e: GeolocationPositionError): string {
  if (e.code === e.PERMISSION_DENIED) return "Você não liberou a localização. Ative nas permissões do navegador.";
  if (e.code === e.TIMEOUT) return "A localização demorou demais. Tente de novo.";
  return "Não foi possível descobrir onde você está.";
}

/**
 * Posição atual pedida sob demanda. Não é gravada; só sai do navegador quando a pessoa usa "Estou aqui" no cadastro.
 * O navegador só libera em HTTPS ou em localhost.
 */
export function useMinhaPosicao() {
  const [estado, setEstado] = useState<EstadoPosicao>({ tipo: "parado" });

  const pedir = useCallback((): Promise<Ponto | null> => {
    if (!("geolocation" in navigator) || !window.isSecureContext) {
      setEstado({ tipo: "erro", mensagem: "Este navegador não oferece localização nesta página (precisa de HTTPS)." });
      return Promise.resolve(null);
    }
    setEstado({ tipo: "buscando" });
    return new Promise((resolver) => {
      navigator.geolocation.getCurrentPosition(
        (p) => {
          const ponto = { lat: p.coords.latitude, lng: p.coords.longitude };
          setEstado({ tipo: "pronta", ponto, precisaoM: p.coords.accuracy, origem: "gps" });
          resolver(ponto);
        },
        (e) => {
          setEstado({ tipo: "erro", mensagem: mensagemDeErro(e) });
          resolver(null);
        },
        { enableHighAccuracy: true, timeout: 15_000, maximumAge: 60_000 },
      );
    });
  }, []);

  /** Alternativa ao GPS: a cidade ou bairro que a pessoa digitou vira o ponto de referência. */
  const definirCidade = useCallback((ponto: Ponto, nome: string) => {
    setEstado({ tipo: "pronta", ponto, origem: "cidade", nome });
  }, []);

  const ponto = estado.tipo === "pronta" ? estado.ponto : null;
  return { estado, ponto, pedir, definirCidade };
}
