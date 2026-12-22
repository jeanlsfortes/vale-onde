# ValeOnde? (site-cartao)

Guia colaborativo de onde Pluxee, Alelo e Flash passam. API em NestJS e site em React.
O banco é um arquivo SQLite no seu computador e o Turso, compatível com SQLite, quando publicado.

- Qualquer pessoa vê a lista, busca e filtra, sem conta.
- Cadastrar local, relatar, editar e excluir exigem login, por e-mail e senha ou pelo Google.
- Cada pessoa altera só os próprios relatos. O modo administradora altera tudo e importa backup.

## Rodar

Precisa do Node.js 22.13 ou mais novo (`node -v`).

No PowerShell, dentro desta pasta (a primeira linha só é necessária uma vez):

```powershell
copy .env.example .env
npm install
npm run dev
```

Abra http://localhost:5173 e crie uma conta. A senha local do modo administradora é `ADMIN-LOCAL`.

| Comando | O que faz |
| --- | --- |
| `npm run dev` | API na porta 3000 e site na 5173, com recarga automática |
| `npm test` | Testes das regras e do login |
| `npm run build` e `npm start` | Versão final, tudo em http://localhost:3000 |

## Ligar o login com Google

1. Abra https://console.cloud.google.com/auth/clients e crie ou escolha um projeto.
2. Se for pedido, preencha a tela de marca: nome do app e e-mail de suporte.
3. Clique em criar cliente e escolha **Aplicativo da Web**.
4. Em **Origens JavaScript autorizadas**, inclua `http://localhost`, `http://localhost:5173` e `http://localhost:3000`.
   Quando publicar, inclua também o endereço do site, com `https://`.
5. Copie o ID do cliente para `GOOGLE_CLIENT_ID` no `.env` e reinicie. A chave secreta não é usada.

No primeiro acesso pelo Google o usuário é criado com nome e e-mail da conta, sem senha.
Se já existir uma conta por senha com o mesmo e-mail, ela passa a entrar só pelo Google e a senha antiga deixa de valer.
Isso evita que alguém crie antes uma conta com o e-mail de outra pessoa, já que o cadastro por senha não confirma o e-mail.

## Publicar de graça: Vercel e Turso

O plano gratuito da Vercel é para uso pessoal ou não comercial.

**1. Banco no Turso** (https://turso.tech)

1. Crie a conta e um banco na região **AWS US East (Virginia)**, a mesma em que a Vercel roda por padrão.
2. Copie o endereço do banco, que começa com `libsql://`.
3. Gere um token do banco com permissão de leitura e escrita. Guarde como uma senha.

As tabelas e os 8 locais iniciais são criados sozinhos no primeiro acesso.

**2. Código no GitHub**

Crie um repositório privado e vazio. Depois, nesta pasta:

```powershell
git init
git add .
git status
git commit -m "Primeira versão"
git branch -M main
git remote add origin https://github.com/SEU-USUARIO/SEU-REPOSITORIO.git
git push -u origin main
```

Antes do commit, confira no `git status` que o `.env` não aparece na lista.

**3. Site na Vercel** (https://vercel.com/new)

1. Importe o repositório e mantenha a pasta raiz. O `vercel.json` já descreve o site e a API.
2. Em **Environment Variables**, cadastre para o ambiente de produção:

   | Nome | Valor |
   | --- | --- |
   | `CODIGO_ADMIN` | uma senha nova e longa |
   | `TURSO_DATABASE_URL` | o endereço `libsql://...` |
   | `TURSO_AUTH_TOKEN` | o token do Turso |
   | `GOOGLE_CLIENT_ID` | o ID do cliente do Google |
   | `NOMINATIM_URL` | opcional: outro servidor de busca de endereço (vazio usa o do OpenStreetMap) |

3. Publique e abra o endereço que a Vercel mostrar.
4. Inclua esse endereço, com `https://`, nas **Origens JavaScript autorizadas** do Google. Sem isso o botão não funciona.

Depois disso, cada `git push` na `main` publica de novo. Se a API falhar, a causa aparece em **Logs**, no painel da Vercel.

## Estrutura

```
api/src/acesso    contas, sessões, Google, modo administradora e limite de tentativas
api/src/locais    rotas, regras (locais.service.ts) e validação
api/src/locais/dominio.ts   tipos e filtros, usados também pelo site
api/src/banco     conexão (arquivo local ou Turso) e criação das tabelas
api/dados         banco local (criado na primeira execução)
vercel.json       publicação do site e da API no mesmo endereço
web/src           site em React e Tailwind
```

## Dados

Na primeira execução o banco recebe os 8 locais de `api/src/locais/locais-iniciais.json`. As datas são aproximadas.
Para trazer dados do site original, use "Exportar Backup" lá e, aqui, "Importar backup" no modo administradora.
Para recomeçar do zero, pare a API e apague `api/dados/valeonde.sqlite*`.

## Mapa

A lista tem dois modos, Lista e Mapa, e pode ser ordenada por "Mais perto".

- A localização só funciona em HTTPS ou em `localhost`. Pelo IP da rede no celular (`http://192.168...`) o navegador
  bloqueia; para testar no celular, use o endereço publicado.
- A posição de quem está vendo fica no navegador: serve para o mapa e as distâncias e não é gravada. Ela só sai do
  navegador no cadastro, quando a pessoa toca em "Estou aqui" (vira o ponto do local) e, arredondada a ~1 km, para
  desempatar a busca de endereço feita depois disso.
- Quem não libera a localização pode digitar a cidade ou o bairro, no mapa ou ao escolher "Mais perto". As distâncias
  passam a contar a partir dali. O mapa só pede a localização sozinho quando a pessoa clica em Mapa ou já tinha
  liberado antes; reaberto de outra visita, espera o toque em "Minha localização".
- O ponto de cada local é opcional e marcado no cadastro, buscando o endereço ou tocando no mapa.
- Na lista, tocar no endereço abre um mini mapa; tocar de novo mostra Google Maps, Waze, Apple Maps e copiar. Sem ponto
  marcado, o site procura pelo texto (rua, depois bairro, depois cidade) e avisa que a posição é aproximada.
- As buscas de endereço e de cidade usam o Nominatim, do OpenStreetMap, que aceita no máximo uma consulta por segundo.
  Esse limite vale para o site inteiro, mesmo com várias instâncias na Vercel, porque a vez fica marcada no banco.
  Se muita gente buscar ao mesmo tempo, a busca responde "tente de novo em alguns segundos" em vez de travar.
  As respostas ficam guardadas, e cada pessoa faz até 30 buscas a cada 10 minutos (15 por IP, sem login).
- Os locais iniciais vêm sem ponto e aparecem só na lista. A administradora posiciona cada um editando um relato dele.
- O backup exportado leva as coordenadas, e a importação as mantém.

## Limites conhecidos

- Não há recuperação de senha nem confirmação de e-mail: as duas dependem de um serviço de envio de e-mails.
- Em outra hospedagem, atrás de um proxy, configure o `trust proxy` do Express em `api/src/main.ts`. Na Vercel já está
  configurado.
