# Histórico de alterações

## 3.1.2

- Corrigida a abertura do painel quando o Supabase retorna metas sem horário de início. O campo opcional aceita `null` e continua validando horários preenchidos. Sem alteração no SQL.

## 3.1.1

- Horário de início opcional em metas únicas e recorrentes, preservado nas transferências e backups. Reaplique o `supabase/schema.sql` para adicionar `goals.start_time` e atualizar as funções de leitura e gravação.

## 3.1.0

- Repetição semanal em todos os dias, de segunda a sexta ou em dias escolhidos. Cada ocorrência tem conclusão, Pomodoro e horas próprios.
- Reaplique o arquivo `supabase/schema.sql` para habilitar a recorrência.

## 3.0.1 — 27/12/2026

- Inicialização coordenada do painel e do Auth após o carregamento e a validação das dependências. A ausência de HOME não interrompe mais a declaração de store.
- URLs versionadas dos scripts locais e opção de tentar novamente se a inicialização falhar ou ultrapassar 20 segundos.

## 3.0.0 — 27/12/2026

### Áreas e planejamento

- Barra de abas abaixo do cabeçalho com as áreas iniciais Projeto 2031, 5º BI AMV e Espiritual.
- Criação, edição de nome, cor e ícone, reordenação e exclusão confirmada das áreas personalizadas. A primeira área permanece fixa.
- Metas, filtros, indicadores de progresso, prazos, prioridades, histórico e objetivos de horas por área e semana.
- Movimentação de metas entre áreas com os registros vinculados. A transferência semanal continua preservando o histórico de origem.
- Pomodoro único por conta, com indicação da área e semana da sessão em andamento quando o usuário navega para outro contexto.

### Dados e acesso

- A leitura rejeita respostas sem revisão válida ou sem indicação do estado da migração. Os testes cobrem também a primeira abertura simultânea, conflitos de gravação e reconexão do Realtime.

- Autenticação pelo Supabase com e-mail, senha, recuperação de senha e saída. Não há formulário de cadastro.
- Tabelas relacionais, UUIDs, índices e políticas RLS por usuário em `supabase/schema.sql`. Leituras e gravações usam funções SQL com as permissões da conta autenticada.
- Sincronização por Supabase Realtime e controle de revisão para recusar alterações concorrentes desatualizadas.
- Migração opcional das versões locais 1 e 2, com validação de vínculos, transação, confirmação e preservação da cópia antiga. Backup JSON da conta inteira, sem credenciais.
- O banco passa a ser a fonte única. A aplicação não funciona offline e não salva metas no navegador. Novas contas começam sem metas de exemplo.

### Implantação

- Configuração pública em `config.js` e cliente supabase-js com versão e integridade fixadas. A publicação continua estática e compatível com subpastas do GitHub Pages.
- Adicionados testes do modelo e das políticas de isolamento. O README descreve o provisionamento, a migração, a publicação e as verificações em produção.
