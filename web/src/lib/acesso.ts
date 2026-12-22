import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useState } from "react";
import { api, type Sessao, type Usuario } from "./api";

const CHAVE_ADMIN = "valeonde_admin";
const CONSULTA = ["sessao"];

export function useAcesso() {
  const consultas = useQueryClient();
  const sessao = useQuery({ queryKey: CONSULTA, queryFn: api.sessao, staleTime: 5 * 60_000, retry: 1 });
  const usuario = sessao.data?.usuario ?? null;
  const usuarioId = usuario?.id;
  const [admin, setAdmin] = useState<string | null>(null);

  const definirUsuario = useCallback(
    (novo: Usuario | null) => {
      if (!novo) {
        localStorage.removeItem(CHAVE_ADMIN);
        setAdmin(null);
      }
      consultas.setQueryData<Sessao>(CONSULTA, (s) => ({ googleClientId: s?.googleClientId ?? null, usuario: novo }));
    },
    [consultas],
  );

  // Retoma o modo administradora salvo neste navegador, se a senha ainda valer.
  useEffect(() => {
    const salvo = localStorage.getItem(CHAVE_ADMIN);
    if (!usuarioId || !salvo) return;
    let ativo = true;
    api
      .conferirAdmin(salvo)
      .then(({ ok }) => {
        if (!ok) localStorage.removeItem(CHAVE_ADMIN);
        else if (ativo) setAdmin(salvo);
      })
      .catch(() => undefined);
    return () => {
      ativo = false;
    };
  }, [usuarioId]);

  const entrarAdmin = async (codigo: string) => {
    if (!(await api.conferirAdmin(codigo)).ok) return false;
    localStorage.setItem(CHAVE_ADMIN, codigo);
    setAdmin(codigo);
    return true;
  };

  const sairAdmin = () => {
    localStorage.removeItem(CHAVE_ADMIN);
    setAdmin(null);
  };

  const sair = async () => {
    await api.sair();
    definirUsuario(null);
  };

  return {
    usuario,
    admin,
    pronta: !sessao.isPending,
    googleClientId: sessao.data?.googleClientId ?? null,
    definirUsuario,
    entrarAdmin,
    sairAdmin,
    sair,
  };
}
