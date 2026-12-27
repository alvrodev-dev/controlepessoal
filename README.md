# Projeto 2031

Painel semanal em HTML, CSS e JavaScript puro. Abra `index.html` em um navegador atual. A fonte, os ícones e o alerta sonoro estão incluídos. Não há instalação, backend ou etapa de compilação.

## Como usar

- A primeira abertura mostra **21 a 27 de dezembro de 2026**, com oito metas pendentes e 6 horas planejadas. As setas percorrem as semanas de segunda a domingo. **Hoje** volta à semana atual.
- Clique no título de uma meta para editar e na caixa à esquerda para concluir ou reabrir. As prioridades e estimativas iniciais são sugestões. O prazo mais próximo vem primeiro, com desempate por prioridade.
- **Transferir** leva as pendências para a próxima semana após confirmação. As datas avançam sete dias. A semana de origem mantém o registro e as horas já estudadas. Para transferir ou excluir uma única meta, use **⋯**.
- Em **Horas de estudo**, use o lápis para ajustar a meta da semana e **Registrar tempo** para incluir estudos anteriores. Clique no número de sessões para ver os registros ou excluir um lançamento manual.
- Use o botão de reprodução da meta ou selecione uma meta no Pomodoro. O ciclo padrão tem 25 minutos de foco e pausas de 5 minutos, com uma pausa de 15 minutos a cada quatro focos completos. Inicie cada etapa quando quiser.
- O foco conta para a semana selecionada ao iniciar. Uma interrupção preserva o tempo de estudo. Pausas não somam horas. A contagem usa horários salvos e se recupera ao reabrir a página. Para ouvir o aviso, mantenha a aba aberta e permita áudio no navegador.

## Backup e publicação

Os dados ficam no LocalStorage do navegador, separados por endereço e perfil. Na engrenagem, use **Exportar** para guardar um JSON antes de limpar os dados ou mudar de dispositivo. **Importar** valida o arquivo e pede confirmação antes de substituir os dados locais.

Para publicar no GitHub Pages, envie `index.html`, `style.css`, `model.js`, `app.js` e a pasta `assets/` para a raiz do repositório. Em **Settings → Pages**, selecione a publicação pela branch desejada e a pasta `/ (root)`. Os caminhos são relativos e funcionam em uma subpasta. Para levar o histórico local ao site publicado, exporte e importe o backup. Guarde o JSON fora do repositório.

A fonte Inter é distribuída sob a [SIL Open Font License](assets/inter-licenca.txt).
