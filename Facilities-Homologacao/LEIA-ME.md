# Portal corporativo GPO em homologação

Abra **Abrir-Facilities.cmd** para consultar as demandas e registrar revisões locais. Para experimentar a visão de consulta abra **Abrir-Consulta.cmd**. O iniciador abre o navegador e prepara uma sessão local para o usuário do Windows. Use janelas de perfis de navegador diferentes para manter as duas sessões simultâneas.

## Histórico de Facilities · junho a dezembro de 2026

O piloto lê o arquivo de Controle de Demandas na pasta imediatamente acima, confere as abas mensais com o consolidado e registra cada ID de demanda uma vez. A lista oferece filtros por competência, cliente, unidade, situação, SLA e texto. **Todas as competências** agrega o histórico; a competência selecionada permanece ao navegar entre Demandas, Dashboard e Relatório avançado. Cada ficha permite conferir datas, valores, identificadores, histórico e a linha mensal de origem, se houver. O gestor pode testar mudanças na situação com uma observação. A ficha conserva a situação original e identifica autor e data das revisões. A lista e os indicadores refletem os filtros e as revisões locais.

| Competência | Total | Com origem mensal | Cadastro direto no consolidado |
| --- | ---: | ---: | ---: |
| Junho | 21 | 21 | 0 |
| Julho | 37 | 37 | 0 |
| Agosto | 27 | 27 | 0 |
| Setembro | 27 | 27 | 0 |
| Outubro | 16 | 16 | 0 |
| Novembro | 26 | 9 | 17 |
| Dezembro | 15 | 0 | 15 |
| **Total** | **169** | **137** | **32** |

A aba Demandas contém 169 IDs distintos. Há códigos Pavão e tickets repetidos na origem, que não são chaves de deduplicação; os registros permanecem separados por ID. Sete registros têm diferenças de dados em relação à aba mensal explicadas no histórico de atualizações. A carga usa o consolidado atualizado, conserva o conteúdo mensal bruto, registra a linha do consolidado e os nomes dos campos divergentes; rejeita diferenças de identidade ou sem registro de atualização. Datas sentinela de Excel (1899-12-30) e traços usados como ausência de custo são tratados como vazios apenas na comparação, sem alterar a fonte. Os cadastros diretos recebem chave técnica baseada em seu ID, não uma linha mensal fictícia. A competência deriva da aba de origem, não da data de abertura ou conclusão.

A cópia integral tem 139 concluídas, 19 pendentes, 10 canceladas e uma sem histórico. Os 21 registros de junho mantêm o hash, ID, vínculo e conteúdo anteriores (20 concluídas, uma cancelada). A carga é repetível, transacional no ambiente corporativo, rejeita remoções e modificações de registros já importados, e não recria carteiras. Alterações posteriores na planilha exigem nova conferência. Não é uma sincronização contínua com a planilha operacional; cadastro de novas demandas será uma etapa posterior.

### Acompanhamento de SLA e relatório avançado

Abra **Facilities > Dashboard** para acompanhar o prazo histórico de conclusão. As faixas são Bom (0–10 dias), Alerta (11–15), Perigoso (16–29) e Extremo (30 ou mais). O cálculo usa dias corridos entre `Abertura` e `Conclusão` registradas na origem, preservando a competência da aba mensal, inclusive quando a conclusão ocorreu em outro mês. Apenas demandas concluídas na origem e na situação revisada, com datas ISO válidas e em ordem, são aferidas. Cancelamentos, demandas reabertas e conclusões sem datas válidas não entram no percentual nem na média. Zero dias é válido. O painel representa o histórico importado, não a idade de demandas em andamento em tempo real.

Na cópia integral de junho, antes de revisões: 8 Bom (40% das 20 aferidas), 3 Alerta, 2 Perigoso e 7 Extremo; média de 19,25 dias. A conta corporativa enxerga apenas sua carteira ativa, portanto os números podem ser menores ou mudar após revisões. Os cards e barras de SLA abrem a lista de demandas já filtrada quando o usuário tem permissão para consultá-la. A ficha exibe a faixa e a duração. **Relatório avançado** consolida a classificação por cliente e situação e oferece CSV agregado da seleção, sem preços ou fichas individuais.

As funções `facilities_piloto.sla_dias` e `facilities_piloto.sla_faixa` centralizam os critérios no PostgreSQL/PGlite. Os testes conferem as fronteiras, datas inválidas, cancelamento, carteira, reabertura e totais de origem. A atualização é aditiva, sem alteração das planilhas, permissões ou revisões existentes. Reabra **Abrir-Corporativo.cmd** (Docker Desktop ativo), que reaplica o esquema de forma idempotente, e atualize a página. Sem essa reabertura, a interface mantém os indicadores anteriores e avisa que o SLA precisa de atualização.

## Clientes e unidades

Abra **Abrir-Facilities.cmd** e escolha **Clientes e unidades** no menu do gestor. Use a busca por rede, nome, CNPJ ou código. A opção **A conferir** reúne as sugestões. Selecione uma unidade, consulte **Ver origem** para comparar as abas e linhas e confirme o vínculo ou mantenha os registros separados. Para decidir depois, volte à lista. Em **Conferidos**, abra os detalhes para desfazer um vínculo ou reabrir a conferência.

O cadastro lê os nomes de toda a aba Demandas, das abas do Regulatório e dos clientes e ocorrências válidas do Painel de Higienização. No Regulatório a aba identifica a rede, exceto em Pontuais, onde cada linha indica o cliente. A leitura agrupa Smart Fit e SMART-FIT. As localizações de patrimônio ficam no Grupo Pavão & Oliveira. A unidade Pirelli Campinas vem da página de Banheiros. Uma mesma unidade física pode aparecer em várias fontes até que o gestor confirme o vínculo. **Ver demandas da unidade** abre a lista do piloto quando há uma demanda correspondente.

**Atualizar** consulta as decisões salvas no banco. A primeira abertura do cadastro a cada inicialização do servidor local relê os arquivos da pasta Novo Projeto. No modo corporativo, **Abrir-Corporativo.cmd** prepara o cadastro no Supabase de homologação. Cada usuário corporativo acessa somente os clientes de sua carteira e as funcionalidades autorizadas. As decisões de teste do piloto local e do corporativo ficam em bancos separados. A conferência registra a autoria, a data e a decisão no banco de homologação e mantém os arquivos de origem para consulta.

### Visão 360° do cliente

Em **Clientes e unidades**, clique em **Ver ficha**. Os quatro cards abrem o cadastro de unidades, o histórico de Facilities, os documentos regulatórios e as ocorrências de higienização. O seletor de unidade filtra todos os cards; a busca atua na área aberta e a lista é paginada. Em **Unidades**, é possível abrir a conferência das origens ou filtrar diretamente o cadastro selecionado. A contagem representa os cadastros agrupados pelos vínculos confirmados, não o total auditado de unidades físicas. Registros ainda não conferidos mantêm sua própria identificação.

A ficha reúne os 169 registros da aba Demandas, os 2.489 documentos inicialmente importados, as licenças cadastradas no portal e as faltas/substituições não excluídas. As demandas integradas exibem a situação revisada no piloto quando disponível e permitem abrir o módulo de Facilities já filtrado por competência e unidade. Os documentos exibem a situação operacional atual do banco; as ocorrências de Higienização ainda são retratos das planilhas de homologação. Datas e situações fornecidas não constituem uma verificação independente de vigência ou SLA. O cadastro de locais de patrimônio e da página Pirelli não importa itens, tarefas, anexos nem evidências nesta etapa.

A importação conserva a origem por aba e linha, não altera as planilhas e não sobrescreve revisões ou decisões. A ficha não carrega valores, nomes de prestadoras/responsáveis, observações privadas ou links de arquivos. Na visão corporativa a carteira vigente e as permissões de cada módulo determinam quais registros a ficha devolve; o banco valida a autorização a cada consulta, inclusive quando alguém tenta abrir diretamente a ficha de outra rede. O cadastro central associa os clientes existentes de Facilities à chave de origem e cria identidades de homologação para as demais redes do cadastro (sem conceder acesso automaticamente). As localizações internas de patrimônio ficam fora das carteiras.

Após atualizar o código, reabra **Abrir-Corporativo.cmd** para atualizar a estrutura e importar os dados no Supabase local. Em seguida, recarregue a página e abra a ficha de Campneus ou W1 Consultoria com o gestor. Não é necessário redefinir as senhas nem limpar o banco.

## Arquitetura modular e administração

### Painéis de Regulatório e Higienização

- **Regulatório → Carteiras e demandas:** visão de carteiras, indicadores de licenças, alertas de vencimento em até 30 dias, gráficos de status, tipo e responsável e tabela filtrável. Com `EDIT`, abra a carteira e use **Nova licença** ou **Editar**. É possível cadastrar licença para uma unidade regulatória existente, alterar documento, status, tipo, responsável, emissão e vencimento. A ficha apresenta o histórico com autor, data e alterações; a Visão 360º e os indicadores usam o registro atualizado.
- **Higienização:** Dashboard (prioridades, resumo por data e modo TV), Central de pendências por responsável, Faltas, Substituições, Clientes, Operadores e Relatórios avançados. Faltas abertas são agrupadas por unidade, contam desde 08h e desconsideram domingos. O histórico mensal consolida identificadores da mesma demanda.
- Os novos submódulos são recursos de consulta independentes. A migração inicial de permissões preserva o acesso dos perfis que já visualizavam Higienização; os bloqueios posteriores não são sobrescritos. Nenhuma carteira é ampliada automaticamente.
- O Regulatório usa a cópia local inicial como origem protegida e guarda cada revisão e licença nova em tabelas próprias, com UUID e versão. A reabertura não sobrescreve alterações; se uma linha regulatória original for removida, deslocada ou alterada na planilha, a importação é interrompida para conciliação, sem modificar o banco. A sincronização em tempo real com Apps Script, exclusão de licenças, valores, anexos, observações e PDF ainda não foram implementados. Higienização permanece em consulta.
- As permissões existentes de Regulatório permanecem como estavam; o administrador ativo pode editar e liberar `EDIT` individualmente. A autorização e a carteira são verificadas no servidor inclusive no histórico. A fonte de homologação não deve ser editada diretamente após a ativação da gestão operacional.
- Reabra **Abrir-Corporativo.cmd** para preparar os novos recursos e enriquecer a importação, mantendo as carteiras e as revisões existentes.

O portal possui menus expansíveis de Clientes, Facilities, Regulatório, Higienização e Administração. O catálogo de recursos em `corporativo/permissoes.sql` é a fonte de autorização do ambiente corporativo. A navegação é montada em `src/modulos.ts` e `src/main.tsx`; cada área está em um componente independente. Facilities tem a lista de demandas de junho a dezembro, dashboard e relatório consolidado por situação e cliente. Regulatório possui cadastro e edição de licenças; Higienização está em consulta às origens importadas. Módulos futuros não aparecem até que tenham funcionalidade e autorização implementadas.

Abra **Abrir-Corporativo.cmd** e escolha **3** para copiar a senha da conta `admin@facilities.invalid`. Entre no portal e abra **Administração > Usuários e acessos**. Administradores ativos têm acesso global automático a todas as carteiras, cadastros internos e recursos registrados, incluindo os novos: `EDIT` onde a edição está implementada e `VIEW` nos demais. Essa regra é aplicada no PostgreSQL sem gravar permissões ou vínculos de carteira individuais para administradores. Selecione uma conta existente no Supabase Auth, defina seu nome, estado ativo, matriz de recursos e carteira. O campo de módulo aplica o mesmo nível aos recursos daquele grupo; depois é possível ajustar cada recurso. Os modelos são atalhos que preenchem a configuração, não regras de herança. Escolha **Salvar acessos** para confirmar. A tela de auditoria exibe as últimas 100 alterações e o autor. A própria conta administrativa é protegida de alterações nesse painel; contas inativas não podem acessar os recursos.

- `EDIT`: leitura e as operações de edição implementadas (revisões de demandas, conferência de unidades e gestão de licenças); não inclui exclusão, aprovação ou administração de acessos.
- `VIEW`: somente leitura. Relatórios, dashboards e fontes ainda somente de consulta não aceitam `EDIT`.
- `BLOCKED`: nenhum acesso ao recurso; um submódulo bloqueado não aparece no menu e o banco nega sua API diretamente. Uma carteira vazia não libera nenhum cliente. Um perfil desativado perde acesso aos RPCs; os dados já recebidos no navegador são descartados quando a sessão é atualizada, ao retornar à aba ou em até 30 segundos com a aba ativa.

Os valores financeiros de Facilities têm permissão própria. O bloqueio remove valores estruturados, Target, linha mensal integral, histórico bruto e observações de revisão das respostas. Os campos de identificação e situação operacional autorizados continuam disponíveis; textos livres como o título do serviço não devem conter informações financeiras. Dashboard e relatório usam somente contagens agregadas, sem recuperar fichas. A Visão 360° inclui as áreas permitidas, respeitando a carteira.

O administrador gerencia contas já existentes no Supabase Auth; convites/criação de credenciais de colaboradores reais, recuperação de senhas e autenticação em produção ainda precisam de fluxo próprio no servidor. O iniciador provisiona exclusivamente as três contas fictícias de homologação, com senhas protegidas pelo Windows. Não há cadastro público e nenhuma chave administrativa é entregue ao navegador. O piloto embarcado (porta 5192) continua com seus dois perfis fixos de teste; a administração e a persistência de permissões pertencem ao ambiente corporativo (porta 5193).

### Cadastro de novos usuários (homologação)

Reabra **Abrir-Corporativo.cmd** com o Docker Desktop ativo e entre como administrador. Em **Administração > Usuários e acessos**, selecione **Novo usuário**, informe o nome e o identificador fictício (o domínio `@facilities.invalid` é fixo), selecione o nível de cada funcionalidade e a carteira. A configuração inicial é bloqueada. **Gerar convite** cria um link local, de uso único, válido por 24 horas. Copie-o e abra em uma janela anônima para testar mantendo a sessão administrativa. O convidado escolhe e confirma sua própria senha; depois entra com seu e-mail e senha. Nenhuma senha é exibida ao administrador. A conta não recebe permissões antes de concluir a ativação.

Na aba **Convites**, confira a situação e o histórico, reemita um link ou cancele o convite em aberto. Reemitir invalida o link anterior. Se a ativação for interrompida depois da criação da identidade, retome usando a mesma senha; nesse caso não é permitido cancelar nem habilitar manualmente a identidade incompleta. Se a reserva ficar bloqueada por uma falha de comunicação, aguarde cinco minutos e reemita. A ativação e a concessão de acessos ficam registradas na auditoria.

O servidor Node recebe a chave privilegiada do Supabase somente por stdin, no ambiente isolado. Guarda apenas o hash dos convites no PostgreSQL, não grava senhas e verifica a autorização das operações administrativas. O primeiro acesso deste piloto depende de um link manual local e não comprova a titularidade de e-mails reais. Não compartilhe contas fictícias com usuários reais. Na publicação será necessário substituir esse fluxo pela confirmação de e-mail corporativo, configurar entrega de mensagens, domínio HTTPS e revisar política de recuperação de conta. Nenhum e-mail é enviado nesta etapa.

## Ambiente

### Identidade visual compartilhada

O portal utiliza o mesmo Tailwind e o design system da aplicação **Controle de Higienização**. O arquivo `src/ui.css` preserva os componentes-base de `src/index.css` daquele projeto (paleta, superfícies, formulários, navegação, acessibilidade e animações), com `tailwind.config.js` compartilhando os mesmos tokens. `src/Interface.tsx` adapta a estrutura de navegação, cabeçalho e tela de entrada à identidade do Portal Corporativo. Os estilos específicos de Facilities, cadastro e administração ficam em `src/style.css`, `src/cadastro.css` e `src/portal.css`; novos módulos devem reaproveitar os componentes `ui-*`.

O menu lateral pode ser recolhido no desktop e aberto como um painel no celular. Tema claro/escuro e preferências de navegação são locais ao navegador. As animações respeitam a configuração de movimento reduzido do dispositivo. Todas as permissões continuam sendo verificadas no banco; o design não altera a lógica de autorização.

Os componentes de movimento ficam em `src/Motion.tsx` e `src/motion.css`: menus e grupos recolhíveis, janelas com saída animada, skeletons de carregamento e indicadores de processamento. Reutilize esses componentes nos novos módulos para manter a experiência consistente. O carregamento acompanha a requisição real, sem temporizadores artificiais para prolongar a espera; o conteúdo recolhido sai da navegação por teclado e as transições respeitam a preferência por movimento reduzido.

React, TypeScript, Vite e Tailwind usam as cores, o logotipo e a configuração visual do Controle de Higienização. O processo Node.js atende somente no endereço de loopback 127.0.0.1, porta 5192. O banco PostgreSQL embarcado (PGlite) e a chave local do iniciador ficam em `.local`. A planilha é aberta para leitura. O piloto aceita uma nova abertura da mesma origem e mantém as revisões anteriores. Mudanças na origem importada exigem nova conferência.

Os iniciadores locais usam os perfis de teste do computador. Quem tem acesso à pasta pode abrir o perfil gestor. O modo corporativo descrito abaixo usa outra base e identifica cada sessão pelo Supabase Auth.

## Manutenção

Com Node.js 22 ou superior e as dependências instaladas, use `npm run build` para recompilar e `npm test` para conferir a importação e as permissões em um banco descartável. Se necessário, `npm ci` reinstala as dependências listadas no projeto. Nenhuma credencial do ambiente principal é usada. Para encerrar um servidor iniciado em primeiro plano com `npm start`, use Ctrl+C.

## Login por carteira

Abra **Abrir-Corporativo.cmd** com o Docker Desktop em execução. Na primeira abertura, o iniciador usa a CLI do Controle de Higienização ou a CLI Supabase do PATH para preparar o projeto local `gpo-facilities-carteiras-hml`. Se precisar baixar imagens Docker, esta etapa requer internet. A interface abre em `http://127.0.0.1:5193` e a API usa a porta 16521. As portas são as do ambiente de homologação. O instalador verifica a rede, o projeto e o contêiner de destino antes da carga.

| Conta de teste | Carteira inicial | Permissão | Junho | Todas as competências |
| --- | --- | --- | ---: | ---: |
| gestor@facilities.invalid | W1 Consultoria e Campneus | Consultar e registrar revisões | 8 | 91 |
| consulta@facilities.invalid | Smart-Fit | Consultar | 6 | 34 |
| admin@facilities.invalid | Todos os clientes ativos | Acesso global, incluindo administração | 21 | 169 |

O iniciador oferece copiar a senha da conta escolhida para a área de transferência. As credenciais são aleatórias e ficam protegidas pelo Windows para o usuário que as criou. Ao entrar, confira o nome do perfil e o total visível. Abra uma demanda da carteira e confira a situação. Em uma revisão do gestor, a autoria fica ligada ao ID do usuário autenticado. Ao finalizar, saia pelo botão **Sair**.

Cada usuário do Windows tem sua própria cópia criptografada na pasta local do piloto. O iniciador aproveita as credenciais antigas que conseguir abrir. Se uma conta de teste já existir com outra senha, o terminal pede confirmação antes de substituí-la. Digite **S** para definir a nova senha daquela conta ou pressione **Enter** para cancelar. A conta mantém o mesmo identificador, a carteira e o histórico de revisões.

Para alterar a carteira ou os módulos de uma conta de teste, utilize **Administração > Usuários e acessos**, com a conta de administrador. O antigo **Gerenciar-Carteiras.cmd** direciona para esse mesmo fluxo. A aplicação verifica a carteira e o nível de acesso em cada consulta ou revisão. Reabrir o iniciador preserva as escolhas, as identidades e as revisões. A migração aplica os acessos anteriores de gestor/consulta uma única vez.

O banco corporativo de teste recebe as 169 demandas da planilha por meio do cadastro central, respeitando as identidades e carteiras existentes. As revisões anteriores feitas pelo usuário do Windows continuam no piloto da porta 5192. As redes desta base recebem IDs exclusivos da homologação. Associar esses registros aos clientes e lojas oficiais, provisionar contas reais, preparar backup e publicar no Vercel/Supabase Cloud são decisões posteriores. A carga destina-se exclusivamente ao projeto isolado. Os totais da tabela pressupõem as carteiras iniciais; o administrador pode tê-las alterado.

Se o Docker estiver indisponível, o iniciador informa o motivo e pode ser aberto novamente depois que o serviço iniciar. Cada abertura ver