import type { Categoria, Ponto, Precisao, Situacao } from "@dominio";
import { MapContainer, Marker, TileLayer } from "react-leaflet";
import { iconeLocal, TILES } from "../lib/mapa";

interface Props {
  ponto: Ponto;
  precisao: Precisao;
  categoria: Categoria;
  situacao: Situacao;
}

const ZOOM: Record<Precisao, number> = { exata: 17, aproximada: 16, bairro: 14, cidade: 12 };

/** Mapa parado: quem recebe o toque é o botão por cima dele, e a página continua rolando no celular. */
export function MiniMapa({ ponto, precisao, categoria, situacao }: Props) {
  return (
    <MapContainer
      center={[ponto.lat, ponto.lng]}
      zoom={ZOOM[precisao]}
      className="mapa-valeonde size-full"
      zoomControl={false}
      dragging={false}
      touchZoom={false}
      doubleClickZoom={false}
      scrollWheelZoom={false}
      boxZoom={false}
      keyboard={false}
    >
      <TileLayer {...TILES} />
      {/* Só com o bairro ou a cidade, um marcador indicaria um lugar errado. */}
      {(precisao === "exata" || precisao === "aproximada") && (
        <Marker position={[ponto.lat, ponto.lng]} icon={iconeLocal(categoria, situacao)} interactive={false} keyboard={false} />
      )}
    </MapContainer>
  );
}
