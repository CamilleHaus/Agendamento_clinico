# Agenda Clínica

Sistema de agendamento de consultas para uma clínica pequena.

- **api/**: NestJS, porta 3001. Dados em memória com seed fictício (`api/src/data/seed.ts`), sem banco.
- **web/**: Next.js (App Router), porta 3000.

## Como rodar

```bash
# terminal 1
cd api && npm install && npm run start:dev

# terminal 2
cd web && npm install && npm run dev
```

Abra http://localhost:3000. A agenda abre no dia de hoje.

Os dados voltam ao seed sempre que a API reinicia.

### Datas do seed

As datas das consultas do seed são relativas a uma segunda-feira "âncora", para os dados nunca ficarem no passado:

- **Consultas agendadas:** de segunda a sexta da semana da âncora.
- **Consultas realizadas e canceladas antigas:** terça e quarta, duas semanas antes da âncora.
- **Âncora padrão:** a próxima segunda-feira depois de hoje (horário de Brasília). Ex.: em 30/11/2026, a âncora é 07/12/2026 e a agenda tem consultas de 07/12 a 11/12.

Para fixar as datas, defina `SEED_ANCHOR_DATE` (AAAA-MM-DD) ao iniciar a API. Os testes usam `2026-11-16`, já configurado em `api/vitest.config.ts` e `api/vitest.config.e2e.ts`. Para reproduzir os mesmos dados dos testes com a API rodando:

```bash
cd api
SEED_ANCHOR_DATE=2026-11-16 npm run start:dev
```

Com essa âncora, as consultas agendadas ficam entre 16/11/2026 e 20/11/2026, que já são datas passadas; as regras de criação (como "não agendar no passado") continuam valendo normalmente.

## Fuso horário

A clínica funciona no horário de Brasília (`America/Sao_Paulo`) e o sistema inteiro segue esse fuso, qualquer que seja o fuso do servidor ou do navegador. A API guarda os horários das consultas em UTC (ISO 8601); o horário de atendimento dos profissionais (`workStart`/`workEnd`) é em horário de Brasília.

- **Agenda**: mostra os horários em Brasília, e "hoje" é o dia atual em Brasília.
- **Formulário**: a data e a hora digitadas são sempre interpretadas como horário de Brasília e enviadas à API em UTC.
- **`GET /appointments?date=`**: `date` é um dia do calendário de Brasília (uma consulta às 22:30 de 19/11 aparece em `date=2026-11-19`, embora já seja 20/11 em UTC).

As conversões usam a API nativa `Intl`, sem bibliotecas, em `api/src/appointments/clinic-time.ts` e `web/lib/clinic-time.ts`.

## Testes

```bash
cd api
npm test          # unitários (Vitest)
npm run test:e2e  # e2e (Vitest + supertest)

cd ../web
npm test          # unitários (Vitest + Testing Library), rodam em vários fusos horários
```

## Endpoints

| Método | Rota | Comportamento |
|---|---|---|
| GET | `/professionals` | lista todos |
| GET | `/professionals/:id` | 404 se não existir |
| GET | `/patients?q=` | lista; `q` filtra por nome (case-insensitive) |
| GET | `/patients/:id` | 404 se não existir |
| POST | `/patients` | cadastra; aplica as [regras de pacientes](#regras-de-pacientes) |
| PATCH | `/patients/:id` | edição parcial de `name`, `phone`, `birthDate`, com as mesmas regras; 404 se não existir |
| GET | `/appointments?professionalId=&patientId=&date=YYYY-MM-DD` | lista e filtra (`date` = dia no horário de Brasília) |
| GET | `/appointments/:id` | 404 se não existir |
| POST | `/appointments` | cria com status `scheduled` |
| PATCH | `/appointments/:id/reschedule` | `{ "startsAt": "<ISO com fuso>" }`; muda só data e hora, mantendo o ID (ver abaixo) |
| PATCH | `/appointments/:id/cancel` | muda status para `cancelled` |

### Regras de agendamento

Valem no cadastro (`POST /appointments`) e na remarcação (`PATCH /appointments/:id/reschedule`), pelo mesmo método do service:

- paciente e profissional existem (400);
- não no passado (400);
- começa e termina dentro do expediente do profissional, em horário de Brasília (400);
- sem sobreposição com outra consulta do profissional nem do paciente (409). Intervalos semiabertos: consultas encostadas não se sobrepõem; canceladas não bloqueiam; na remarcação, a própria consulta não conta como conflito.

Na remarcação, profissional, paciente, duração e observações ficam iguais. Só consultas `scheduled` podem ser remarcadas: cancelada ou concluída dá 409, e consulta inexistente dá 404.

### Regras de pacientes

Valem no cadastro e na edição (na edição, só para os campos enviados):

- **Telefone:** 10 ou 11 dígitos, contando só os números; aceita máscara com espaços, parênteses, hífen e ponto (ex.: `(00) 00000-0000` ou `00000000000`). Senão, 400. É guardado exatamente como foi enviado.
- **Nascimento:** data real no formato `AAAA-MM-DD`, não futura e de no máximo 120 anos atrás, pelo calendário de Brasília. Senão, 400.
- **Telefone duplicado:** não pode haver outro paciente com o mesmo telefone, comparando só os dígitos (`(00) 00000-0001` = `00000000001`). Senão, 409 dizendo de quem é o telefone. Na edição, o próprio telefone do paciente não conta como conflito.
- Se telefone e nascimento forem inválidos ao mesmo tempo, o 400 traz as duas mensagens em lista.

## Telas (web)

| Rota | O que faz |
|---|---|
| `/agenda?date=` | consultas do dia, por profissional; as agendadas têm **Remarcar** e **Cancelar** (com confirmação) |
| `/agendamentos/novo` | nova consulta |
| `/agendamentos/[id]/remarcar` | remarcação: paciente, profissional e duração fixos, data e hora pré-preenchidas em Brasília; ao salvar, abre a agenda do dia novo |
| `/pacientes?q=` | lista e busca; o nome leva à página do paciente; link "Novo paciente" |
| `/pacientes/novo` | cadastro de paciente; ao salvar, volta para a lista |
| `/pacientes/[id]` | dados do paciente, botão Editar e histórico de consultas (passadas, futuras e canceladas, com data e hora em Brasília); paciente inexistente mostra "Paciente não encontrado" |
| `/pacientes/[id]/editar` | edição do paciente; ao salvar, volta para a página do paciente |

Os formulários mostram as mensagens de erro da API (uma só ou em lista).

## Variáveis de ambiente (web)

- `API_URL`: URL da API usada no servidor (padrão `http://localhost:3001`)
- `NEXT_PUBLIC_API_URL`: URL da API usada no navegador (padrão `http://localhost:3001`)

## Licença

MIT. Veja o arquivo [LICENSE](LICENSE).
