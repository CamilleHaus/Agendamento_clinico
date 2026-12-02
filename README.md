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
- **Bloqueios de agenda:** feriado da clínica inteira na segunda âncora + 21 dias (`blk-1`) e férias do `pro-2` de âncora + 28 a âncora + 32, segunda a sexta (`blk-2`). Com `SEED_ANCHOR_DATE=2027-01-04`: feriado em 25/01/2027 e férias de 01/02 a 05/02/2027.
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
| GET | `/professionals` | lista todos, com `workDays` (dias da semana ISO: 1 = segunda … 7 = domingo) |
| GET | `/professionals/:id` | 404 se não existir |
| POST | `/professionals` | `{ name, specialty, workStart, workEnd, slotMinutes, workDays }`; aplica as [regras de profissionais](#regras-de-profissionais) |
| PATCH | `/professionals/:id` | edição parcial dos mesmos campos, validando o resultado final; 404 se não existir |
| GET | `/professionals/:id/availability?date=&durationMinutes=&patientId=&excludeAppointmentId=` | [horários disponíveis](#horários-disponíveis) do profissional num dia de Brasília; 404 se o profissional ou a consulta de `excludeAppointmentId` não existir; 400 se `date`, `durationMinutes` ou `patientId` for inválido |
| GET | `/patients?q=` | lista; `q` filtra por nome (case-insensitive) |
| GET | `/patients/:id` | 404 se não existir |
| POST | `/patients` | cadastra; aplica as [regras de pacientes](#regras-de-pacientes) |
| PATCH | `/patients/:id` | edição parcial de `name`, `phone`, `birthDate`, com as mesmas regras; 404 se não existir |
| GET | `/appointments?professionalId=&patientId=&date=YYYY-MM-DD` | lista e filtra (`date` = dia no horário de Brasília) |
| GET | `/appointments/:id` | 404 se não existir |
| POST | `/appointments` | cria com status `scheduled` |
| PATCH | `/appointments/:id/reschedule` | `{ "startsAt": "<ISO com fuso>" }`; muda só data e hora, mantendo o ID (ver abaixo); segue as [transições de status](#status-da-consulta) |
| PATCH | `/appointments/:id/confirm` | `scheduled` → `confirmed`, antes do início; corpo opcional `{ "reason": "..." }`; 409 se a transição não for permitida, 404 se não existir |
| PATCH | `/appointments/:id/cancel` | `scheduled`/`confirmed` → `cancelled`, antes do início; corpo opcional `{ "reason": "..." }`; 409/404 como acima |
| PATCH | `/appointments/:id/complete` | `scheduled`/`confirmed` → `completed`, a partir do início; corpo opcional `{ "reason": "..." }`; 409/404 como acima |
| PATCH | `/appointments/:id/no-show` | `scheduled`/`confirmed` → `no_show` (falta), a partir do início; corpo opcional `{ "reason": "..." }`; 409/404 como acima |
| GET | `/appointments/:id/history` | [histórico de status](#histórico-de-status), do mais antigo ao mais recente; 404 se não existir |
| GET | `/blocks?professionalId=&from=&to=` | bloqueios de agenda; `from`/`to` são dias de Brasília (`AAAA-MM-DD`, inclusivos; 400 se inválidos); com `professionalId`, inclui os da clínica inteira |
| POST | `/blocks` | `{ professionalId?: string \| null, startsAt, endsAt, reason }`; `null` ou ausente = clínica inteira (ver abaixo) |
| DELETE | `/blocks/:id` | 204; 404 se não existir |
| GET | `/reports/occupancy?from=&to=` | relatório de ocupação; `from`/`to` são dias de Brasília (`AAAA-MM-DD`, inclusivos), obrigatórios, com `from <= to` e no máximo 92 dias; senão, 400 (ver abaixo) |

### Regras de agendamento

Valem no cadastro (`POST /appointments`) e na remarcação (`PATCH /appointments/:id/reschedule`), pelo mesmo método do service:

- paciente e profissional existem (400);
- não no passado (400);
- cai num dia da semana (em Brasília) em que o profissional atende, `workDays` (400, dizendo os dias de atendimento);
- começa e termina dentro do expediente do profissional, em horário de Brasília (400);
- não se sobrepõe a um bloqueio do profissional nem da clínica inteira (409, com o motivo e o período do bloqueio);
- sem sobreposição com outra consulta do profissional nem do paciente (409). Intervalos semiabertos: consultas encostadas não se sobrepõem; canceladas não bloqueiam; na remarcação, a própria consulta não conta como conflito.

Na remarcação, profissional, paciente, duração e observações ficam iguais. Só consultas abertas (`scheduled` ou `confirmed`) que ainda não começaram podem ser remarcadas; senão, 409 (ver [Status da consulta](#status-da-consulta)). Consulta inexistente dá 404. Uma consulta confirmada volta para `scheduled` ao ser remarcada.

Para os conflitos de horário (no agendamento e na disponibilidade), toda consulta que não está cancelada ocupa o horário: agendada, confirmada, concluída ou falta.

### Status da consulta

```
                 confirmar
   scheduled ──────────────► confirmed
   (agendada)                (confirmada)
       │  ▲                      │
       │  └──── remarcar ────────┤   antes do início
       │                         │
       ├──── cancelar ───────────┤──► cancelled  (cancelada)  antes do início
       ├──── concluir ───────────┤──► completed  (concluída)  a partir do início
       └──── marcar falta ───────┘──► no_show    (falta)      a partir do início
```

- **Abertos** (ainda ocupam o horário e podem mudar): `scheduled` e `confirmed`.
- **Finais** (não mudam mais): `cancelled`, `completed` e `no_show`.

| Ação | Rota | De | Para | Quando |
|---|---|---|---|---|
| confirmar | `PATCH /appointments/:id/confirm` | `scheduled` | `confirmed` | antes do início |
| cancelar | `PATCH /appointments/:id/cancel` | `scheduled`, `confirmed` | `cancelled` | antes do início |
| concluir | `PATCH /appointments/:id/complete` | `scheduled`, `confirmed` | `completed` | a partir do início |
| marcar falta | `PATCH /appointments/:id/no-show` | `scheduled`, `confirmed` | `no_show` | a partir do início |
| remarcar | `PATCH /appointments/:id/reschedule` | `scheduled`, `confirmed` | `scheduled` | antes do início |

- "Começou" é `startsAt <= agora`, a mesma comparação que as regras de agendamento usam para "no passado".
- Remarcar uma consulta confirmada volta para agendada: a confirmação valia para o horário antigo.
- Consulta inexistente: 404 "Consulta não encontrada.", antes de qualquer regra.
- Toda recusa é 409 com o motivo em português, por exemplo: "Esta consulta já está confirmada.", "Esta consulta está cancelada e não pode ser confirmada. Só consultas agendadas podem ser confirmadas.", "Esta consulta começa em 02/02/2027 às 10:00 (horário de Brasília) e só pode ser concluída a partir desse horário." ou "Esta consulta começou em … e não pode mais ser cancelada. Marque a consulta como concluída ou como falta."
- Confirmar, cancelar, concluir e marcar falta aceitam um corpo opcional `{ "reason": "..." }`: texto de até 500 caracteres (senão, 400 e nada muda). É guardado sem espaços nas pontas; ausente, `null` ou em branco vira `null`.

As regras ficam em `api/src/appointments/appointment-status.ts`, que também exporta `isOpen(status)` para os outros serviços (bloqueios e mudança de expediente consideram as consultas abertas).

### Histórico de status

`GET /appointments/:id/history` lista as mudanças de status da consulta, da mais antiga à mais recente (404 se a consulta não existir):

```json
[
  {
    "id": "…",
    "appointmentId": "apt-1",
    "action": "no_show",
    "previousStatus": "scheduled",
    "newStatus": "no_show",
    "reason": null,
    "changedAt": "2026-11-23T11:05:00.000Z"
  }
]
```

- `action`: `confirm`, `cancel`, `complete`, `no_show` ou `reschedule`; `changedAt` em UTC.
- Só entram mudanças bem-sucedidas; recusas não geram registro.
- Remarcar uma consulta agendada (o status não muda) não gera registro; remarcar uma confirmada gera (`confirmed` → `scheduled`, `action: reschedule`).
- O histórico fica em memória, como o resto dos dados. As consultas do seed começam sem histórico.

### Horários disponíveis

`GET /professionals/:id/availability?date=AAAA-MM-DD` devolve os horários livres do profissional num dia (calendário de Brasília), para escolher um em vez de digitar a hora e só descobrir o conflito ao salvar.

Parâmetros:

- `date` (obrigatório): o dia, `AAAA-MM-DD`.
- `durationMinutes` (opcional): duração de cada horário; padrão, o `slotMinutes` do profissional. Mesma regra do `slotMinutes`: inteiro de 5 a 240, múltiplo de 5.
- `patientId` (opcional): tira também os horários em que esse paciente já tem consulta, com qualquer profissional.
- `excludeAppointmentId` (opcional): essa consulta é ignorada em todos os conflitos, do profissional e do paciente. Serve para a remarcação: o horário atual dela aparece como livre.

Resposta (200):

```json
{
  "professionalId": "pro-1",
  "date": "2027-01-07",
  "slotMinutes": 30,
  "durationMinutes": 30,
  "slots": [{ "startsAt": "2027-01-07T11:00:00.000Z", "time": "08:00" }],
  "reason": null
}
```

`startsAt` está em UTC, pronto para `POST /appointments` ou para a remarcação; `time` é o horário de Brasília (`HH:MM`). Sem horários, `slots` vem vazio e `reason` traz `{ code, message }`, com a mensagem em português pronta para mostrar.

**Grade:** fixa, começa no `workStart` e anda de `slotMinutes` em `slotMinutes`. Cada horário dura `durationMinutes` e precisa terminar até o `workEnd`. As verificações de dia de atendimento e de expediente são as mesmas do agendamento.

**Ficam de fora** os horários (intervalos semiabertos, como nas regras de agendamento: encostar não conta):

- que já começaram, comparando com agora;
- que se sobrepõem a um bloqueio do profissional ou da clínica inteira;
- que se sobrepõem a uma consulta não cancelada do profissional;
- com `patientId`, que se sobrepõem a uma consulta não cancelada do paciente com qualquer profissional.

Todo horário devolvido é aceito por `POST /appointments` (ou pela remarcação, com `excludeAppointmentId`) com a mesma duração e o mesmo paciente.

**Motivos da lista vazia**, na ordem em que são verificados (vale o primeiro que se aplica):

1. `past_date`: o dia já passou (calendário de Brasília).
2. `not_working_day`: o profissional não atende nesse dia da semana; a mensagem cita os dias de atendimento.
3. `shift_too_short`: o expediente é menor que `durationMinutes`.
4. `day_over`: é hoje e todos os horários já começaram.
5. `blocked`: todos os horários restantes estão bloqueados; a mensagem traz o motivo e o período do bloqueio (ex.: "A clínica não atende nesse dia: Feriado (exemplo), em 25/01/2027 (dia inteiro).").
6. `fully_booked`: todos os horários restantes estão ocupados por consultas do profissional, ou por consultas e bloqueios.
7. `patient_unavailable`: o profissional tem horários livres, mas o paciente de `patientId` tem consulta em todos eles.

**Validação**, nesta ordem e antes de qualquer motivo (um parâmetro inválido dá erro mesmo num dia passado ou bloqueado):

1. profissional inexistente: 404 "Profissional não encontrado.";
2. `date` ausente ou vazio: 400 "Informe o dia com date (AAAA-MM-DD).";
3. `date` que não é uma data real `AAAA-MM-DD` (ex.: `2027-02-30`, ou repetido): 400;
4. `durationMinutes` inválido (ex.: 7, 0, 245, 30.5, vazio ou repetido): 400;
5. `patientId` inexistente, vazio ou repetido: 400 "Paciente não encontrado.";
6. `excludeAppointmentId` inexistente, vazio ou repetido: 404 "Consulta não encontrada.".

### Bloqueios de agenda

Um bloqueio (`ScheduleBlock`) tira um período da agenda de um profissional (folga, reunião, férias) ou da clínica inteira (`professionalId: null`, por exemplo feriados). Os horários ficam em UTC, e o período é semiaberto `[startsAt, endsAt)`: uma consulta encostada no fim do bloqueio é permitida.

`POST /blocks`:

- `endsAt` precisa ser depois de `startsAt`, `reason` não pode ser vazio e o profissional precisa existir; senão, 400.
- Se houver consultas **abertas** (agendadas ou confirmadas) do profissional (ou de qualquer profissional, se o bloqueio for da clínica) no período, dá 409. O `message` lista as consultas afetadas (ID, paciente, profissional, data e hora em Brasília), e `appointments` traz os mesmos dados estruturados. Elas precisam ser remarcadas ou canceladas antes. Consultas canceladas, concluídas e faltas não impedem o bloqueio.

### Relatório de ocupação

`GET /reports/occupancy` devolve `{ from, to, professionals: [...], total }`, com uma linha por profissional (`professionalId`, `professionalName`) e a linha de total. Cada linha traz:

- `availableMinutes`: soma de `workEnd − workStart` nos dias do período que estão no `workDays` do profissional, menos a parte desse expediente coberta por bloqueios do profissional ou da clínica (bloqueios sobrepostos contam uma vez só);
- `bookedMinutes`: soma das durações das consultas **que não estão canceladas** (agendadas, confirmadas, concluídas e faltas) que começam no período (dia de Brasília);
- `occupancyRate`: `bookedMinutes / availableMinutes` em percentual, com 1 casa decimal (`0` quando `availableMinutes` é 0). No total, é calculado sobre as somas, não pela média das linhas;
- `scheduled`, `confirmed`, `completed`, `cancelled`, `noShow`: contagem das consultas que começam no período, por status;
- `noShowRate`: `noShow / (completed + noShow)` em percentual, com 1 casa decimal; `null` quando `completed` e `noShow` são 0. As consultas ainda abertas (agendadas e confirmadas) ficam fora dessa conta. No total, é calculado sobre as somas, não pela média das linhas.

O módulo `reports` só lê os services de profissionais, consultas e bloqueios.

### Regras de profissionais

Valem no cadastro e na edição. Na edição, o que é validado é o resultado final: mudar só o `workEnd` também precisa respeitar o `workStart` atual.

- `name` e `specialty`: texto não vazio, sem contar espaços nas pontas; são guardados sem esses espaços.
- `workStart` e `workEnd`: `HH:MM` de `00:00` a `24:00` (horário de Brasília), com `workStart` antes de `workEnd`.
- `slotMinutes`: inteiro de 5 a 240, múltiplo de 5. É só a duração padrão de novas consultas; mudar esse valor não afeta as consultas existentes.
- `workDays`: lista não vazia de dias ISO de 1 (segunda) a 7 (domingo), sem repetição; é guardada em ordem.
- Qualquer regra violada dá 400; se forem várias, a resposta traz todas em lista.
- **Nome duplicado:** outro profissional com o mesmo nome, ignorando maiúsculas e espaços nas pontas (acentos contam), dá 409. Na edição, o próprio profissional não conflita consigo mesmo.
- **Consultas afetadas:** se a edição de `workStart`, `workEnd` ou `workDays` deixar alguma consulta **aberta (agendada ou confirmada) e futura** do profissional fora do novo expediente, ou num dia em que ele não atende mais, dá 409 e nada muda. A lista das consultas afetadas vem no mesmo formato do 409 de bloqueios, para remarcar ou cancelar antes. Consultas canceladas, concluídas, faltas ou passadas não impedem a mudança.

Um profissional novo já pode receber consultas e bloqueios e entra no relatório de ocupação.

### Regras de pacientes

Valem no cadastro e na edição (na edição, só para os campos enviados):

- **Telefone:** 10 ou 11 dígitos, contando só os números; aceita máscara com espaços, parênteses, hífen e ponto (ex.: `(00) 00000-0000` ou `00000000000`). Senão, 400. É guardado exatamente como foi enviado.
- **Nascimento:** data real no formato `AAAA-MM-DD`, não futura e de no máximo 120 anos atrás, pelo calendário de Brasília. Senão, 400.
- **Telefone duplicado:** não pode haver outro paciente com o mesmo telefone, comparando só os dígitos (`(00) 00000-0001` = `00000000001`). Senão, 409 dizendo de quem é o telefone. Na edição, o próprio telefone do paciente não conta como conflito.
- Se telefone e nascimento forem inválidos ao mesmo tempo, o 400 traz as duas mensagens em lista.

## Telas (web)

| Rota | O que faz |
|---|---|
| `/agenda?date=` | consultas do dia, por profissional, com o status (Agendada, Confirmada, Cancelada, Concluída, Falta). Botões conforme o status e o horário: agendada antes do início, **Confirmar**, **Remarcar** e **Cancelar**; confirmada antes do início, **Remarcar** e **Cancelar**; agendada ou confirmada a partir do início, **Concluir** e **Marcar falta**; cancelada, concluída ou falta, nenhum. Os botões trocam sozinhos quando o horário de início chega, sem recarregar a página. Cancelar, Concluir e Marcar falta pedem confirmação ("Depois disso, não é possível desfazer."); se a API recusar, a mensagem dela aparece. A regra fica em `web/lib/appointment-actions.ts`. A coluna mostra "Não atende neste dia" fora dos dias de atendimento e o período e o motivo dos bloqueios do dia |
| `/agendamentos/novo` | nova consulta. Escolhidos profissional e data, mostra os **Horários disponíveis (horário de Brasília)**, consultando a disponibilidade com `date`, a `durationMinutes` do formulário e o `patientId` só se o paciente já foi escolhido; recarrega a cada mudança. Um clique num horário preenche a hora (o horário escolhido fica destacado); o campo Hora continua editável à mão. Sem horários, mostra o motivo; erro da API ou sem conexão, a mensagem |
| `/agendamentos/[id]/remarcar` | remarcação: paciente, profissional e duração fixos, data e hora pré-preenchidas em Brasília; ao salvar, abre a agenda do dia novo. Os horários disponíveis carregam assim que a tela abre, com `date`, a `durationMinutes` e o `patientId` da própria consulta e `excludeAppointmentId` com o ID dela (o horário atual aparece livre e destacado), e recarregam quando a data muda. Se a consulta não puder mais ser remarcada (cancelada, concluída, falta, ou já começou), mostra a mesma recusa da API no lugar do formulário |
| `/profissionais/novo` | cadastro de profissional (nome, especialidade, expediente em horário de Brasília, duração padrão e dias de atendimento); ao salvar, volta para `/profissionais` |
| `/profissionais/[id]/editar` | edição do profissional, já preenchida; mostra as mensagens da API, inclusive a lista de consultas afetadas do 409; profissional inexistente mostra "Profissional não encontrado" |
| `/profissionais` | link "Novo profissional"; profissionais com link "Editar", especialidade, horário, dias de atendimento e bloqueios futuros; bloqueios da clínica inteira; formulário para criar bloqueio (horário de Brasília) e botão Remover (com confirmação) |
| `/relatorios?from=&to=` | relatório de ocupação; período padrão: a semana atual (segunda a domingo, em Brasília); tabela por profissional mais o total, com as colunas Profissional, Disponível (min), Agendado (min), Ocupação (%), Agendadas, Concluídas, Canceladas, **Confirmadas**, **Faltas** e **Taxa de faltas (%)** ("—" quando não há taxa), e botão **Exportar CSV** (gerado no navegador, mesmas colunas na mesma ordem, separador `;`, decimal com vírgula, UTF-8 com BOM; sem taxa, a célula fica vazia); período inválido mostra a mensagem da API |
| `/pacientes?q=` | lista e busca; o nome leva à página do paciente; link "Novo paciente" |
| `/pacientes/novo` | cadastro de paciente; ao salvar, volta para a lista |
| `/pacientes/[id]` | dados do paciente, botão Editar e histórico de consultas (passadas, futuras e canceladas, com data e hora em Brasília e o status: Agendada, Confirmada, Cancelada, Concluída ou Falta); paciente inexistente mostra "Paciente não encontrado" |
| `/pacientes/[id]/editar` | edição do paciente; ao salvar, volta para a página do paciente |

Os formulários mostram as mensagens de erro da API (uma só ou em lista).

## Limitações conhecidas

- O histórico de status e o motivo (`reason`) só existem na API: a web não mostra o histórico nem tem campo de motivo.
- Não dá para desfazer uma consulta cancelada, concluída ou marcada como falta.
- O histórico não diz quem fez a mudança e some ao reiniciar a API, como o resto dos dados.
- Remarcar não guarda o horário antigo nem o novo no histórico e não aceita motivo.
- Nada é marcado sozinho: uma consulta que passou sem ser concluída nem marcada como falta continua aberta (na agenda, com Concluir e Marcar falta; no relatório, fora da taxa de faltas).

- `POST /appointments` aceita qualquer duração inteira a partir de 5 minutos (ex.: 7), mas a disponibilidade só aceita múltiplos de 5 até 240. A remarcação de uma consulta assim mostra o erro 400 de duração no lugar dos horários.
- Na nova consulta, a disponibilidade é consultada a cada tecla no campo de duração: ao digitar "45", o "4" mostra por um instante o erro de duração.

## Variáveis de ambiente (web)

- `API_URL`: URL da API usada no servidor (padrão `http://localhost:3001`)
- `NEXT_PUBLIC_API_URL`: URL da API usada no navegador (padrão `http://localhost:3001`)

## Licença

MIT. Veja o arquivo [LICENSE](LICENSE).
