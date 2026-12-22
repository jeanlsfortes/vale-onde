/**
 * Peças comuns ao mapa da lista e ao seletor de ponto do cadastro.
 * Só os dois chunks lazy importam este arquivo: o Leaflet e o CSS dele ficam fora do bundle principal.
 */
import "leaflet/dist/leaflet.css";
import { EMOJI_CATEGORIA, type Categoria, type Situacao } from "@dominio";
import L from "leaflet";

export const TILES = {
  url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  maxZoom: 19,
};

// Ícones próprios: os padrões do Leaflet apontam para imagens que o Vite não encontra.
// Guardados por combinação, para não recriar a cada atualização da lista.
const icones = new Map<string, L.DivIcon>();
export function iconeLocal(categoria: Categoria, situacao: Situacao): L.DivIcon {
  const chave = `${categoria}:${situacao}`;
  let icone = icones.get(chave);
  if (!icone) {
    icone = L.divIcon({
      className: `marcador marcador-${situacao}`,
      html: `<span aria-hidden="true">${EMOJI_CATEGORIA[categoria]}</span>`,
      iconSize: [36, 36],
      iconAnchor: [18, 40],
      popupAnchor: [0, -38],
    });
    icones.set(chave, icone);
  }
  return icone;
}

/** Bolinha azul do ponto sendo marcado no cadastro (estilo em .marcador-ponto). */
export const ICONE_PONTO = L.divIcon({ className: "marcador-ponto", iconSize: [22, 22], iconAnchor: [11, 11] });
