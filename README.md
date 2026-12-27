# Projeto 2031

Painel semanal em HTML, CSS e JavaScript, publicado como site estático. A versão 3 usa o **Supabase** para autenticação por e-mail e senha, PostgreSQL e Realtime. Não há servidor próprio, etapa de compilação, cadastro público na tela ou modo offline.

**Antes de atualizar uma instalação antiga**, exporte o JSON pela engrenagem e guarde uma cópia privada. Não limpe os dados do navegador. A migração é opcional e requer confirmação após o login.

## 1. Preparar o Supabase

1. Entre no [Dashboard do Supabase](https://supabase.com/dashboard), crie um projeto dedicado e aguarde a inicialização. Guarde a senha do banco em um gerenciador de senhas. Ela não é usada pelo site.
2. Em **Authentication → Sign In / Providers**, mantenha o provedor **Email** habilitado. Desative **Allow new users to sign up** e **Allow anonymous sign-ins**. Salve. A ausência de um botão de cadastro na página, por si só, não desativa o cadastro pela API. Consulte as [configurações de autenticação](https://supabase.com/docs/guides/auth/general-configuration).
3. Verifique se a **Data API** está habilitada e se o esquema `public` está exposto. Use um projeto sem tabelas homônimas. O script cria objetos em `public` e redefine permissões nesses objetos.
4. Abra **SQL Editor → New query**. Cole todo o conteúdo de [supabase/schema.sql](supabase/schema.sql) e clique em **Run**. Execute o arquivo inteiro, incluindo `begin` e `commit`. Se ocorrer erro, corrija a causa antes de publicar. É possível reaplicar o mesmo arquivo em uma instalação desta versão.
5. Em **Table Editor**, confira as seis tabelas e o indicador de RLS. Em **Database → Publications**, confira se `public.user_settings` está na publicação `supabase_realtime`. O SQL já faz essa inclusão. É a única tabela que o painel precisa assinar. Consulte [Postgres Changes](https://supabase.com/docs/guides/realtime/postgres-changes).

## 2. Criar a conta de uso administrativo

1. Como administrador do projeto, abra **Authentication → Users → Add user → Create new user**.
2. Informe seu e-mail e uma senha forte e exclusiva. Para uma conta própria com endereço já verificado, use **Auto Confirm User** se disponível. Caso contrário, conclua a confirmação por e-mail.
3. Verifique que o usuário aparece na lista e está confirmado. Mantenha os cadastros públicos desativados.
4. Use essa conta para entrar no painel. A administração de contas e do banco continua no Dashboard. A conta do site tem o papel `authenticated` e acesso apenas aos próprios dados. As três áreas iniciais são criadas no primeiro acesso.

## 3. Configurar o cliente

Em **Connect** no painel do projeto, copie a **Project URL**. Em **Settings → API Keys**, copie a **Publishable Key** iniciada por `sb_publishable_`. Preencha os dois campos vazios de [config.js](config.js).

| Campo | Valor |
| --- | --- |
| `url` | URL HTTPS do projeto, sem `/rest/v1` |
| `publishableKey` | Chave publicável do mesmo projeto |

Esses valores ficam visíveis no navegador. Nunca coloque no site a senha do banco, a senha de um usuário, tokens pessoais, chaves secretas ou `service_role`. A [chave publicável](https://supabase.com/docs/guides/getting-started/api-keys) identifica o cliente. O isolamento é feito pelo [Row Level Security](https://supabase.com/docs/guides/database/postgres/row-level-security) e pelas chaves estrangeiras que incluem o proprietário.

O `index.html` carrega `@supabase/supabase-js` 2.121.0 via jsDelivr, com integridade SHA-384. Ao atualizar a biblioteca, confira a versão e o hash juntos. Fonte, ícones e alarme ficam em `assets/`. Para testar localmente, sirva a raiz por HTTP em `localhost`, por exemplo com `python -m http.server 8000 --bind 127.0.0.1`, e abra `http://127.0.0.1:8000/`. Use HTTPS em produção.

## 4. Publicar no GitHub Pages

1. Confira os arquivos antes do envio. Mantenha backups JSON, dados pessoais, credenciais privadas e informações militares sensíveis fora do repositório e do painel. O conteúdo publicado pelo Pages pode ser público.
2. Envie para a raiz da branch de publicação `index.html`, `style.css`, `config.js`, `model.js`, `cloud.js`, `app.js`, `auth.js` e a pasta `assets/`. Os demais arquivos servem para implantação, documentação e testes. Não há segredos no SQL distribuído.
3. No GitHub, vá a **Settings → Pages → Build and deployment → Source**. Selecione **Deploy from a branch**, a branch de publicação e **/ (root)**. Salve e aguarde o workflow de Pages terminar. Veja a [documentação do GitHub](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site).
4. Copie a URL HTTPS exibida em Pages. Para um repositório de projeto, o formato típico é `https://<usuario>.github.io/<repositorio>/`. Os caminhos do painel são relativos e aceitam essa subpasta. Prefira uma origem dedicada se houver outros sites de terceiros sob o mesmo domínio.

## 5. Habilitar a recuperação de senha

1. No Supabase, em **Authentication → URL Configuration**, defina **Site URL** como o endereço publicado, incluindo a subpasta e a barra final.
2. Em **Redirect URLs**, inclua esse mesmo endereço exato. Se também abrir o site pelo caminho terminado em `/index.html`, adicione esse caminho. Para testes locais, cadastre separadamente a URL local exata. Evite curingas em produção. Consulte [Redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls).
3. Confira o modelo de e-mail **Reset Password**. Mantenha o link de confirmação padrão. Para entrega em produção, configure um provedor de [SMTP próprio](https://supabase.com/docs/guides/auth/auth-smtp). Sem ele, o serviço padrão restringe os destinatários aos integrantes da equipe do projeto.
4. Em **Esqueci minha senha**, informe o e-mail e solicite o link. Abra o link recebido, defina a nova senha e entre de novo. O botão de saída encerra a sessão deste navegador. Consulte o [fluxo de senhas](https://supabase.com/docs/guides/auth/passwords).

## 6. Migrar dados e manter backups

- A versão antiga guardava as metas em `aj.projeto2031.v1`. A versão intermediária com abas usava `aj.projeto2031.v2`. As chaves terminadas em `.semana` eram preferências de visualização. A versão 3 não grava metas, semanas, backups ou alterações pendentes no navegador. Apenas o SDK persiste a sessão de autenticação.
- **Mesmo endereço e perfil** — entre na conta de destino, abra a engrenagem e escolha **Importar dados locais antigos**. Se as duas chaves existirem, a v2 tem precedência. O sistema só lê essa cópia ao solicitar a importação. Confira a conta e as quantidades antes de confirmar.
- **Outro domínio, perfil ou computador** — exporte o JSON na versão antiga. No site novo, use **Configurações → Importar**. A página publicada não consegue ler diretamente os dados de uma instalação em `file://` ou de outra origem.
- **Importante** — importar ou restaurar substitui o conjunto completo da conta, incluindo configurações e o Pomodoro. Antes de confirmar, use **Exportar** para guardar a versão atual. Revise o material antigo em ambiente privado e remova qualquer conteúdo sensível antes do envio.
- A migração v1 associa os dados à primeira área. A v2 conserva as áreas e sua ordem. Os IDs antigos são convertidos em UUIDs e as referências são reconstruídas. Metas concluídas e transferidas, prazos, prioridades, objetivos semanais, registros manuais, pausas e focos completos ou parciais permanecem nas respectivas semanas.
- A operação é transacional. Uma marca no banco impede repetir a migração local na mesma conta. A restauração explícita de JSON permanece disponível e substitui os dados em vez de duplicar registros. O painel relê o resultado antes de confirmar. Nenhuma chave antiga é apagada automaticamente.
- Confira as semanas antigas pelas setas, compare horas e metas e confira o resultado em outro dispositivo. Guarde o JSON da versão 3 em local privado. Ele inclui todas as abas e o cronômetro e exclui as credenciais de acesso.

## Uso diário

**Metas recorrentes** — execute o `supabase/schema.sql` atualizado no SQL Editor e recarregue o painel. Em **Nova meta → Repetição**, escolha todos os dias, dias úteis ou dias personalizados. A semana selecionada inteira entra no planejamento e a série continua automaticamente. Cada botão marca um dia e cada dia conta no progresso. Escolha o dia pelo nome no Pomodoro ou no registro manual. Editar ou mover afeta a série inteira. A opção de excluir permite encerrar a repetição preservando os dias anteriores, concluídos ou com tempo registrado.

- A primeira área é **Projeto 2031**, fixa e protegida contra exclusão. **5º BI AMV** e **Espiritual** começam vazias. Use **+** para criar uma área e o lápis na barra para editar nome, ícone, cor e posição. Excluir uma aba remove seus registros de todas as semanas, mediante confirmação. Em telas pequenas, deslize a barra. Pelo teclado use as setas, Home e End.
- A navegação semanal é comum às abas. Cada área mantém suas metas, horários, prazos, prioridades e histórico. O lápis em **Horas de estudo** altera o objetivo daquela semana, inicialmente 6 horas. Use **Registrar tempo** para lançamentos manuais. O contador de sessões abre o histórico.
- Clique no título para editar, na caixa para concluir ou reabrir e em **⋯ → Mover para outra aba** para levar a meta e seus registros à área de destino. **Transferir de semana** cria uma nova ocorrência sete dias adiante e preserva o tempo na semana de origem. **Transferir** faz isso com as pendências da aba atual.
- O Pomodoro é compartilhado pela conta. Trocar de aba durante o foco mantém o vínculo com a área e a semana de início. Um foco interrompido preserva as horas. Pausas não contam como estudo. Permita áudio e deixe o site aberto para ouvir o aviso.
- O ponto ao lado da engrenagem fica verde quando o Realtime está inscrito e âmbar ao salvar ou aguardar a conexão. Se houver edições simultâneas, o servidor aceita a primeira revisão válida. Confira os dados atualizados e repita a segunda edição se necessário. Sem internet, o painel bloqueia o acesso e não enfileira alterações.

## Estrutura e validação

Na publicação de uma nova versão, atualize em conjunto os parâmetros de versão dos cinco scripts locais em `index.html`. Se a página permanecer em “Conectando…”, confirme a conclusão do workflow do Pages e recarregue com Ctrl + F5. Não limpe o armazenamento do navegador antes de migrar os dados antigos. A versão 3.0.1 verifica as dependências antes de iniciar o Auth e oferece nova tentativa após 20 segundos.

| Objeto | Responsabilidade |
| --- | --- |
| `areas` | Identidade visual e ordem |
| `weekly_history` | Área, segunda-feira de referência e tempo planejado |
| `goals` | Metas, prazos e estados por semana |
| `pomodoro_sessions` | Focos, interrupções e pausas |
| `study_records` | Tempos lançados manualmente |
| `user_settings` | Preferências, cronômetro, revisão e confirmação da migração |

As funções SQL `p2031_read` e `p2031_write` usam as permissões do usuário autenticado. A leitura reconstitui o painel em uma única consulta. A gravação comum envia as linhas alteradas, aplica as exclusões e incrementa a revisão na mesma transação. O Realtime avisa os outros dispositivos, que consultam o estado confirmado. As horas e os percentuais são calculados a partir dos registros.

- Execute `node --test tests/model.test.js` com Node.js 22 ou superior para verificar migração, validação, áreas, tempo e transferências. Os testes de abertura simultânea, conflitos e reconexão do Realtime simulam as respostas do servidor. O site publicado não depende do Node.
- Em um projeto **de teste** com duas contas, execute [tests/rls.sql](tests/rls.sql) pelo SQL Editor após instalar o esquema. O teste simula as identidades, verifica acesso anônimo e cruzado e termina em `rollback`. Qualquer exceção inesperada exige investigação.
- No endereço publicado, entre em dois navegadores com a mesma conta. Crie uma área, edite uma meta, inicie o timer e mude a meta de área. Confira a atualização sem recarregar, a duração após recarregar e a exclusão após confirmação. Repita o acesso com uma segunda conta e verifique que o conteúdo privado da primeira não aparece.
- Teste a saída, a recuperação por e-mail real, o bloqueio sem rede, a importação de um arquivo de teste e uma exportação. Se a sincronização falhar, confira a publicação, a conexão WebSocket e o projeto indicado em `config.js`. Se o login funcionar e o painel não carregar, confira o SQL, as permissões e a Data API.

A fonte Inter é distribuída sob a [SIL Open Font License](assets/inter-licenca.txt).
