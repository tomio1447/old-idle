# Patch Notes

Histórico de alterações do jogo, mais recentes primeiro.

---

## Correções

- **Ícones das exercise weapons davam 404**: `trainingPlanIcon` montava a URL com sufixo `.png` fixo — os assets viraram `.gif` animados e a referência dinâmica ficou pra trás (exercise-sword, lasting-bow etc. quebravam no painel de treino). Função agora gera `.gif`.
- **Echo Raid nunca disparava nas hunts BLOOD ROTTEN**: a elegibilidade aceitava só mobs **1–4★** do bestiário — e todas as hunts BLOOD ROTTEN (Darklight Core, Putrefactory, Jade Roots, Gloom Pillars) usam mobs **5★**, então nenhum kill contava para o roll de portal (zero raids em horas de hunt). Elegibilidade estendida para **1–5★** no servidor (`echoEligibleAuth`) e no cliente (`echoRaidEligibleMob`) — a tabela de charm já previa 5★ (30 pts) para a recompensa do warden. Cobertura nova no `test_echo_kill_threshold` (5★ elegível / mob sem bestiário inelegível).
- **Exercise weapons voltam a ser GIFs animados**: as sprites das 3 modalidades (training azul / durable verde / lasting vermelho) agora são GIFs com as **fases oficiais da animação** extraídas do `appearances.dat` (5 fases × 100ms = loop 500ms; wraps 6 fases — agora sprites oficiais 50293/94/95 em vez da versão tingida). `tools/render_exercise_icons.py` renderiza por `phase` e salva `.gif`; referências `.png`→`.gif` em training/training-ui/daily-reward/guild-hall-world/render/active-boosts; ASSET_VERSION 78.
- **Guild Hall: casa inteira mobiliável (spawn/entrada incluso)**: spawn, saída e serviços deixaram de ser células protegidas — móveis podem cobrir a célula onde o personagem nasce. O acesso essencial agora usa `pickEntry` (spawn livre ou a 1ª adjacente livre, prioridade sul→norte→oeste→leste) e saída/serviços contam como alcançados na célula **ou** por adjacente (uso por alcance). Só continua inválido selar a entrada por completo (spawn + todas as adjacentes bloqueadas). `enter`/`reconcile` da instância posicionam o personagem na adjacente quando o spawn está ocupado; fantasma e motivos do clique espelham a nova regra; snapshot passa a expor `exit`/`services`.
- **Fix: Primal Bag podia ser aberta infinitas vezes (dupe)**: no caminho offline (`/api/pouch/open-primal-bag`), o servidor consumia a bag da **mochila** e persistia — mas a resposta não devolvia `bag`, então o `G.p` local mantinha a bag e o auto-save a regravava no save, restaurando o item (grant repetido). Resposta agora inclui `bag` e o cliente aplica em `G.p.bag` (`ui.js` + `account-client.js`). Teste `test_gnomprona` destravado (stub `fmtFull` latente no harness).
- **Botão GUILD HALL entra direto na instância**: o botão do topo agora chama `openGuildHallWorld()` (enter na instância embutida) em vez de abrir a aba Hall do modal da guild — o painel de aquisição/modelos continua acessível pela aba Hall do modal.
- **Guild Hall: clique em SQM inválido explica o motivo**: ao clicar numa célula que o fantasma já marca vermelha, o status diz a causa exata — "SQM ocupado por Bath Tub", "SQM protegido (entrada/serviço)", "fora da área decorável" ou "bloquearia o acesso" — em vez de enviar ao servidor e voltar com a mensagem genérica.
- **Guild Hall: fantasma de posicionamento prevê o "acesso essencial"**: o preview no mapa agora espelha a validação de acessibilidade do servidor (BFS spawn → saída/serviços/dummies sobre células bloqueantes) — células que selariam o caminho ficam **vermelhas antes do clique**, em vez de rejeitar com "Posição inválida ou acesso essencial bloqueado" só depois.
- **Guild Hall: carpets em packs de 5 por 100 TC + visão sem corte**: carpets e pisos (35 itens dobráveis) agora são vendidos em **pacotes de 5 unidades por 100 TC** — o stepper conta pacotes e o botão mostra as unidades totais ("Comprar ×10"). E a instância embutida da guild **não corta mais SQM de visão**: a barra superior fica acima do mapa e a tela de jogo mantém a altura original, empurrando o conteúdo para baixo (~70px) em vez de sobrepor o mapa.
- **Guild Hall: itens do Armazém empilham e posicionamento encadeia**: móveis iguais (ex.: 24 carpets) agora aparecem como **uma linha com ×N** na aba Armazém — guardados agrupados por item, posicionados também ("No mapa ×N"). E ao posicionar uma unidade de um item que ainda tem mais no armazém, **a próxima unidade já vem selecionada** — é só clicar no mapa de novo, sem voltar à lista (o painel indica quantas restam; "Cancelar seleção" interrompe a sequência). Ideal para cobrir o chão com carpetes.
- **Servidor não trava mais ao popular a Inquisition**: o pathfinding A* dos monstros podia expandir até `largura×altura` nós (~40 mil na grade 159×257 da quest) com busca linear na fila — monstros da Crystals Cave mirando jogadores na Demon Forge (áreas ligadas só por teleporte, que monstro não usa) inundavam o componente inteiro a cada reavaliação de alvo, e um único passo de simulação congelava o servidor por minutos. Agora a engine pré-computa os **componentes conexos** do mapa estático e responde "sem rota" em O(1) quando origem e destino estão em componentes diferentes, e a fila do A* virou heap binário (sem custo quadrático).
- **Coleta por estágio na outfit Demonhunter**: cada card da trilha (Outfit / + Addon 1 / + Addon 2) na aba Recompensas agora tem seu próprio botão **COLETAR** — libera quando a conta detém o acesso do degrau (Ungrezz → base, Ushuriel → addon 1, finalizar → addon 2) e serve para chars que não estavam na sala no kill automático. O botão **RESGATAR** dos itens desceu para o fim do grid, ao lado do último item.
- **Exercise Weapons agora são permanentes**: as armas de treino viraram **desbloqueio por skill** — sem consumo de cargas por golpe (a contagem que aparecia "decaindo" nos outros personagens era o dreno compartilhado; não existe mais). A tier de 10kk virou a **Durable Exercise Weapon** (125%) e a **Lasting Exercise Weapon** (150 TC, 150%) continua top — compradas uma vez, valem para sempre naquela skill para toda a conta. Sprites novas **oficiais do client 15.x**: Training = versão clássica, Durable = **brilho verde**, Lasting = **brilho vermelho** (wraps do monk tingidos no mesmo padrão, não existe sprite oficial). Quem já tinha cargas restantes mantém a modalidade desbloqueada (migração automática). Tutorial agora desbloqueia a Durable em todas as skills (o grant antigo de 1500 cargas nem chegava a aplicar — o campo era descartado na leitura).
- **Aba Refill com ícone**: a aba Refill do Helper ganhou o ícone da Diamond Arrow, no padrão das outras abas.
- **Modal da Inquisition agora tem abas**: **Informações** (descrição, telemetria em pills e o log de **Missões** — o OK acende sozinho ao concluir cada etapa: Ungrezz → Demon Forge, Ushuriel → Addon 1/Crystals Cave, finalizar → Addon 2 + itens), **Tronos** (o atalho para entrar nos tronos), **Recompensas** (progressão da outfit + grid de itens — mostra um **"!"** na aba enquanto houver item resgatável) e **Bosses** (teleporte direto para Ushuriel/Ungrezz, desbloqueia ao finalizar a quest).
- **Modal da Inquisition com cara de cliente clássico**: título e tag `Level 100+` em âmbar no cabeçalho (o `← Voltar` subiu para lá), telemetria da quest em pills (jogadores dentro, respawn 45s, morte=expulso, gate de acesso), tronos com estado visual claro — borda verde para liberado, vermelha para bloqueado por requisito, opaco para "Em breve" — e a escolha de recompensas agora é **inline no grid**: clique nos itens para marcar/desmarcar, contador `Selecionados: n/4` e botão estilo cliente (`RESGATAR`) que acende quando há seleção.
- **Auto hunt ganha preview do monstro**: o seletor de hunt do Auto hunt (VIP) agora mostra ao lado uma **sprite animada** de um monstro da hunt escolhida — usa o idle real quando a criatura tem (mesma regra do bestiário) e o ciclo de caminhada como fallback, então sempre anima.
- **Crystals Cave povoada**: a caverna da Inquisition (acesso via Ushuriel) agora tem respawn ativo — **30 vagas em 15 áreas** com **Crystal Spiders, Spectres, Ice Golems e Hands of Cursed Fate raros**. As áreas de spawn são lidas direto do `spawn.xml` do mapa no editor — repintou, regenerou, jogou.
- **Paredes de caverna da Inquisition voltam a encaixar**: as peças de borda de muro de caverna (border items 5630–5653) estavam montadas sobre piso de pedra (410/7353) — o chão aparecia entre as rochas e a parede parecia quebrada. Em mapas reais essas peças ficam sobre fill de montanha/terra ou void. Agora o loader de OTBM injeta o fill de montanha (4427) sob os caps que caíram sobre piso caminhável — as faixas de muro renderizam contínuas, como na sala real do Ungrezz na Hero Cave.
- **Spellweaver's Robe — valor de venda corrigido**: o item dropado pelo Roost Graveborn usava o slug legado `spellweavers-robe`, que não tinha `sell`/`npcSell` no catálogo e vendia por 0 gp. Agora ambos os slugs do robe vendem por **12.000 gp** (valor oficial — Lailene, Edron), no cliente e no servidor.

---

## The Inquisition Quest — primeira world quest compartilhada (100+)

- **Mundo persistente e compartilhado**: a Inquisition é uma única instância global ativa o tempo todo — todas as contas jogam no mesmo mapa, ao mesmo tempo, cada uma com até **4 chars**. Não é lobby: quem entra cai no mesmo mundo dos outros jogadores.
- **7 tronos** no hub da quest (WORLD QUESTS): Demon Forge e Crystals Cave já abrem; os demais chegam nas próximas etapas. Cada trono leva a paths — **salas isoladas ligadas por teleportes** no estilo do Tibia original.
- **Gate de acesso**: para entrar é preciso derrotar o novo boss **Ungrezz** (BOSSES 1–250, sala própria, sem cooldown). O abate concede a **outfit Demonhunter + addon 1** e o acesso ao trono **Demon Forge**.
- **Respawn por área, 45s fixos**: cada sala mantém seus monstros vivos em vagas que repõem individualmente — Hellfire Fighters, Fire Devils, Fire e Massive Fire Elementals (Demon Forge/paths de fogo) e Behemoths, Gargoyles e Juggernauts raros (path 3).
- **Ushuriel, o primeiro bossfight**: ao cair, ele concede acesso à **Crystals Cave** a quem está na sala, o corpo vira um **teleporte por 120s** para a caverna e depois ele resurge — a instância nunca termina.
- **Morte expulsa da quest**: char a 0 hp sai do mundo e volta ao templo (o progresso é salvo); exp e loot são sempre **escopados por conta** — a matança do vizinho não vaza para o seu lado.
- Extra: a lista de quests agora ordena sempre por nível crescente em cada seção.

---

## Behemoth Quest — nova party quest 80+

- Nova quest no modal **PARTY QUESTS** (até 4 jogadores, 4 chars por conta, uma vez por personagem): **Behemoth Quest**, nível **80+**, arena própria de 27×26 (mapa OTBM novo).
- **5 waves de composição fixa** — sem boss, a quest completa ao limpar a última:
  1. 2 Dragon + 2 Fire Elemental + 1 Behemoth
  2. 4 Fire Elemental + 1 Dragon + 1 Behemoth
  3. 2 Dragon + 2 Behemoth
  4. 2 Dragon + 2 Fire Elemental + 2 Behemoth
  5. 4 Dragon + 4 Fire Elemental + 4 Behemoth
- **10 segundos** de preparo antes da wave 1 (banner "Sobreviva a 5 waves."), igual à Demon Helmet.
- Recompensa automática por conta viva — sem escolha: **4× Demon Shield + 4× Golden Armor + 4× Guardian Halberd + 4× Platinum Amulet** no **Reward Chest** + **5.000 gold** no ouro da conta.

---

## Paladino — segundo slot de arma (Arco × Besta por nº de alvos)

- Paladin/Royal Paladin ganhou um **segundo slot de arma**, empilhado embaixo do primeiro no inventário: dá pra equipar **arco e crossbow ao mesmo tempo**. Só aceita arma de distância; a reserva não soma atributos — só a arma "na mão" bate.
- Nova seção no **HELPER → ATAQUE** (só paladino): **"Use crossbow com: N alvo(s)"** e **"Use bow com: M alvo(s)"** — dois scrollbars de 1 a 8.
- **Sem troca manual**: a cada golpe a arma na mão é a do tipo com o **maior limite que a quantidade de alvos alcança**. Ex.: crossbow 1 / bow 2 → 1 alvo atira de crossbow (bolt), 2+ atira de bow (arrow). Empate de limite mantém a arma atual; mão vazia promove a reserva; arma não-distance na mão (spear/melee) é respeitada — a regra só decide entre arco e besta.
- A munição acompanha a arma: ao trocar, volta automaticamente a **última arrow/bolt que você usou** (a memória por tipo do refill). Imbuements, proficiência e forja seguem a arma na mão; o peso da reserva conta na CAP.
- Funciona **online e offline**: a autoridade do servidor aplica a mesma regra no step de combate — a arma vista/danificada é sempre `equip.weapon`, a reserva fica em `equip.weapon2`.

---

## Exercise Weapons — cargas compartilhadas pela conta, por skill

- As cargas de Exercise/Lasting Exercise Weapon formam um **pool da conta por skill** (`shared_inventory.exercisePool[skill]`): cargas coletadas ou compradas por um personagem ficam disponíveis para **todos os chars** da conta — colete com o knight, treine com o druid.
- **Separação por skill**: 5.000 cargas em sword só drenam enquanto alguém treina sword — quem treina distância drena `pool.dist`, não `pool.sword`. A arma coletada define o bucket (coletar a rod credita `pool.magic`; comprar um pacote credita o bucket da skill configurada no char).
- O consumo é **merge por delta** (mesmo modelo dos Charms): cada char debita do pool só o que ele próprio gastou no treino — treinos simultâneos de chars diferentes não roubam a carga um do outro nem duplicam saldo.
- Migração automática: no primeiro save/login após o patch, o pool flat anterior vira um bucket **`_legacy` usável por qualquer skill** (drenado depois do bucket da própria skill) — **nenhuma carga é perdida**; contas nunca migradas semeiam `pool[skill]` somando as cargas originais por skill de cada char.
- **1 tipo de treino por personagem** mantido: skill, arma e plano ativo continuam individuais de cada char; só o saldo de cargas é compartilhado.
- O modal de treino mostra o saldo do bucket da skill selecionada (badge de lasting por skill na grade), com a nota "cargas compartilhadas pela conta"; a recompensa diária e os planos comprados na Store creditam o pool da conta.

---

## Quests — destino da recompensa, status no detalhe e progresso por personagem

- O toast de recompensa das quests agora diz **para onde os itens foram**: "Recompensa entregue no **Reward Chest**: …!" — e o "!" do botão de reward na topbar atualiza na hora (antes o toast só listava os itens, sem destino).
- **Fundo do modal da quest por conclusão** (personagem ativo): **verde** se já concluída, **vermelho** se não. A linha de resumo também ganhou **"Status: ✓ Concluída / ✗ Não concluída"**.
- Nova seção **RECOMPENSA POR PERSONAGEM** no detalhe: lista cada char da conta com **✓ Recompensa coletada**, **◐ Recompensa pendente — falta escolher** (quests de escolha) ou **— Recompensa a coletar**, com contador `X/Y coletadas`. Cobre o modelo "1 reward por personagem" (tipo Soulwar/Annihilator, que completa com os 4 chars da conta).
- Seção de rewards: quests de recompensa **fixa** (Demon Helmet, Hat of the Mad) agora mostram "**todos os itens → Reward Chest**" em vez de "escolha 1 item", e os cards agregam a quantidade (ex.: `Demon Helmet ×4`).

---

## Demon Helmet Quest — preparo antes da wave 1

- Ao entrar na sala, um banner no topo da tela mostra **"Sobreviva a 5 waves."** e o contador **"Wave 1 nasce em Ns"** — a primeira wave agora só nasce depois de **10 segundos** de preparo (antes era imediata).

---

## Guild Hall — indicador "!" nas mobílias de ação

- Passar o mouse sobre a **Reward Shrine** ou a **Imbuing/Gilded Imbuing Shrine** posicionada mostra o balão **"!"** no cursor — o mesmo indicador que o dummy de treino (Ferumbras) já tinha, para sinalizar que o móvel tem ação ao clique.

---

## Recompensa diária — arma de treino livre para qualquer vocação

- Nos dias de **Exercise Weapon** (domingo e quinta), a escolha da arma ficou **livre**: qualquer uma das 8 armas de treino pode ser coletada por qualquer vocação — sem trava, sem visual de "bloqueado".
- Os cards fora da vocação agora mostram a **perícia que a arma treina** (ex.: Magic Level, Distance) — a marca "sua vocação" virou só uma dica.
- O select de arma das **Reward Shrines da Guild Hall** também lista as 8 armas (antes só as da vocação do personagem) — a da vocação vem pré-selecionada.
- Serve para coletar armas de outra perícia quando o foco é outro (ex.: pegar arma de Magic Level para upar ML).

---

## Guild Hall — Imbuing Shrine: imbuir com +12h de duração

- **Imbuing Shrine** e **Gilded Imbuing Shrine** agora são funcionais: posicionadas dentro da casa (Store da Guild Hall, categoria Upgrades), abrem o **Imbuement** com bônus — qualquer imbuement aplicado por elas dura **+12h** (20h → **32h** por aplicação, por ouro/materiais ou por Tibia Coins).
- **Como usar**: entre na GH, caminhe até ao lado da shrine (alcance de até 2 SQM) e clique nela — abre o menu **Imbuir**; o modal mostra "até 32h em combate · shrine +12h" enquanto o bônus está ativo.
- O bônus vale só para aplicações feitas com o modal aberto pela shrine — imbuir pelo botão da cidade segue com a duração normal de 20h.
- O teto de duração aceito pelo servidor subiu para 36h (era 24h) para comportar o bônus — o resto continua decaindo apenas em combate, como antes.

---

## Guild Hall — Reward Shrine: coleta extra da recompensa diária

- **Daily Reward Shrine** e **Shiny Daily Reward Shrine** agora são funcionais: posicionadas dentro da casa (Store da Guild Hall, categoria Upgrades, 100 TC cada), concedem **+1 coleta extra da recompensa diária** por server save cada uma — guild com os dois itens coleta o bônus do dia até 3× por conta (1× normal + 1× por shrine).
- **Como usar**: entre na GH, caminhe até ao lado da shrine (alcance de até 2 SQM) e clique nela — abre o menu **Coletar Recompensa** com o status (Disponível / Tempo restante até o próximo server save). Nos dias de Exercise Weapon, a arma sugerida é a da vocação do personagem.
- A coleta extra é independente do Reward Shrine da cidade: os marcadores são próprios por tipo de shrine e não acumulam — sem coletar, o próximo server save substitui.
- Vale para qualquer membro da guild dentro da hall; a recompensa segue as regras do dia (cargas no personagem que coletou, wildcards e boosts na conta).

---

## Nova party quest 100+: Demon Helmet Quest

- **Demon Helmet Quest** entra na seção PARTY QUESTS (level 100+): entre no poço dos demônios com até **4 jogadores** e sobreviva às 5 waves.
- **Waves**: 1) 2 Banshee + 2 Demon · 2) 4 Banshee + 2 Demon · 3) 4 Demon · 4) 4 Demon + 2 Banshee · 5) 4 Demon + 4 Banshee. Sem boss — a quest completa quando a última wave é limpa.
- **Recompensa por conta viva**: 4× Demon Helmet + 4× Demon Shield + 4× Giant Sword + 4× Steel Boots direto no Reward Chest (uma vez por personagem).
- Mapa novo `dh_quest.otbm` 36×29 (players spawn num 3×3 em volta do portal; os monstros nascem na arena dos pilares).

---

## Guild Halls — stack de personagens no mesmo SQM

- **Stack permitido**: pisar num SQM já ocupado por outro personagem funciona — a célula continua andável para quem chega depois (o servidor já não bloqueava por ocupação; agora a renderização resolve o empilhamento).
- **Outfit de quem estava primeiro**: dentro da mesma célula, o personagem que chegou primeiro desenha por cima — o sprite visível é sempre o do ocupante mais antigo do SQM.
- **Nomes alinhados em pilha**: os nomes não se sobrepõem mais — quem já estava no SQM fica com o nome na linha mais baixa e cada personagem que chega depois aparece com o nome uma linha acima.
- Vale para clique no chão e WASD/setas; serve para evitar bloqueio de locomoção dentro da GH com muitos jogadores.

---

## Bestiário e Bosstiário — fichas no padrão Tibia

- **Ficha em 3 faixas**: as telas de detalhe de monstro E de boss na Cyclopedia ganharam o layout oficial — topbar com ← Voltar + nome do monstro em dourado + status à direita (Completo em verde · N mortes), bloco superior em 3 colunas e grade de loot embaixo.
- **Coluna 1**: sprite em moldura grande, classe + charm points + dificuldade (estrelas → Fácil/Médio/Difícil/Muito difícil) e as 6 stats (Vida, Experiência, Dano base, Armadura, Velocidade, Foge com).
- **Coluna 2**: barras de progresso dos 3 estágios (verde quando completos) + nota de kills/revelação + bloco Locais.
- **Coluna 3**: as 7 resistências (Físico→Morte) coloridas por fraqueza/resistência.
- **Loot**: linhas limpas com ícone, nome e `chance% • até N` alinhados à direita. Todos os gates de revelação por estágio mantidos (??? até matar o suficiente).
- **Bosstiário**: mesma estrutura — sprite em moldura + categoria (Bane/Archfoe/Nemesis, na cor dela, com pts/abate), stats + Elemento, barra de progresso única na cor da categoria (verde ao completar) com `N / alvo abates`, Locais quando a ficha tem, e tooltips de drop mantidos.

---

## Guild Halls — portas clicáveis, área de decoração limitada e mapa corrigido

- **Portas Abrir/Fechar**: as portas da hall ganharam menu de contexto ao clicar ("Abrir"/"Fechar"). O estado é da instância — todos os membros online veem a mesma porta — e volta ao padrão do mapa quando a hall esvazia. Porta fechada bloqueia passagem de verdade (BFS e movimento validados no servidor); quem estiver parado no vão quando ela fecha volta ao spawn. Alcance exigido: até 2 SQM.
- **Área de decoração por casa**: o limite de SQM onde é permitido posicionar móveis agora vem do mapa — Carlin usa a faixa `{1020,1024}–{1026,1034}` (interior), e Darashia/Yalahar usam os próprios tiles marcados como casa no RME (nós HOUSETILE). Quintal, jardim e lagoa continuam caminháveis mas não recebem decoração. Vãos de porta nunca aceitam móveis.
- **Mapa Carlin corrigido**: bordas de transição quebradas foram completadas no arquivo OTBM (campo de terra a oeste, margem leste do jardim, base da torre) seguindo a convenção de franjas do próprio mapa — +13 células com os itens corretos.
- **Mapa Yalahar (Large) atualizado**: novo visual publicado — mansão completa com quintal/jardim/calçada, 32×31 → 47×42 SQMs (bounds 1007,1012). A área de decoração segue os 382 tiles marcados como casa no RME (houseId 3218) — cobre exatamente o interior irregular da mansão, sem retângulo: salas decoráveis (189 SQMs), pátio central e quintal apenas caminháveis. 3 portas operáveis: entrada oeste (1668→1670, inicia fechada) e os dois acessos internos (5514→5515, iniciam abertas).
- **Água com timing real**: todos os ids animados do mapa (água 4597–4602, bordas 4637–4640 e demais grounds animados) agora usam patterns com as durações reais do client (500ms/frame) — antes uns SQMs animavam ~4× mais rápido e outros ficavam estáticos. `import_otbm_sprites.py` passou a gerar pattern também para grounds animados 1×1.
- **Movimento contínuo por tecla**: segurar WASD/setas anda sem parar, igual às hunts — o estado real das teclas é rastreado (não depende de auto-repeat do SO), a última direção pressionada manda, e cada passo confirmado dispara o próximo na cadência do servidor. Apertar uma tecla cancela o caminho de clique; soltar para; perder o foco da janela zera as teclas.
- **Zoom do mapa da hall**: campo de visão ampliado de 17 para 21 SQMs com tile inteiro (pixel-perfect, sem costuras de arredondamento).
- Leitor OTBM passa a capturar `houseId` dos nós HOUSETILE; builder de templates gera `doors`/`houseRange`/`decorable` automáticos e calcula o walkable com as portas abertas (o quintal conta como área caminhável, como numa house real).
- Fetch do mapa no cliente faz cache-bust pelo sha256 do template — edições no .otbm propagam sem bump manual de versão.
- **Umbral Creation (Roshamuul Forge) reformulado**: modal sem a textura diagonal do shell genérico (fundo plano escuro), header neutro, citação do NPC em caixa roxa "umbral", abas em pills com estado ativo roxo, regra de cada etapa em banner próprio e receitas em grid de colunas fixas — ingrediente base + Cluster com badge de quantidade (esmaece quando falta na bag) = item resultante com ícone **e nome** + botão Craft alinhado à direita.
- Testes: `test_guild_hall_maps` cobre portas/houseRange/decorable (a checagem de byte-equal contra beta-maps foi removida — a fonte RME é maior que o corte publicado por design); `test_guild_hall_live` cobre abrir/fechar, alcance, bloqueio de movimento, reposicionamento e isolamento por guild.

---

## Guild Halls — decoração viva, Store integrada e treino reformulado

- **Fluxo Store → Depot → Hall completo**: nova aba Mobílias na Store (369 itens com busca, filtro por categoria, sprite e preço). A compra debita TC e cai em **Store Purchases** no depot da conta — nunca na mochila. De lá, "Depositar na guild" envia ao Guild Depot (agora exclusivo para mobílias) e o item vira móvel guardado na hall, persistido e publicado para os membros. Depósito funciona fora da sessão da hall.
- **Stepper de quantidade** na Guild Store: −/+1 por item, até 100 por compra, com confirmação mostrando o total de TC e Guild Points.
- **Carpets "Abrir aqui"**: 35 carpetes enrolados abrem no lugar pelo menu de contexto e viram cobertura de piso — outros móveis podem ser posicionados por cima. "Recolher" devolve ao estado enrolado e é bloqueado se houver móvel em cima. Carpet aberto não move nem gira, como no Tibia.
- **Móveis animados**: 49 ofertas (lâmpadas, pets, fornos, fish tank, shrines...) ganharam playback com frames e durações reais do client — todas as instâncias do mesmo item animam juntas, sincronizadas.
- **Armazém** marca itens "Já posicionado" e indica quando um carpet está aberto no mapa.
- **Treino no dummy reformulado**: clique no dummy abre o menu com roster e "Iniciar Treino (N% eficácia)". Se o personagem estiver longe, ele caminha até uma célula vizinha livre antes de treinar. Sem modal intermediário — cada marcado usa sua skill, modalidade e cargas já configuradas na training room. Treino indisponível no modo decoração.
- **Painel TREINO dentro da hall**: durante o treino no dummy, o painel de treino aparece sobre o mapa com nome, skill, plano, cargas e ETA de cada personagem — atualizado a cada confirmação do servidor.
- **Animação de treino**: o dummy recebe efeito de impacto a cada golpe, sincronizado com o relógio de treino de cada personagem.
- **Bônus do dummy**: +15% fixo por treinar num dummy da Store + 2pp por dummy adquirido (posicionado ou guardado). Um dummy = 117%/142%/167% de eficácia conforme a arma; dois = 119%/144%/169%. O botão e o status mostram a eficácia total.
- Erros live da hall (limite de passos, ações inválidas) exibem mensagens amigáveis em vez de códigos.
- Ícones de moeda reais (gold coin / Tibia Coin) no lugar de emojis no cabeçalho da guild, Market e painel Admin.
- Testes: mesma suíte + cobertura de unfold/fold, eficácia total e fallback de depósito sem sessão.

---

## Guild Halls — economia customizada dos móveis

- Catálogo v2: todas as decorações publicadas custam 100 TC e Demon/Ferumbras/Monk Exercise Dummy custam 300 TC.
- Cada dummy adquirido pela guild soma +2 pontos percentuais de eficácia no treino, incluindo dummies posicionados e guardados no armazém.
- O bônus continua calculado e validado no servidor: um dummy dá 102%/127%/152%, dois dummies 104%/129%/154%, e assim por diante. O cliente nunca informa o multiplicador.
- Frações de tries são preservadas durante treinos com dummy para que o bônus de 2% também produza progresso real em skills físicas e shielding.
- Ampliações definidas: Carlin → Darashia por 1.000 TC e Darashia → Yalahar por 1.500 TC, com cotação de preço validada no servidor e journal idempotente no cliente.
- Lançamento liberado: aquisição, compras, entrada na instância, ampliação e transferências do Guild Depot estão ativas.

---

## Guild Halls — fundação técnica e painel de preparação

- Nova aba Guild Hall no painel da guild, com custo inicial de 500 TC do Guild Bank, regras de acesso, modelos por tamanho e resumo do treino previsto.
- Botão abaixo de TREINO condicionado à propriedade de uma hall. Aquisição real permanece bloqueada até concluir runtime social e validação de lançamento.
- Mapas recebidos e publicados: gh_carlin_small, gh_darashia_medium e dh_yalahar_big, com spawns informados, áreas conectadas e slots de parede validados. Importados 32 sprites ausentes e patterns posicionais; leitor OTBM compatível com atributo de depot.
- Catálogo-base importado da Store Crystalserver: 369 ofertas com preços e rotações de origem; três dummies a 900 TC. Duas ofertas sem sprite e 14 camas compostas continuam indisponíveis. Nenhuma compra real foi liberada.
- Contratos server-side de aquisição, compra de móveis (+1 Guild Point por unidade), edição de layout e ampliação com preservação dos móveis incompatíveis no armazém.
- Persistência JsonStore e adaptador MySQL com autorização dentro da operação, idempotência, ledger e rollback. Layout e cofre usam agregados separados; nenhuma transferência ou compra real foi liberada.
- Proteção contra dissolução automática de guild com hall. Instância social com movimento autoritativo, presença privada via SSE, expiração de sessão e reposicionamento seguro após edição.
- Prévia visual dos três modelos disponível no painel da guild, sem compras ou progressão; Store pesquisável, armazém e controles de posicionar/girar/guardar conectados às operações autoritativas, ainda sem liberação financeira.
- Journal de operações pendentes é vinculado à conta e à guild, preserva a mesma chave ao trocar de piloto e em retries de compra, inclusive após HTTP 429. Compras não são enviadas se o navegador não conseguir gravar o pedido. Cotação de preço e versão do catálogo são revalidadas antes de novas compras, sem impedir replay de transação já confirmada.
- Corrigidos arrays internos do JsonStore que escondiam os métodos públicos guildMembers/guildRequests. HP/MP e treino passivo de templo não avançam na sala.
- Treino contextualizado no dummy integrado ao checkpoint autoritativo existente: 115% / 140% / 165% de eficácia, incluindo Magic Level e shielding secundário, sem motor paralelo nem bônus por apenas entrar. Sair, andar, perder acesso/lease ou alterar a hall encerra o contexto; respostas antigas não retomam treinos encerrados.
- Clique esquerdo no dummy abre Atacar/Treinar, seleção dos personagens da conta e o modal nativo. A party de até quatro acompanha o piloto e cada marcado usa suas próprias configurações/cargas; o dummy não limita outros membros. Progresso, boosts, VIP e cargas continuam confirmados no servidor.
- Guild Depot compartilhado implementado com depósito por membros, saque por líderes/vices, mochila e cofre lado a lado, busca, quantidades, atributos/identidade, confirmação e histórico paginado. A interface foi conferida no navegador com fixture isolada, sem conta real.
- Transferências preservam tier, cargas, imbuements e outros atributos. Identidade global evita colisão de IDs locais entre contas; anéis/amuletos com cargas parciais permanecem separados dos stacks cheios. Normalização e peso são consistentes entre cliente e servidor.
- Operações do cofre usam cotação exata do inventário, revisão, recibo idempotente e atualização das versões de todos os personagens da conta. Snapshots antigos, inclusive enviados com versão nova, não ressuscitam itens exportados. Eventos privados divulgam somente guild e revisão, nunca inventário ou credenciais.
- JsonStore usa journal durável e recuperação após falha/reinício entre gravações; MySQL usa transação e locks. Além dos contratos simulados, o cofre passou em MariaDB 13.0.2/InnoDB real, em container temporário isolado na VM, sem portas públicas nem acesso ao banco de produção: depósito simultâneo com mesmo pedido, disputa de saque entre contas, atributos/identidade, quatro versões e rollback após gravações parciais.
- Respostas de rede incertas preservam o mesmo identificador de compra/transferência no journal do navegador. Abrir outra janela de cofre ou repetir um pedido reconciliável não efetua uma segunda transferência.
- Compras e transferências reais permanecem bloqueadas; preços das ampliações e aprovação de lançamento continuam pendentes. Não há lançamento público nesta etapa.
- Cofre: passaram `test_guild_vault.js`, `test_guild_vault_items.js`, `test_guild_vault_store.js`, `test_guild_vault_mysql_contract.js`, `test_guild_vault_online.js` e `test_guild_vault_ui.js` em `tools/`. HTTP/SSE real em dataset temporário cobriu concorrência, permissões, quatro versões, saves forjados/antigos, reinício e bloqueio de produção.
- Verificações adicionais: `node tools/test_guild_hall_live.js`, `node tools/test_guild_hall_world.js`, `node tools/test_guild_hall_online.js`, `node tools/test_guild_dummy_training.js`, `node tools/test_guild_dummy_ui.js` e `node tools/test_training_checkpoint_api.js`. Fluxo visual do modal, quatro personagens e parada conferidos no navegador com fixture isolada; HTTP/SSE e progressão real exercitados separadamente em JsonStore temporário.
- Testes: `node tools/test_guild_hall_foundation.js`, `node tools/test_guild_hall_api.js`, `node tools/test_guild_hall_mysql_contract.js` e `node tools/test_guild_hall_ui.js`. O contrato MySQL usa driver simulado e não substitui teste em InnoDB isolado.

---

## PvP — stream contínuo de movimento, eventos e HP

- O stream vivo agora envia também os avanços de PvP sem hits/casts: jogadores remotos não dependem mais da reconciliação HTTP de 2 segundos para se mover.
- Avanços feitos pelo tick de qualquer participante publicam o lote leve para todas as contas da batalha, assim como o pump. Mantido o dedup por `eventSeq`, sem GET extra por lote.
- Captura/publicação sob o mutex da instância e snapshot do lote antes de consultar a audiência evitam perder eventos entre avanços concorrentes.
- HP/MP do espelho visual PvP são atualizados em cada materialização; o refresh pesado do restante do personagem continua limitado. Snapshot da mesma célula preserva o progresso da interpolação, sem encaixe antecipado no destino.
- Regressão: `node tools/test_pvp_live_stream.js`.

---

## Auto hunt — automação VIP com pausa no treino

- Novo botão **Auto hunt**, exclusivo VIP, com brilho giratório enquanto a automação está ativa. Preferências compartilhadas pela conta, configuráveis por qualquer personagem.
- Escolha uma hunt e o modo Non-PvP/PvP para retornar após conclusão de instância ou morte. Só funciona com o jogo aberto e com controle válido da conta; não altera o worker offline.
- Opções de pausa no treino por falta de gold para suprimento necessário e por stamina restante configurada em minutos. Configure também gold e stamina mínimos para voltar; o retorno aguarda os motivos da pausa serem resolvidos. O treino não gera gold.
- Saída manual, perda de conexão/lease, troca de personagem, entrada na Guild Hall e expiração VIP invalidam transições pendentes. Respostas de configuração de uma sessão/personagem anterior não alteram o runtime atual. Ações manuais pausam a automação; use **Salvar / retomar** para reativar.
- Respeita requisitos de hunt, permissões de party, encerramento no servidor e modais abertos. Instâncias especiais PvP/World Boss/quests terminam antes de qualquer saída automática por recursos.
- Teste: `node tools/test_auto_hunt.js` (controlador e API real isolada: autenticação, VIP, lease, validação e persistência).

---

## Echo Raids — 50% de chance a cada 1.000 kills

- Cada instância de hunt acumula mortes elegíveis e faz uma única rolagem de 50% a cada 1.000 kills, em vez de rolar por monstro morto.
- O contador zera após cada tentativa, com ou sem portal, e acompanha o estado da instância nos checkpoints.
- Mantidas as restrições de elegibilidade (1–4 estrelas, sem bosses, summons, forge ou criaturas da própria raid), recompensas e tempos do portal.
- Teste: `node tools/test_echo_kill_threshold.js` (cliente e servidor).

---

## 2026-12-02 — Tempo da prey só decai caçando

- O `until` da prey era wall-clock puro: as 2h expiravam em cidade, treino, char trocado e **offline** — o cliente já pausava o tick visual no templo, mas o servidor seguia contando.
- Nova regra (a mesma do bônus de EXP — só vale dentro de hunt): `extractSharedFromPlayer`/`mergeSharedFromPlayer` carimbam `shared.prey.at` em cada escrita; no `applySharedToPlayer`, cada `slot.selected.until` é recalculado como `now + (until − at)` — o relógio **desliza** pelo tempo fora de hunt e vira "tempo de caça restante", sem mudar o formato.
- Slot já vencido na última escrita **não ressuscita** pelo slide (`until = now` → a engine limpa no próximo kill). Prey legado sem `at` só ganha o carimbo, sem slide.
- `tools/test_prey_pause.js` — 10 asserções: carimbo no extract/merge, slide do gap, sem double-slide, sem ressurreição, legado.

---

## 2026-12-01 — Daily Boost fixo: +100% EXP no monstro, +50% loot no boss

- Os bônus diários eram sorteados 15%–35% por dia. Agora são fixos: **Daily Monster +100% EXP** (`dailyMonsterExpMul` = 2×) e **Daily Boss +50% loot** (`dailyBossLootMul` = 1.5×).
- A escolha do monstro/boss continua determinística por dia (mesmo seed, mesmo par) — só o % mudou.
- O painel Daily Boost exibe os valores vindos do `/api/daily-boost` — mostra +100% EXP / +50% LOOT automaticamente.

---

## 2026-11-29 — Troca de personagem sem loadscreen/reload em templo e treino

- Trocar de personagem no templo/treino fazia `save()` + `location.reload()` com boot loading. Agora a troca é **quente**: salva o char atual, desmonta o contexto local e reidrata o destino — mesma sessão, sem reload.
- `switchCharacterInPlace` replica o pipeline do boot: `accountLoadCharacter` → `normalizePlayer` → resolve instância remota (retoma combate se o destino está numa instância, marca `foreignInstance` se a instância é de outro char, treino retomado via `trainingActive`, senão templo).
- **A instância do char anterior continua simulando no servidor** — o teardown é só local (combat overlays, boss cleanups, `G.combat`/`G.training`), igual ao efeito do reload; `clearInstanceSession` roda em modo local-only para não encerrar a hunt dele.
- Área de treino: troca entre membros usa `trainingSwitchTo` (já existia, nunca era chamada do picker).
- Combate com alvo já membro segue pelo `partyCombatSwitchOnlineTo`; falha na troca quente cai no reload como fallback.
- Chaves `ACTIVE_CHARACTER_KEY`/`tibia-idle-char`/autologin apontam pro novo char — o tick autoritativo e os saves passam a usar o id certo imediatamente.

---

## 2026-11-29 — Cap DA CONTA: 1000oz + 25 por level, compartilhada entre personagens

- **Bug raiz**: bag/lootPouch/supplyStash/depot já são do `shared_inventory` da conta, mas cada personagem calculava a própria cap (fórmula por vocação + `p.cap` individual) — o mesmo inventário compartilhado bloqueava um char e não o outro.
- **Regra nova**: cap única da conta = **1000oz + 25 × level da conta** (o level já é compartilhado via `accounts.level` → mesmo valor para todos os chars).
- `db.accountSharedInventory` (JsonStore + MySQL, leitura e mutate tx) carimba `shared.cap` a cada leitura — level-up reflete no próximo hydrate, sem migração de blob.
- `applySharedToPlayer` (server) e `accountApplySharedInventory` (cliente) espelham `shared.cap` em `p.cap` — o piso de `maxStats` fica idêntico em todos os chars.
- Fórmula `baseStats`/`maxStats` trocada de `400 + rook×10 + vocLvls×capGain` para `1000 + 25×level` (cliente e engine); `DEFAULT_PLAYER_CAP` e cap inicial de char novo 5000 → 1000. Wheel of Destiny continua somando bônus individual por cima.
- Migração: `tools/migrate_account_cap.js` reescreve `data.cap` dos personagens no JsonStore; contas MySQL ajustadas por SQL (`JSON_SET` com `accounts.level`).
- Teste: `tools/test_account_cap.js` (13 asserções — fórmula, carimbo, espelho, `freeCapacity` igual entre vocações).

---

## 2026-11-29 — Fix: scrollbar do modal de personalização voltava ao topo

- O live tick do modal (350ms) reconstruía a aba inteira sempre que hp/mana/xp/gold mudavam — em caça isso é constante, e o `innerHTML` zerava o scroll do catálogo de outfits/montarias.
- `chardRender` agora **preserva a posição** de todos os scrolláveis (por id/classe) e devolve após reconstruir — vale para todas as abas.
- Nas abas Outfit/Montarias o sig do live tick **ignora stats voláteis** (a aba não os exibe) — rebuild só quando algo relevante muda.

---

## 2026-11-29 — Target call global: clique num monstro designa o alvo

- **Novo**: clicar num monstro (SQM dele ou vizinho) em hunts, bosses e quests designa o **alvo da instância inteira** — todos os atacantes focam o mesmo mob e a **box vermelha** marca o SQM (mesmo desenho do target call de PvP). Clicar de novo limpa.
- O designado viaja no `visual_state` (`mobTarget` → `auth.manualTarget`), materializa em `state.mobTarget` e chega por SSE/tick — convidados de party, world boss e quests compartilhadas veem e focam o mesmo alvo. Auto-limpa quando o mob morre.
- Modo offline/local sim também honra o alvo clicado (`helperPriorityTarget`).

---

## 2026-11-29 — Mecânica da Scarlett Etzel desligada (temporário)

- A dança direcional (QTE de 5 direções com gates 75/50/25% e morte permanente da sequência) está **desligada** — a luta roda como boss comum: sem imunidade, sem sequência, sem kill por erro.
- Kill-switch `SCARLETT_MECHANIC_ENABLED=false` nos dois lados (`authoritative_engine.js` + `scarlett-boss.js`) — religar = voltar a flag para `true`. Todo o código da mecânica permanece intacto e testado (`test_scarlett_qte` injeta o estado e cobre a lógica).

---

## 2026-11-29 — Echo Raid estendida para monstros 1–4★ + aba Curar aliado restaurada

- **Echo Raid**: o portal agora rola em monstros de bestiário **1–4 estrelas** (antes só 1–2★ oficial). Cobre as hunts 250+/400+ — Usurpers Bounac (4★), por exemplo, passa a dropar portais. Chance por kill inalterada: 100/200000 (0,05%).
- **Aba Curar aliado**: voltou a funcionar — `renderHealFriend` e os helpers de outfit foram restaurados em `heal-friend.js` (morreram junto com o `party-ui.js` removido). Configs salvas intactas.

---

## 2026-11-29 — Recompensa semanal: domingo 5.000 cargas + botão de coleta restaurado

- **Domingo**: 1.500 → **5.000 cargas de Exercise Weapon** (`WEEKLY_REWARDS`).
- **Fix do modal**: o modal de coleta usava `reward-modal-shell` (do Reward Chest), que tem `overflow:hidden` — o conteúdo estourava ~90vh e os botões "Pegar a recompensa"/"Talvez depois" ficavam cortados fora da tela. Shell própria `daily-reward-modal-shell`: título fixo e corpo rolável — as ações sempre alcançáveis.

---

## 2026-11-29 — Arquitetura nova: pump servidor + intents leves (combate em tempo real)

- **Pump server-side** (`startInstancePump`, ~300ms): instâncias com viewer vivo (tick ou intent recente, TTL 4s) avançam o descritor quente em cadência própria — o combate não depende mais do RTT do cliente para andar. Mesmo mutex `pvpAuthSerialize(ownerId)`, mesmo `instanceAuthorityTick` e step budget do tick — pump e tick repartem o tempo simulado pelo `worker_cursor_at` compartilhado, sem duplicar.
- **Stream `instance-live` por SSE**: cada avanço do pump publica um lote slim (players/mobs/eventos/identidade WB·hunt·boss·quest) para a audiência (dono + party + mega + WB joins + roster PvP — mesmo conjunto do `publishInstanceForRow`, cacheado 5s por instância). Silêncio quando não há eventos: movimento é predição local no cliente.
- **`POST /api/instance/intent`**: canal leve de input — leva só `visual_state` (poses, alvos, QTEs, controles PvP) e responde `{ok}`. Enfileira por `instance_id` (fora do hot cache — funciona no JsonStore dev também), já filtrado por `pvpFilterVisualState`; o próximo avanço (pump ou tick, quem chegar antes) consome em ordem. Convidados Megalomania seguem pelo `__MEGA_LOBBY.queueIntent`.
- **Cliente**: tick HTTP 200ms→**2s** (reconciliação pura) + intent a cada ~300ms + listener `tibia-idle-sync-instance-live` que reusa o merge da resposta de tick. Dedup por `eventSeq` (cada avanço estampa um seq monotônico no descritor) — SSE e resposta de tick podem entregar o mesmo lote sem duplicar eventos.
- **Terminal pelo pump** dispara as mesmas notificações do worker (quest shared-ended, settle PvP, publish instance + "character").
- **Correções colaterais**: `questMapBlockedCells`/`bossRoomMapBlockedCells` hoisted para escopo de módulo (o tick module-scope não enxergava a declaração em `main()` — refresh de blockedCells era código morto engolido pelo catch); JsonStore `instanceAuthorityTick` aceita `lease=null` para callers internos (mesmo molde do `lockValidLease` do MySQL).
- **Compat**: cliente antigo (sem intent/SSE-live) degrada graciosamente — o pump avança e lotes entre ticks se perdem, mas entidades reconciliam no próximo tick.
- `node tools/test_instance_live_pump.js`: integração ponta-a-ponta — pump avança e publica por SSE, intents entram na fila, seq dedup consistente entre canais, pump dorme sem viewer.

---

## 2026-11-29 — Falcon Bastion: mini bosses 0,01% cada

- A chance dos 4 mini bosses era peso 1/40004 ≈ **0,0025% cada** (0,01% combinados). Agora cada um tem **0,01% independente** por slot (pesos 4998/4998/1/1/1/1 = 1/10000 por boss, 4/10000 de nascer algum). Cliente e engine espelhados.

---

## 2026-11-29 — Fix: dano/casts chegando em "explosões"

- **Causa**: o combate só avança quando a resposta de `/api/instance/tick` chega (~5×/s ideal, ~1.5×/s na prática). Cada lote de eventos era esmagado em **140ms fixos** de tela, mesmo cobrindo ~500–700ms de combate — danos e casts na cadência certa, entregues em rajadas curtas.
- **Cliente**: `scheduleOnlineAuthorityEvents` agora espalha o lote pelo span real de combate (cap 600ms) — lotes consecutivos viram um fluxo contínuo.
- **Tick 3× mais leve**: a resposta carregava o `authority` inteiro (~260KB, 66% do payload) que o cliente só usava como fallback de questId. O tick agora devolve só `{questId,ended,terminalReason}` — ~390KB → ~130KB por chamada. `GET /api/instance` segue completo (resume usa `session.authority`); PvP intocado.
- **Persist quente sem stall**: o `gzipSync` do encode travava ~40–80ms o event loop a cada 4s — agora gzip roda no threadpool (`encodeInstanceStateAsync`).
- **Diagnóstico**: `[perf]` no log por minuto (ticks avg/max/slow, elapsedMax, carryMax, loopP99/loopMax via `monitorEventLoopDelay`) — medido em prod: tick avg ~200ms, loopMax até 814ms.

---

## 2026-11-29 — Fix: "ping alto" era o servidor, não a rede

- O `playersOnline` do `/api/health` decodificava o blob de TODAS as instâncias + fazia N+1 `findCharacter` + scan `JSON_EXTRACT` — ~300–400ms **para cada cliente a cada 10s**. Agora fica em cache com TTL de 15s (uma computação serve todo mundo) e o SELECT usa `state_z` (blob gzippeado 5–10× menor).
- Novo endpoint `GET /api/ping` (sem DB, resposta instantânea): o PING da topbar mede o RTT dele — latência real de rede, sem o custo do health.

---

## 2026-11-29 — PING na topbar

- Indicador de latência ao lado do SERVER STATUS: mede o RTT do fetch de `/api/health` (o mesmo poll do monitor, sem request extra) a cada ~10s. Cores: verde <120ms, amarelo <300ms, vermelho acima; some quando o servidor cai.

---

## 2026-11-29 — Vampire Crypt: mini boss Zorvorax

- **Zorvorax** (10.000 hp / 9.000 exp) com **0,02%** de chance por slot de spawn (peso 2/10000 — mesma convenção do Ancient Lion Knight/Ugly Monster/Mawhawk); nasce flaggado como mini boss, loot vai pro Reward Chest.
- Item novo **Bones of Zorvorax** (cid 24942, Yasir 10.000) registrado + ícone 32×32 — drops completos do boss cobertos no catálogo e no Sell All do servidor.

---

## 2026-11-29 — Falcon Bastion: mapa atualizado

- Novo layout `falcons.otbm` (40×34 z=7; sourceBounds 1012,1016–1051,1049): playerspawn {1029,1034}, zona de respawn {1025,1032}–{1031,1038} (7×7, 49 sqm caminháveis todas conectadas à sala do spawn, 141 sqm).
- Monstros, mini bosses (0,01%), loot e mecânicas inalterados — só o mapa e as coordenadas mudaram.
- Import: 33 sprites de tile + 32 patterns.

---

## 2026-11-28 — Nova hunt 150+: Vampire Crypt Edron

- Mapa `vampire_crypt_edron.otbm` (28×26 z=7, cripta completa; sourceBounds 1008,1015–1035,1040): playerspawn {1016,1028}, zona de respawn {1016,1022}–{1026,1034} (112 sqm caminháveis, todas conectadas).
- **Vampire + Vampire Bride + Vampire Viscount** (Edron Undead Lairs), respawn fixo de **8** monstros por wave.
- **6 itens de loot novos**: tooth-file (Yasir 60), vampire's-cape-chain (Yasir 150), blood-goblet (Chondur 10.000), velvet-tapestry (Irmana 800); flower-bouquet e leather-whip sem comprador NPC (sell 0). Ícones 32×32 renderizados do DAT convertido; `vampire-crypt-edron.js` no catálogo de itens da engine (Sell All).
- 2 sprites de tile + 21 patterns importados.

---

## 2026-11-28 — Fix: sprites e loot da Usurpers Bounac

- **Outfits sem cor corrigidas**: os sheets dos usurpers e dos Ancient Lions estavam como silhueta preta — nunca passaram pelo `colorize_monsters_canary.py`. Regerados com as cores e addons oficiais do Canary (lookHead/Body/Legs/Feet + lookAddons dos .lua): usurper-knight/archer/warlock, hardened-usurper-\*, ancient-lion-knight/archer/warlock e usurper-commander.
- **4 ícones de loot que davam 404**: lion-crest (34160), broken-longbow (34161), lion-cloak-patch (34162) e bug-meat (24382) renderizados 32×32 do DAT convertido e registrados em `GAMEDATA.items` — preços oficiais Yasir (270/130/190) e bug-meat sem comprador NPC (sell 0). `usurpers-bounac.js` entrou no catálogo de itens da engine (Sell All no servidor).

---

## 2026-11-28 — Nova hunt 250+: Usurpers Bounac

- Mapa `usurper_bounac.otbm` (80×61 z=7, fortaleza completa; pátio jogável de ~737 sqm conectados): spawn em {1055,1057}, zona de respawn {1042,1038}–{1053,1047} (95 sqm caminháveis).
- **Usurper Warlock + Usurper Knight + Usurper Archer**, respawn de **8–10** monstros por wave.
- **Mini boss Ancient Lion Knight** com **0,01%** de chance por slot de spawn (peso 1/10000 — mesma convenção do Ugly Monster/Mawhawk/oficiais do Falcon Bastion); nasce flaggado como mini boss (loot/exp de boss).
- 24 sprites de tile + 46 patterns importados.

---

## 2026-11-28 — Drume: sala nova + mecânica de invocação

- **Mapa novo** `drume_room.otbm` (crop 67×44 z=7, arena de 753 sqm conectados): boss em {1049,1033}, spawn do jogador em {1059,1033}. 25 sprites de tile + 38 patterns importados.
- **Escolta de nascimento**: o Drume aparece com 4 Usurper Knights + 4 Usurper Archers ao redor (engine `arenaBossBindMechanics` + espelho `drumeBossInit` no cliente).
- **Summon recorrente**: 1 oficial por vez — Preceptor Lazare, Grand Commander Soeren ou Grand Chaplain Gaunder (`summonSlugs` + `summonMax:1`). A engine ganhou paridade com o cliente para múltiplos slugs e cap de summons vivos; a skill é injetada no `MONSTERS` do servidor via `registerMonsters` (antes o Drume nunca invocava fora do cliente).

---

## 2026-11-28 — Anti-dupe no claim de reward de boss

- O claim era decidido numa **cópia** do baú (descritor da instância ou save do char na cidade) — duas requisições concorrentes (outro char da conta, 2ª sessão, ou claim na cidade logo após o fim da instância) liam o baú ainda cheio e o `pouchDelta` somava os itens **duas vezes** no shared.
- `chestRemovalApply` agora devolve o **shortfall** (o que o baú vivo não tinha) e o split **estorna do pouch** só o que não saiu de verdade do baú canônico — piso = saldo pré-claim, loot legítimo preservado. `claimedCount` da resposta também é ajustado.

---

## 2026-11-28 — Ícones nas abas do Helper

- **Cura**: Ultimate Health Potion · **Curar aliado**: exura sio · **Escudo mágico**: utamo vita · **Equipamento**: Stone Skin Amulet · **Ataque**: postura da vocação (Blood Rage knight / Sharpshooter paladin / Master of Flames sorcerer / Shared Conservation druid / Virtue of Justice monk) · **Combo**: exevo gran mas flam · **Forja**: Exalted Core. Labels viraram `<span data-i18n>` dentro da tab — o i18n escreve `textContent` e apagaria o `<img>` se ficasse na div.

---

## 2026-11-28 — Aba FORJA no Helper (VIP) no lugar de Magias

- **Aba MAGIAS removida do Helper** — era só consulta (a rotação de magias já é montada pela aba COMBO e a cura pela HEAL); `renderSpells` e o painel saíram junto.
- **Nova aba FORJA (exclusiva VIP)**: automações da Exaltation Forge que rodam enquanto você caça — online e offline (espelho na authoritative engine). Conta FREE vê os botões bloqueados com tooltip explicando o VIP:
  - **Auto aumentar limite de Dust** — gasta dust para subir o limite (+1 por vez, custo crescente até 325) sempre que o estoque fecha um nível
  - **Auto converter Slivers em Exalted Cores** — cada lote de 50 slivers vira 1 core automaticamente
- As opções vivem em `p.config` (`forgeAutoDustLimit`/`forgeAutoCore`, na whitelist do Helper — chegam à autoridade pelo `pos.cfg` do tick e entram nos presets) e rodam no líder da instância (dust/slivers/cores são da conta). A engine converte após cada ganho de dust/slivers e marca `_forgeDirty` para o flush imediato no shared_inventory.

---

## 2026-11-28 — Painel de missão com tamanho do conteúdo

- **FIX — Painel "Missão:" cobria uma faixa enorme da arena**: duas regras de `.mission-box` em CSS diferentes se somavam (`top`/`right` do layout.css + `bottom`/`left` do otc-complete.css) — com `top+bottom` setados e altura automática, o box esticava da linha do topo até o fim da tela, exibindo informação só no topo e o resto como faixa escura. Agora `bottom`/`right` são `auto` — o painel fica no canto superior esquerdo ocupando só o tamanho do conteúdo (com `max-height` + scroll como teto para missões de muitas tasks). Colapsada também encolhe ao cabeçalho em vez de virar uma barra transparente full-width.

---

## 2026-11-28 — Modal de reconexão repaginado

- **VISUAL — Banner "servidor reiniciou/conexão perdida"**: moldura dourada com filete interno e sombra profunda sobre o jogo desfocado (backdrop blur); badge de status agora é pill com ponto pulsante (verde ON / vermelho OFF); botão Reconectar com gradiente, hover mais claro e estado "Reconectando..."; textos padronizados em português (Reconnect → Reconectar no idioma PT).

---

## 2026-11-28 — Painel PREYS ATIVAS

- **NOVO — Preys ativas visíveis na lateral**: novo painel "PREYS ATIVAS" (mesmo chrome do Bônus Ativos/Daily Boost) lista cada prey ativa do char: sprite do monstro, ícone do tipo de prey (dano/defesa/exp/loot), estrelas do nível (grade oficial 5×2), valor do bônus e tempo restante. Minimizar fica salvo.

---

## 2026-11-28 — Aggro: monstro preso foca o jogador alcançável mais perto

- **AJUSTE — Retarget por alcançabilidade (Crystal server)**: no combate local, `partyNearestTarget` honrava o alvo focado (`targetId`/challenge) sem checar rota — um monstro ficava "colado" num jogador inalcançável (atrás de parede/corredor) em vez de atacar quem consegue alcançar. Agora espelha `authorityMobTarget` (servidor): o foco só vale enquanto o monstro consegue agir sobre o alvo (dentro do alcance ou com rota A*); preso por ~400ms ele foca o jogador **alcançável** mais perto — com fallback pro mais perto de todos. No online o `targetId` já vem da autoridade com a mesma regra — o cliente só aplica o gate no combate offline.
- **Nota**: o servidor já fazia o retarget (`authorityMobTarget`: stuck por 2 evals → mais perto alcançável, troca quando outro char está ≥3 SQM mais perto, reavalia a cada 5–10s). O ajuste alinha o cliente à mesma regra do Crystal server.

---

## 2026-11-28 — Modal de Charms responsivo em caçada online

- **FIX — Cliques do Charm modal revertiam em caçada online**: durante a instância, o `version` da row sobe a cada tick (~1/s) — o `expected_version` do clique chegava velho em rede lenta e `POST /api/instance/charm` devolvia `INSTANCE_VERSION_CONFLICT` sem retry (o `charmInstanceOp` era um dos ~13 endpoints de patch sem o retry que o equip já tinha). Resultado: buy/upgrade revertiam via `restore()` e assign/clear não grudavam na autoridade. Agora o servidor re-resolve a row e reenvia com o version fresco (até 4×, mesmo padrão do equip) e o cliente retenta 1× com a instância do 409 — o clique aplica na primeira resposta.

---

## 2026-11-28 — Forge Conversion: autoritativa no servidor

- **FIX — Increase Dust Limit só subia 1× e resetava**: as três ações da aba Conversion (Increase Dust Limit, Dust→Slivers, Slivers→Exalted Core) eram 100% client-side — mutavam o espelho local sem nunca chegar ao servidor. O próximo sync do `shared_inventory` revertia Dust/limite/Slivers/Core (por isso o 2º clique "não subia" e reabrir o modal voltava o limite para 100). Agora roda em `POST /api/forge/conversion` (mesmo padrão da Fusion/Transfer: lease + save_version + só na cidade, persistido na conta). Offline mantém a via local.

---

## 2026-11-28 — FIX crítico: item duplicado por lag (equipado + mochila)

- **FIX — Dupe de equipamento**: coletar a reward do boss e equipar/mover entre backpack e loot pouch durante lag podia gravar o estado "equipado E na mochila" — após restart o item aparecia nos dois lugares. A causa era a cópia atrasada de outro personagem da mesma conta: ela ainda trazia a instância do item na bag, e o merge do inventário compartilhado a aceitava (instância + contagem) mesmo com o mesmo `instId` já equipado em outra cópia.
- **Invariante permanente**: um `instId` vive num único lugar — instância equipada em QUALQUER cópia da conta nunca entra no inventário compartilhado, e a contagem `bag[slug]` de item instanciado nunca passa do número real de instâncias (contagem fantasma morre no merge/save/hidratação em vez de materializar item novo).
- Grants legítimos (admin/SQL gravando só `bag[slug]` sem instância) e contagens de stackable/chargeable seguem intactos — a reconciliação só toca em slugs genuinamente instanciados.

---

## 2026-11-28 — Ticks resilientes a deadlock

- **FIX — Erro 500 no tick**: ticks de instâncias diferentes travavam as linhas de `characters`/`accounts` (gold e inventário por conta) em ordens distintas e caíam em deadlock no MySQL — visível como "Failed to load resource: 500" no tick. A transação é idempotente e agora repete automaticamente até 3× com jitter em deadlock/lock-wait/record-changed (mesmo padrão do `leaseAcquire`).

---

## 2026-11-28 — Modo de hunt por personagem

- **FIX — Helper (box/safe) por char**: setar um modo de hunt num personagem e trocar para outro não altera mais o modo do anterior. O modo compartilhado da party (o último escolhido pelo char pilotado) vazava para os demais membros — agora cada personagem caça com o seu próprio `attackMode`, sem fallback de party no cliente (`formationMode`) nem no servidor (`huntModeOf`), e o tick não envia mais o modo do outro char no challenge.

---

## 2026-11-28 — Wyrms (Liberty Bay): mapa novo

- **Mapa refeito**: a hunt Wyrms (50+, Liberty Bay) ganhou a área nova do OTBM — recorte maior (41×38, era 30×24) com a lagoa interna e a margem de água rasa.
- **Respawn maior**: a zona de respawn agora cobre {1023,1024,7}→{1032,1034,7} (110 sqm, 102 caminháveis) — os wyrms espalham pela área inteira em vez do quadradinho antigo.
- **Entrada nova**: o ponto de chegada mudou para {1029,1030,7} — dentro da área transitável e conectado ao respawn.
- Margens de água rasa novas (ids 21478/21479) agora são pisáveis, igual às demais do mapa.

---

## 2026-11-27 — Boss Slots: novo visual + 3º slot por 150 Tibia Coins

- **Novo visual (modelo OTClient dark)**: a aba Boss Slots ganhou o layout do mockup — barra de resumo (boss points, bônus de loot, remoções), cards de slot em tema escuro e grade de bosses com cores de categoria (Bane verde, Archfoe azul, Nemesis vermelho).
- **Seleção por alvo**: clicar num slot (vazio ou cheio) marca ele como SELECIONADO — o picker fica sempre visível embaixo e clicar num boss atribui ao slot alvo. Bosses já slotted aparecem marcados "Ativo" com borda verde.
- **3º slot real**: desbloqueia por **150 Tibia Coins** (regra oficial de preço), compra atômica NT-first por conta — vale para todos os personagens. O card do Boss do Dia segue ao lado, sempre boosted.
- Slot 2 segue pedindo 1.500 boss points.

---

## 2026-11-27 — 3º Boss Slot por 150 Tibia Coins (regra oficial)

- **O bug**: o terceiro card da aba Boss Slots era um card fixo do "Boss do Dia" — clicar nele não fazia nada e nenhum boss podia ser associado ao slot 3.
- **Slot 3 real**: agora é um slot assignável igual aos outros. Bloqueado, mostra 🔒 + "Desbloqueia por 150 Tibia Coins" com botão de compra (ícone oficial de Tibia Coin); desbloqueado, associa/remove bosses normalmente.
- **Compra por conta**: 150 TC debitados NT-first (não-transferíveis primeiro), mesma transação atômica do 3º slot de prey e do Charm Expansion — vale para **todos os personagens da conta** (mais generoso que o oficial, que é por personagem).
- **Modelo completo**: `bossSlots` passa a ter 3 posições — assign/remove/bônus de loot/verificação "boss já ocupa outro slot" cobrem o slot 3 nos dois lados (cliente e engine autoritativa). O "Boss do Dia" continua como card separado ao lado, sempre boosted.
- O slot 2 segue com a regra oficial: 1.500 boss points.

---

## 2026-11-27 — Boss sempre nasce + cooldown nunca queima sem luta

- **O bug**: "Boss nasce em 0s" travado, sala só com adds, instância quebrada → templo **e cooldown queimado**. A causa: se o checkpoint da instância chegasse sem o mob do boss e sem `arenaBossSpawn.pending`, a autoridade nunca agendava o spawn — e dano de adds já carimbava o cooldown. Pior: um fallback antigo marcava `mobs[0]` como boss — um wormling podia virar "o boss" e o kill dele encerrava a arena como vitória.
- **O boss sempre nasce**: novo `ensureBossArenaMob` roda a cada step da autoridade — arena de boss sem mob boss e sem pendência refabrica o boss e agenda o spawn (guards para as mecânicas que seguram o boss fora de `mobs` legitimamente: Adventurer Group, Court Warlock, Phylactery, Mega e world boss). `initializeAuthority` também fabrica quando o checkpoint vem vazio.
- **Cooldown blindado**: novo flag `_bossAppeared` — `authMarkBossEngaged` (servidor) e `bossFightEngaged` (cliente) só contam a tentativa depois que o boss nasceu. Dano de adds, sala vazia ou instância quebrada **nunca queimam a tentativa**.
- **Spawn instantâneo**: countdown zerado dispara tick da autoridade na hora em vez de esperar o ciclo de 1s.
- **Recuperação**: cap de re-entradas em instância quebrada subiu de 2 para 5 antes do fallback pro templo.

---

## 2026-11-27 — Mini bosses da Falcon Bastion com a taxa real de 0,01%

- **O bug**: os `spawnWeights` davam peso `1` a cada um dos 4 mini bosses contra `48`/`48` de Falcon Knight/Paladin — **1% por mini boss, 4% combinado por slot de spawn**. Com pack 6–8 e respawn ~1s isso gerava centenas de mini bosses por hora.
- **A correção**: pesos agora `20000`/`20000` nos falcons contra `1` em cada mini boss — **0,009999% combinado por slot** (sorteia 1 dos 4 quando proc). No ritmo de uma caçada normal, ~1 mini boss a cada hora e pouco — como no oficial.
- Vale nos dois lados: simulação local (`falcon-bastion.js`) e engine autoritativo (`authoritative_engine.js`) com os mesmos pesos.

---

## 2026-11-27 — Echo Raids no Hunt Session Analyser

- **Nova parte "Echo Raids"** (sempre visível, com o ícone do portal): **Echo Raids** = quantas vezes o portal apareceu na sessão; **Actived Echo Raids** = quantas vezes a raid foi ativada (pisou no portal).
- Abaixo ficam Wardens mortos, Charm points ganhos e a timeline das ativações.
- As echo raids já estavam ativas nos dois lados (portal 0.05% por kill elegível 1–2★, warden 4× HP + 7–12 minions) — o painel agora mostra os números.

---

## 2026-11-27 — Patch notes e seleção de personagem só no login

- **Patch notes**: o modal de novidades abria em **todo** page load, incluindo o reload feito para trocar de instância/personagem. Agora só abre quando não há retomada armada (`tibia-idle-online-autoload`, `boot-loading` ou `autologin`) — troca de instância entra direto, sem anúncio no meio.
- **Seleção de personagem**: no resume com autoload, o char só entrava direto se a roster estivesse **cheia** — contas com slot livre viam a tela de seleção a cada troca. Agora, com autoload válido, entra direto sempre; a seleção só aparece quando não há destino pendente (login ou refresh sem instância).

---

## 2026-11-27 — Warzones 4, 5 e 6 com salas e bosses próprios

- **Arenas reais**: `warzone4/5/6.otbm` (já publicados em `game/maps/`) agora alimentam a instância — WZ4 The Baron from Below (28×16), WZ5 The Count of the Core (24×24) e WZ6 The Duke of the Depths (26×25), todas em z=7. Antes elas rodavam num grid default 40×40 sem colisão e sem o mapa da sala.
- **Colisão no servidor**: `wz4–6` ganham `otbm`/`otbmFloor` no `world_boss.js` (mesmo padrão do Bakragore) — `blockedCells` sai do mapa real, ninguém atravessa parede.
- **Spawns validados no mapa real**: player spawn ao sul (entrada estreita), boss ao norte com espaço visual; os 20 offsets de membro (ox ±2 / oy 0–2) foram testados — todos pisáveis nos três mapas.
- **Cliente**: `BOSS_DEFS["world-boss-wz4/5/6"]` + hunt-rooms em `GAMEDATA.hunts` (stats reais do Canary — 350k HP, dano 550/900/800, armor/defense 160). A luta renderiza a sala verdadeira em vez da arena placeholder.
- **Paridade de timing**: o delay de nascimento do boss (10s prod / 5s test) e a detecção de snapshot de world boss agora cobrem `wz1–6` (antes só `wz1–3`).
- Loot: sai da tabela oficial do monstro (39–42 drops cada). Major Crystalline Token segue exclusivo de WZ1–3 (oficial).

---

## 2026-11-27 — Fix: ícone de exercise 404 + ruído 409 do checkpoint de treino

- **Ícone de Exercise Weapon 404**: `dailyRewardIcon` montava `lasting-exercise-sword.gif` — o arquivo real é `lasting-sword.gif` (o card da recompensa de domingo/quinta mostrava imagem quebrada).
- **Checkpoint de treino não suja mais o console com 409**: o tick periódico disparava o request na janela em que a instância da hunt ainda seguia `active` no servidor (ele responde "Encerre a hunt antes de treinar"). O cliente agora pula o tick enquanto `accountInstanceActive()` — o próximo já sai limpo; o checkpoint final (ao sair) continua tentando e quem decide é o servidor.

---

## 2026-11-27 — Painel BÔNUS ATIVOS acima do Daily Boost

- **Novo painel temporário** (`BÔNUS ATIVOS`) com o mesmo visual do Daily Boost — fica **acima** dele e só aparece enquanto houver bônus temporário ativo no personagem.
- Lista cada bônus com **multiplicador e tempo restante**:
  - `Bônus EXP ×N — restam Xmin de caça` (o relógio do bônus só drena em hunt),
  - `Bônus Skill ×N — restam Xmin de treino` (só drena na área de treino),
  - bônus de skill legado por tempo (`skillBoostUntil`, ×1.5 no relógio).
- Repinta a cada 1s (o leftMs desce em tempo real nos ticks de combate/treino), some sozinho quando o último bônus acaba e tem o mesmo botão de minimizar (estado salvo).

---

## 2026-11-27 — Recompensa semanal com acabamento do client oficial

- **Janela e trilhas chanfradas**: as linhas do cronograma e os cards de arma de exercise ganham o bevel 3D do Tibia (topo/esquerda claros, base/direita escuros), na mesma ardósia texturizada da janela.
- **Dia atual destacado em dourado**: a linha de hoje sai do verde para a borda dourada quente com brilho interno e a tag **HOJE** em pílula verde bem definida; coletada, vira pílula dourada **COLETADO** mantendo a linha destacada.
- **Card da recompensa do dia**: gradiente quente, borda dourada com filete interno e o ícone dentro de um slot chanfrado.
- **Caixa informativa**: fundo ardósia chanfrado com o ícone `i` em círculo azul, estilo do aviso do client.
- Botões do rodapé mantidos no padrão bevel do jogo — "Talvez depois" pedra e "Pegar a recompensa" dourado destacado.

---

## 2026-11-27 — Boss Slots (Cyclopedia) — funcional no servidor

- **Aba Boss Slots** (ícone do Bosstiário, molde io_bosstiary do Crystalserver/Tibia):
  - **2 slots por personagem** para associar bosses desbloqueados (nível ≥1 do bosstiário dele: Bane 10 / Archfoe 3 / Nemesis 1 kill). O **slot 2** exige 1.500 boss points, com barra de progresso enquanto bloqueado.
  - **Slot 3 = Boss do Dia** (boosted): fixo, mostra o daily boss com o loot sorteado (+15–35%) — e cada kill do boss do dia conta **3×** no bosstiário.
  - **Bônus de loot do slot**: ao abater o boss slotted, a chance de loot multiplica pelo bônus derivado dos boss points (curva oficial) + **25%** se o boss completou o nível 3.
  - **Remover** o boss do slot: as 2 primeiras são grátis; a partir da 3ª custa `300.000 × remoções − 500.000` gp.
  - Operações **autoritativas no servidor** (`POST /api/character/boss-slot`, mesma cadeia da promoção): em instância o patch aplica no snapshot autoritativo; na cidade grava o save versionado e debita o wallet da conta. Sem conta, aplica local.
- Marcos de nível por categoria escalados aos alvos do jogo (Bane 10/20/30, Archfoe 3/7/10, Nemesis 1/3/5 — mesmo espírito dos oficiais 25/100/300, 5/20/60, 1/3/5).

---

## 2026-11-27 — Bosstiário reestruturado (detalhe do boss em 2 colunas)

- **Lista do bosstiário**: toolbar igual à do bestiário — métricas à esquerda (Nível, pontos, bônus de dano contra bosses, encontrados/completos), **busca por nome** + filtros de categoria (Todos/Bane/Archfoe/Nemesis, cada um na cor da categoria) à direita.
- **Cards de boss**: nome truncado, categoria colorida, contador `kills / alvo` e mini-barra arredondada na cor da categoria (verde quando completo, com borda dourada).
- **Detalhe do boss** (ex.: Plunder Patriarch): topbar alinhada com `← Voltar` + nome do boss + badge de categoria colorida + contador `21 / 30 abates` à direita.
  - **Coluna esquerda**: sprite em vitrine com brilho radial, tabela de atributos (Vida, Experiência, Dano base, Armadura, Velocidade, Elemento traduzido e colorido) e o card de Progresso do Bosstiário (`21 / 30 para completar · 5 pts/abate`).
  - **Coluna direita**: card de Resistências (7 elementos com ícone, cor e %) + card de Loot com rolagem própria (tooltip de item mantido).
- Cores na mesma paleta quente do modal CIDADE (marrom/ouro), não a paleta azulada do mock.

---

## 2026-11-27 — Cyclopedia enxuta: 5 abas, header limpo e cards com 3 barras

- **Sidebar de 5 abas**: ficaram só `Bestiário`, `Bosstiário`, `Charms`, `Itens` e `Boss Slots`. Saíram `Hunts` (o modal próprio já cobre), `Casas` e `Arquivos Mágicos` (sem sistema no jogo) e toda a seção **CIDADE** (Market, Reward, Forje, Depot, Imbuements, Enpa, Gnomally, Tibianus — todos continuam acessíveis pelo modal CIDADE da topbar). A lista não rola mais.
- **Header novo**: título `📖 Cyclopedia` à esquerda e saldo em pill dourada + `✕` à direita, em faixa escura compacta — sem a moldura genérica vazia.
- **Toolbar do bestiário**: métricas (Descobertos X/Y · Completos · charm points) à esquerda, busca e filtros (Todos/Vistos/Ocultos) à direita, com estilo próprio.
- **Cards estilo Bestiário do Tibia**: barra de progresso inferior em **3 estágios** (cada segmento = um marco de kills), destaque dourado no card completo (barras ficam verdes), nome truncado com reticências e sprite apagada nas criaturas `???`. Detalhe do monstro também mostra as 3 barras; bosstiário ganha o mesmo destaque de completo. Grade de cards mais larga (84→110px).
- **Limpeza**: `renderCycloHunts`, `openCycloCityAction` e os CSS de seção/cidade removidos; troca de aba reseta busca/filtro/página.

---

## 2026-11-27 — Bestiário e Bosstiário mostram só criaturas do jogo

- **Bestiário filtrado**: a Cyclopedia não lista mais o dump inteiro do Canary (1.655 fichas) — só as **~307 criaturas que realmente existem nas hunts e quests** do jogo (monstros das hunts ativas + `spawnWeights` + waves e bosses de quest). Fichas de hunts `comingSoon` e do dump sem presença ficam de fora.
- **Bosstiário idem**: só os **~80 bosses ativos** — bosses de hunt, wave/boss de quest e as arenas de `BOSS_DEFS` (world bosses, bosses de missão). O check de sprite usa `monsterPlayable` (lê `MOBSHEETS` direto) em vez do flag `jogavel`, que ficava `false` nos bosses de patch — 11 bosses que têm arte (Phosphorus, Mimar Haffar, Sir Leonard, Dragon Pack, Brain Head etc.) agora aparecem.
- **Implementação**: `activeMonsterSlugs()` e `bestiarySlugs()` em `cyclopedia.js` (set computado sob demanda — questdata/hunt patches carregam depois) exportadas no `module.exports`; `renderCycloBestiary`, `bestiarySummary` e `bestiaryFinishedList` (contadores do modal, aba de charms) passam pelo set. `bosstiaryList` exige `m.boss` + presença ativa + sprite.

---

## 2026-11-27 — Supplies viram itens reais (fim do contador CARGAS)

- **CARGAS removido**: o contador virtual `p.supplies` morreu — potions e runas agora são itens de verdade. Compra no NPC/supplies vai para a **mochila** (com checagem de slot antes de gastar o gold), loot de hunt vai para a **Loot Pouch** e conjuras (academia/mana train) produzem itens. Migração automática no login: cargas antigas do save viram unidades na mochila (mana-fluid→mana-potion incluso).
- **Autoseller paga o preço de compra do NPC**: o `sell` de todas as supplies foi alinhado ao `buy` no cliente **e no engine** (patch novo em `ITEMS` — ultimate-spirit 488, supreme-health 625, sudden-death 162 etc.) — drops de potion/runa na pouch são vendidos pelo mesmo valor que o NPC cobra.
- **Consumo em combate drena estoque real**: ordem legado → bag → pouch nos dois lados (`consumeSupplyUnit`/`consumeSupplyCharge` no cliente, `authSupplyStock`/`consumeSupply` no engine). Estoque zerado com a supply selecionada no Helper → a próxima unidade é comprada no uso, direto do gold (sem restock periódico — `autoRestock` virou no-op).
- **Sprites animadas**: Ultimate Spirit Potion e Supreme Health Potion (e as outras 4 potions do update 15.25) passam a renderizar a tira animada via `itemImg` no painel de supplies, no Helper e na loja do NPC — antes iam como PNG estático.
- **UI**: "CARGAS" virou contagem de unidades (xN) nas lojas, no Helper e nas descrições de recompensa/conjura; texto explicativo novo na loja de supplies.
- **Teste**: `node tools/test_supply_items.js` — 36 asserts: sell=buy no engine, drop → pouch, sellAuthPouchItem/sellAll a preço NPC, ordem de consumo + auto-compra no uso nos dois motores, migração do `normalizePlayer`.

---

## 2026-11-27 — Bonelord's Phylactery agora é World Boss (lobby até 5 jogadores)

- **World Boss "Roost of the Graveborn"**: a Phylactery saiu do modal de bosses e virou card no modal WORLD BOSSES (`warzoneId "phylactery"`, sprite/dataMonster próprios). Entrada exclusiva por lobby — AUTO JOIN (espera lobby aberto) ou CREATE LOBBY (open/closed), 1 char por conta, até 5 jogadores, como Bakragore/Phosphorus.
- **Gates oficiais por personagem no join**: nível 450+ e kill registrada da cadeia sequencial inteira (Adventurer Group, Eldritch Dragon Lord, Ice Horror, The Gravedigger) — `requiresBossKills` validado no `join`, com mensagens nomeando os bosses faltantes.
- **Cooldown de 20h por personagem**: `wz.cooldownMs` (novo, sobrescreve o padrão de 16h; `0` = sem cooldown — Phosphorus passou a usar a flag). Além do cooldown em memória, o join checa o `p.bosses["bonelords-phylactery"].lastFight` persistido — o cooldown sobrevive a restart do servidor.
- **Instância compartilhada com a sala real**: `createWorldBossSharedInstance` já era genérico — o `blockedCells` sai do crop `bonelords_phylactery.otbm` z=7 (1010,1016 → 1038,1040 = grid 29×25, mesma origem do mapa do cliente → coords idênticas). Spawn dos 5 membros na fileira oficial (x 14–18, y 19) e boss em (16,9) — todos walkable e conectados.
- **Mecânica intacta em modo compartilhado**: `tickBoneOverlord` roda por `auth.bossId` — F1 abre com 4 Soulcages de HP compartilhado + 4 dragon spirits invulneráveis (boss retido em `auth.bo.pendingBoss`), F2 devolve a Phylactery + 4 Enthralled Dragons + gazes. `syncWorldBossShared` agora mostra o **cage pool (120k) como HP do boss** na fase 1 (antes a barra ficava parada em 850k).
- **Kill credit para TODOS os participantes**: `grantSuccessRewards` marca `p.bosses["bonelords-phylactery"].kills+1` e `lastFight` em cada char do lobby (antes só o líder recebia pelo kill in-engine) — a Missão 3 da Roost Quest completa para todo mundo que lutou, e as 5 Crypt Runes seguem auto-resgatáveis na quest.
- **Seção GRAVEBORN 450+** do modal de bosses passa a listar só os 4 bosses da cadeia; `BOSS_DEFS["bonelords-phylactery"]` ganha `worldBoss:true` (necessário pro `newBossCombat` montar a sala OTBM no resume da instância compartilhada) e a quest detail/textos mencionam a entrada pelo lobby.
- **Testes**: `test_world_boss_shared.js` — E2E do controller real (gates BOSS_KILLS_REQUIRED/LEVEL_REQUIRED/CHAR_COOLDOWN persistido, descriptor com 850k, kill credit + lastFight no save) + sim do descriptor (authority.worldBoss, bo/cagePool, 4 cages, boss retido). `test_roost_graveborn.js` — asserts do wz/grid/bounds/spawn alinhados ao OTBM. Falha pré-existente fora do escopo: `crypt-spine` cid 51313 (weapondata) × 52332 (roost) — divergência de item já existente no HEAD.

---

## 2026-11-27 — Reward Shrine na cidade + ícones oficiais + Charm Expansion na Store

- **Reward Shrine no modal CIDADE**: novo card entre Reward Chest e Forje (ícone oficial da Reward Shrine) que abre o modal de recompensa semanal a qualquer momento — inclusive quando já coletado, pra consultar o cronograma. Enquanto houver recompensa disponível no server save, o "!" aparece no card, no botão CIDADE da topbar e na linha do dia dentro do modal.
- **Ícones oficiais**: os assets vieram do CDN oficial da store/cliente (static.tibia.com via cache e weserv) — XP Boost substitui o ícone antigo nos dias de bônus de EXP; os packs de VIP passam a usar as coroas oficiais de Premium Time (30/90/360 por tamanho de pack); o 3º slot de prey usa o ícone oficial de Permanent Prey Slot.
- **Charm Expansion (Store → Extras, 450 Tibia Coins)**: produto por conta, compra única. Oficial: conta free associa charms em até 2 criaturas, VIP em até 6, Charm Expansion remove o limite. Implementado o limite que faltava — `charmMaxActive`/`charmActiveCount` no cliente (cyclopedia) e `authAssignCharm` no engine com `maxActive` (2 free / 6 VIP / ∞ expansion), enforced também no `charmInstanceOp` das instâncias. Remover associação continua grátis; quem já tinha mais de 2 associações não perde nada — só não associa novas até ficar abaixo do limite ou comprar a expansão.
- **Compra atômica**: `buyCharmExpansion` nos dois storages — JsonStore (débito NT→coins + `cosmetics.charmExpansion=1` numa operação) e MySQL (UPDATE único com guarda de saldo e de já-desbloqueado). 409 em re-compra ou saldo insuficiente; ledger registra `ref: "charm-expansion"`.
- **Nova aba "Extras" na Store**: abriga o Charm Expansion (e produtos avulsos futuros), com estado "Desbloqueado" após a compra.
- **Teste**: `node tools/test_charm_expansion.js` — 12 asserts: catálogo expõe 450 TC, 409 sem saldo, checkout+simulate creditam, compra debita e marca cosmetics, 409 na re-compra e `/api/me` reflete o desbloqueio.

---

## 2026-11-27 — Recompensa diária: cronograma semanal por conta

- **Por conta, não por personagem**: a marca de coleta migrou de `p.dailyRewardDay` (por char) para `cosmetics.weeklyRewardDay` (conta). Uma coleta por server save vale para a conta inteira; sem coletar, o próximo save substitui (não acumula — como antes).
- **Cronograma semanal** (`WEEKLY_REWARDS` no server, segue o fuso do server save):
  - domingo: 1.500 cargas de Lasting Exercise Weapon (vão para o char que coleta — a arma escolhida define o skill)
  - segunda e quarta: 10 Prey Wildcards no pool compartilhado da conta (`cosmetics.preyCards`)
  - terça: bônus de EXP ×1,25 por 1h de caça (`p.expBoost`) — todos os chars da conta
  - quinta: 500 cargas de Lasting Exercise Weapon
  - sexta: bônus de EXP ×2 por 30min de caça — todos os chars
  - sábado: bônus de Skill ×2 por 30min de treino (`p.skillBoost`) — todos os chars
- **Drain correto do bônus de EXP**: o relógio só corre em HUNT (`auth.kind==="hunt"` no engine; `!boss && !worldBoss && !questId && !pvp` no cliente). Boss, quest, PvP, treino e templo não consomem o bônus.
- **Drain correto do bônus de Skill**: o relógio só corre dentro da área de treino — `advanceTrainingPlayer` no servidor cobre os primeiros ms de cada janela de checkpoint (hits além do saldo saem sem multiplicador); `academyTrainingTick` espelha por golpe no cliente.
- **Modal semanal**: grade com os 7 dias (hoje destacado, "coletado" quando marcado), cartão do prêmio do dia, seletor de arma só nos dias de exercise e linhas com o tempo restante de boosts ativos; painel de detalhes do char mostra "Bônus EXP/Skill ×mul · Nmin".
- **`expBoost`/`skillBoost` são server-owned**: entram em `PROTECTED_SAVE_KEYS` — o save do cliente não restaura tempo já drenado.
- **Compat**: `dailyRewardDay` nos chars permanece como marcador "cinto-e-suspensórios" do coletor dentro do patch da instância; endpoints `/api/training/daily-reward` e `/api/training/daily-claim` mantidos (payload do claim aceita `weapon`, exigida só em dias de exercise).
- **Teste**: `node tools/test_weekly_daily_reward.js` — sobe o server real em JsonStore temporário e exercita status, claim por tipo, marca da conta, +10 wildcards no pool, boost nos dois chars da conta e 409 no re-claim e no claim pelo outro char (22 asserts).

---

## 2026-11-27 — Pouch→mochila falhava com "mochila cheia" tendo espaço

- **Sintoma**: arrastar uma stack da Loot Pouch para a mochila falhava com "Não foi possível mover (mochila cheia, CAP ou item ausente)" mesmo com slots e CAP livres.
- **Causa**: `authItemNeedsBagInstance` (servidor) e `itemUsesInstances` (cliente) tratavam **qualquer** `s` truthy como item que ocupa 1 slot por instância. Itens com `s` de categoria de UI — `ultimate-mana-potion` (`s:"potion"`), `vexclaw-talon`/`some-grimeleech-wings` (`s:"loot"`) — passavam a exigir uma instância por unidade: uma stack de 177 potions pedia 177 slots na backpack de 20 → sempre falhava (e cada unidade instanciada ocuparia um slot real).
- **Fix**: a regra agora cobre só slots equipáveis (`weapon/armor/legs/helmet/boots/shield/ring/amulet/backpack/quiver`) — `AUTH_INSTANCE_SLOTS` no servidor e `ITEM_INSTANCE_SLOTS` no cliente, espelhados. Potions e creature products voltam a empilhar (1 slot por tipo); armas, armaduras e acessórios com tier/charges/imbuements continuam por instância.
- **Validado**: dados reais da Kina — as 64 stacks da pouch movem integralmente (antes `ultimate-mana-potion` ×177 falhava); `sanguine-blade`/`arcanomancer-regalia`/`backpack` seguem instanciados; `might-ring` (charge-stackable), `flash-arrow` (ammo), `lost-soul` (loot) seguem empilháveis.

---

## 2026-11-27 — Boss bar exibe apenas o boss

- **Sintoma**: a boss bar mostrava nome/HP de summons e monstros da sala — na fase das Soulcages do Bonelord's Phylactery a barra exibia "Scarith's Soulcage" e afins.
- **Causa**: `drawBossBar` (game/js/render.js) tinha dois caminhos errados — (1) o fallback `combat.mobs[0]` quando `combat.boss` existe mas nenhum mob carrega a flag `boss` (toda luta com `pendingBoss`: Phylactery fase das cages, Adventurer Group fase dos membros) exibia o primeiro mob da sala, que podia ser cage, spirit, an-eye ou bone-barrier; (2) `mobs.find(m => m.boss)` aceitava qualquer mob flagado — summons do Grand Master Oberon nascem com `boss:true`/`bossHelper:true` e podiam tomar a barra.
- **Fix**: a seleção agora prefere o mob cujo id/slug corresponde ao `combat.boss.id` (`boss-<id>`, `<id>` ou slug do seed do servidor), com fallback apenas para mobs `boss:true` que não sejam helpers/summons (`bossHelper`, `hatredSummon`, `spiteTrash`, `maliceTrash`, `echoMinion`, `megaAspect`). Sem mob de boss válido a barra fica oculta — em vez de mostrar um monstro da sala.
- **Preservado**: mini bosses de hunt (`bossMobs`, flag `boss:true`) continuam aparecendo na barra — são bosses legítimos.
- **Validado**: simulação da seleção em 7 cenários — fase 1 do Phylactery (barra oculta), fase 2 (boss correto entre dragons/eyes), helper do Oberon listado antes do boss (boss vence), miniboss de hunt (mantido), trash flagado antes do Megalomania (boss vence), sprite slug ≠ bossId (match por `boss-<id>`) e seed do servidor (match por slug).

---

## 2026-11-27 — Tracking de itens de addon e montaria (moldura + descrição)

- **Moldura verde nos itens de addon**: todo item que serve de custo em receita de addon do NPC Addoner agora aparece com moldura verde (mesmo estilo 3D das molduras de classificação de forja) na mochila, loot pouch, stash, loot da hunt, reward chest e cyclopedia.
- **Moldura azul nos itens de montaria**: todo custo de receita de montaria do Lothar — incluindo catalisadores como a gryphon-mask — aparece com moldura azul.
- **Descrição no tooltip**: cada item cosmético mostra o que desbloqueia e onde trocar — ex.: "Addon 1 do outfit Citizen — NPC Addoner", "Montaria Crystal Wolf — NPC Lothar". Itens que servem a mais de uma receita listam todas (addons em verde, montarias em azul, outfits em dourado); catalisadores exibem "(não consumido)".
- **Implementação**: `cosmetic-npcs-data.js` deriva `COSMETIC_ITEM_USES` (slug → receitas) dos `COSMETIC_NPC_RECIPES`; `cosmeticItemUse()` em `cosmetic-npcs.js` resolve nomes via `APP_OUTFIT`/`APP_MOUNT`; `itemClsBorder` devolve `cos-addon`/`cos-mount` quando o item não tem moldura de forja (cls ≥ 2 vence); `itemTip` adiciona as linhas coloridas. Prioridade addon > montaria > outfit quando o mesmo item serve a mais de um tipo.

---

## 2026-11-27 — Salas de boss: spawn fora da área transitável (cerca de FOV)

- **Sintoma**: na sala do Bonelord's Phylactery (Roost of the Graveborn) o jogador só conseguia andar alguns SQMs — o resto da sala parecia piso bloqueado.
- **Causa**: a janela de câmera 21×13 central do mapa é usada como cerca de movimento em `huntMapBlocked` quando a hunt não tem `noFovBound`. As 5 salas da Roost têm 25–38×25–32 SQMs; o spawn do Bonelord (local y=19) caía **fora** da cerca (y≤18) — o jogador nascia num SQM "bloqueado" e só conseguia dar meia dúzia de passos. Mesmo bug da Hat of The Mad; o servidor nunca aplica fov (só paredes do OTBM), então era desync client-only.
- **Auditoria**: 6 salas `cat: "boss-room"` tinham o spawn fora da cerca — bonelords-phylactery, vladrukh, mimar-haffar, goshnars-cruelty, sugar-daddy e sugar-mommy. Todas estavam quebradas do mesmo jeito; as demais salas de boss tinham áreas externas inalcançáveis onde mobs podiam nascer e "sumir".
- **Fix (game/js/otbmhunt.js)**: `cat: "boss-room"` agora implica `noFovBound` no loader — numa arena de boss a colisão é toda do OTBM (igual ao servidor); a janela de fov continua sendo só câmera. Resolve as 6 salas quebradas e a classe inteira de salas futuras. Hunts normais mantêm a cerca (o mapa OTBM inclui cenário decorativo fora da área jogável).
- **Validado**: simulação do pipeline completo (OTBM → `huntMapFromOtbm` → `huntMapBlocked`) — as 5 salas da Roost têm spawn livre e componente conectado; `test_roost_graveborn.js` ganhou asserts da cerca (incluindo sanidade: sem a regra o spawn da phylactery fica cercado).
- **Achado separado (não corrigido)**: `magma-bubble-room` tem spawn dentro de parede do OTBM e quase nenhum SQM transitável no mapa — bug de dados do mapa, mas o boss está marcado `unavailable` ("EM BREVE"), então não afeta jogadores hoje.

---

## 2026-11-27 — Freezes periódicos do servidor (worker de instâncias ociosas)

- **Sintoma**: o jogo dava "freezadas" periódicas — todos os clientes parando de receber resposta por frações de segundo a alguns segundos, no local e na VM.
- **Causa**: o instance worker, que avança a simulação das instâncias de abas fechadas, clama até 50 instâncias em sequência a cada 1s. Cada claim podia queimar até 400ms de step síncrono no event loop (catch-up de tempo offline) e, na sequência, uma transação pesada: UPDATE em cada personagem, extração de pouch/forge pro inventário da conta, propagação de gold e crédito de guild tasks — tudo dentro da mesma txn a cada claim, toda vez que o catch-up gerava loot. Um punhado de instâncias ociosas bastava para o lote travar o servidor por segundos a cada ciclo.
- **Fix (server/instance_worker.js)**: claims agora cedem o event loop entre si (`setImmediate`), o ciclo inteiro tem budget de wall-clock (400ms — o resto volta na próxima volta, já que a fila ordena por cursor mais atrasado), e o budget de step por claim cai de 400ms → 150ms (mesmo do tick).
- **Fix (server/db.js `instanceWorkerClaim`)**: o tail pesado passa a rodar só no terminal ou a cada ~30s por conta (`AUTH_WORKER_PERSIST_MS`, min 5s). Claims intermediárias só atualizam o blob + cursor; `taskKills` de guild acumulam num mapa pendente e entram inteiros no próximo persist (mesmo molde do `hot.taskKills` do tick PvP). `blessSpent`/`_pouchDirty`/`_forgeDirty` ficam no blob entre persists e o flush aplica o acumulado de uma vez.
- **Validado no MySQL local**: claim 1 heavy → claim 2 light (versão sobe, zero writes de char, kills acumulam) → claim 3 heavy (pendings mergeados na projeção e creditados). `test_instance_checkpoint_cursor` e `test_idle_online_parity` verdes.
- **Env knobs**: `AUTH_WORKER_STEP_BUDGET_MS` (150), `AUTH_WORKER_CYCLE_BUDGET_MS` (400), `AUTH_WORKER_PERSIST_MS` (30000).

---

## 2026-11-27 — Brain Head e Cerebellum parando de andar

- **Sintoma**: Brain Head e os 8 Cerebellum — monstros oficialmente estáticos — se movimentavam pela sala.
- **Causa**: o movimento dos mobs é dirigido pelo `monsterThinkStep` do cliente (posições ficam no `visualKeys` do merge, o servidor não sobrescreve), e dois buracos faziam eles andarem: `monsterSpeedPts` tratava `speed: 0` como falsy e caía no fallback de 100, e nada respeitava a flag `mob.noMove` (a mesma que o engine usa e que os snapshots já traziam).
- **Fix**: `monsterSpeedPts` honra `speed: 0` explícito (mi.speed ou def.speed), e `monsterThinkStep` retorna cedo para `mob.noMove || speed <= 0` — o monstro só encara o alvo e ataca do SQM. `noMove: true` marcado no boss e nos Cerebellum no spawn cliente (offline/solo). Efeito colateral positivo: Annihilator demons e o Pillar of Dark Energy, que também chegavam com `noMove` mas andavam pelo mesmo bug, ficam estáticos agora.

---

## 2026-11-27 — Tela preta quando o lease da conta está em outra aba

- **Sintoma**: jogador via a interface (menus, painéis) mas a área do jogo ficava 100% preta, no Edge e no Chrome. Causa: o `loop()` retornava antes de renderizar quando `accountLeaseAllowsSimulation()` era falso — a simulação pausava **e** a cena nunca era desenhada. Bastava o lease estar preso em outra aba/dispositivo (409 em `/api/lease/acquire`) ou órfão de uma sessão que caiu.
- **Fix cliente**: a cena continua desenhada congelada (`dt=0`) — cidade, academia ou combate. O pause é de simulação, não de imagem.
- **Retry passivo fora de combate**: aba pausada na cidade/templo não tinha quem revalidasse o lease (a recovery só existia dentro de combate autoritativo). Agora, após o `heldUntil` do holder expirar, a aba tenta `accountEnsureLease` de novo — **sem takeover** (`noTakeover`): não rouba o lease de um dono legítimo; quando ele fecha a aba e o TTL expira, esta volta sozinha. O `/api/lease/takeover` do servidor é incondicional — sem esse guard o retry automático geraria ping-pong de lease entre abas.
- **Banner Reconnect**: o evento `tibia-idle-lease-lost` agora exibe o banner "Sessão online perdida" (antes era só um toast rápido); `accountLeaseApply` o esconde quando o controle volta. Só UI — não marca `SERVER_CONNECTION_OFFLINE` para não disparar auto-reconnect/reload em loop contra o dono legítimo.

---

## 2026-11-27 — Party quests: metade da sala intransitável (cerca de FOV)

- **Hat of The Mad**: só a metade de baixo da sala era pisável — `huntMapBlocked` usava a janela de câmera 21×13 central (local y13–25) como **limite de movimento**, bloqueando a metade de cima da sala (y8–18). Mobs nasciam lá normalmente (o servidor nunca aplicou FOV — `questMapBlockedCells` usa só paredes/footprint) e ficavam inalcançáveis, parecendo "sumir".
- **Fix**: `noFovBound: true` na quest — a câmera continua 21×13, mas a colisão passa a vir só das paredes do OTBM (paridade cliente×servidor). O campo agora é copiado do `QUEST_DEFS` para o descriptor da hunt (`game.js`), coisa que o `otbmhunt.js` já respeitava.
- **Yalahar Quest**: mesmo bug latente (laboratório desce até local y26, FOV parava em y21) — corrigida junto. Annihilator já era coberta pelo caminho `walkFloors`.
- Regressão: `test_hat_of_the_mad.js` agora valida `huntMapBlocked` com e sem `noFovBound` (metade de cima caminhável, bordas seguem bloqueadas).

---

## 2026-11-27 — Guild War: reconexão devolve o controle de imediato

- **Rejoin na guerra já funcionava** (aba fechada → instância PvP tem prioridade no `resolveInstanceRow`, boot resume e `pvpBackgroundSync` reentra sozinho), mas o **controle não voltava**: o char ficava em `AI_HARD` até o primeiro input — e, enquanto a IA do servidor o movia, o cliente mostrava o próprio char congelado e "teleportava" de volta ao assumir.
- **Fix engine (`pvp-ai.js`)**: presença que retorna após ausência confirmada (`_aiOffline` — só seta quando a aba realmente fechou; AFK com aba aberta não passa) transiciona direto para `HUMAN_RETURNING` → `HUMAN` após a graça de 500ms, sem exigir input.
- **Fix cliente (`game.js`)**: o próprio char sob `AI_HARD`/`HUMAN_RETURNING` segue a célula autoritativa como os demais (`pvpRemoteEnt`) — nada de self congelado nem snap de posição ao devolver o controle.
- Regressão em `test_pvp_ai_control.js`: fechar e reabrir a aba devolve o controle sem input; AFK online continua exigindo confirmação.

---

## 2026-11-27 — 8 mini bosses a 0,01% nas hunts

- **8 minibosses com 0,01% por slot** (peso 1/10001, convenção Mawhawk/Ugly Monster; nascem `boss:true` → loot no Reward Chest): Lizardstown → **Battlemaster Zunzu**, The Void → **Burster**, Draken Walls → **Chizzoron the Distorter**, Elfs Yalahar → **Dharalion**, MOTA Extension → **Furyosa**, Book World → **Sir Leopold**, Banuta Deeper → **The Welter** e Elder Wyrm Darashia → **Tyrn**. Todos aparecem na seção MINI BOSSES do modal de hunts.
- **Fichas novas fora do dump Canary**: `burster` (10.000 hp/exp, melee físico até 800, Energy Beam, imune a energy — sprite = looktype 878 do Breach Brood) em `the-void.js` e `sir-leopold` (looktype 1847, pose de addon `py=3`, cores oficiais; sheet 9×4@64 renderizada via `tools/build_sir_leopold_sheet.py`) em `book-world.js` — ambos também registrados no MONSTERS do servidor via `registerMonsters` + entrada em `canarymonsters.json`.
- **Itens de loot novos**: `colourful-quill` (cid 51421, Yasir/Fiona 110.000) e fichas faltantes no `gamedata.js` — `cornucopia`/`silver-raid-token`/`sun-mirror` (sem comprador NPC → sell 0) e `hydra-egg` (500). Ícones renderizados do DAT 15.x.
- **Banuta Deeper restaurada no modal**: a hunt existia em `GAMEDATA` mas sumiu da seção HUNTS 100–250 (`hunt-sections.js`) — reinserida.
- **Paridade engine**: `mota-extension` e `book-world` (estáticas em `HUNTS`) receberam `bossMobs`/`spawnWeights`; as demais 6 hidratam via descriptor (`captureAuthHuntDef`). Engine agora também carrega `the-void.js`/`book-world.js` para registrar os monstros novos.
- **Pale Count / "Vampires Edron" adiado**: a hunt não existe mais no jogo (foi removida da lista); o The Pale Count ficou fora deste lote.
- Teste novo `tools/test_minibosses.js`: bossMobs + soma 10001 nas 8 hunts, fichas cliente×engine, sheets/ícones/loot, paridade estática e taxa real do `pickHuntSpawnSlug` (~0,01%).

---

## 2026-11-27 — Fix: Protector não aumentava o Shielding

- **`effSkill`/`stanceSkill` ignoravam `shieldPct`**: as stances 15.25 aplicavam `meleePct` (Blood Rage) e `distPct` (Sharpshooter) na skill efetiva, mas o `shieldPct` do Protector (+30% sobre o total, oficial) nunca entrava — a "Escudo" do painel, a mitigação local (`playerMitigationPct`) e o boost de cura de knight (`shielding/4` como ML) ficavam sem o bônus. `playerDefense`/`gearTotals` aplicava o percentual à parte, o que dobraria o bônus após o fix — a aplicação manual foi removida (mantido o `shieldPercent` de buffs como Virtue of Harmony).
- **Paridade no engine**: `stanceSkill` passou a aplicar `shieldPct` internamente (espelhando o `effSkill`) e os dois consumidores (`playerMitigationPct`, `playerMeleeDefense`) deixaram de aplicar à mão — mesma matemática, sem double-count.
- **Cura de knight com Shielding no servidor**: `spellValues` (modo "magic") agora soma `floor(stanceSkill(p,"shield")/4)` no ML de heals de knight — paridade com o cliente (spells.js) e com o boletim 15.25 ("curas escalam com Magic Level e Shielding"); com Protector ativo a cura sobe junto.
- `stanceSkill` e `playerMeleeDefense` exportados para teste; `test_server_stances_monk` ganhou asserts (60 → 78 com Protector, defesa autoritativa e cura), `test_changes` cobre `effSkill`/`playerDefense` no jsdom.

---

## 2026-11-26 — Mini bosses nas hunts + Ugly Monster na Cobra Bastion

- **Ugly Monster na Cobra Bastion**: spawn raro de 0,01% por slot (peso 1/10001 — mesma convenção do Mawhawk), nasce com `boss:true` e o loot vai pro Reward Chest. Ficha do dump Canary (10.000 hp, 1.000 exp) com os 8 equipamentos Cobra.
- **Modal de hunt exibe "MINI BOSSES"**: hunts com `bossMobs` mostram os cards dos mini bosses (HP/Exp/resistências/loot) numa seção própria abaixo dos monstros — Cobra Bastion (Ugly Monster), Falcon Bastion (4), Roshamuul (Mawhawk) e as 3 Gnomprona (Plunder Patriarch).
- Reparos pré-existentes em `test_hard_hunts_cobra`: cache-busts hardcoded (`catacombs-align-v1`, `cobra-loading-v17`) generalizados — já falhavam no HEAD.

---

## 2026-11-26 — Fix: timer da sessão "quebrando" em saltos de ~4s

- **Sessão pulava de 4 em 4 segundos online**: o analyser exibia `stats.time` — o relógio autoritativo do servidor, que só refresca quando um tick roundtrip completa (`ONLINE_AUTH_TICK_MS` 200ms em rede saudável; segundos sob carga). Entre merges o timer congelava e saltava o intervalo inteiro de uma vez — parecia a sessão travando.
- **Fix**: o merge de `incoming.stats` carimba `stats._timeAt` (game.js) e `otcAnalyserDuration` interpola `stats.time + (agora − _timeAt)` enquanto o combate autoritativo roda (analyzers.js). Clamp de 60s + guarda `instanceFinished`/`bossDefeated`/`ended`/`onlineAuthorityCombat()` evitam contar a mais quando a instância realmente parou ou outra aba assumiu o lease. Taxas (XP/h, kills/h) suavizam junto.
- Reparos de testes pré-existentes: `test_damage_analyser`, `test_online_supplies_analyser` e `test_loot_coins_analyser` travavam em cache-busts hardcoded (`?v=` antigos — já falhavam no HEAD); asserts generalizados. **Pendente**: `test_online_supplies_analyser` expõe falha real pré-existente — "EK com potion de vocação errada precisa cair no fallback de mana" (drift de supply no engine, não investigada aqui).

---

## 2026-11-26 — 3º slot de Prey por 350 Tibia Coins

- **Custo do 3º slot permanente mudou de 50 Prey Cards para 350 Tibia Coins**: `store.buyPreySlot` e `db.buyPreySlot` (JsonStore + MySQL) agora debitam coins em vez de `cosmetics.preyCards` — um único UPDATE atômico que gasta `coins_nt` primeiro e completa com `coins` (mesma regra de toda compra de STORE), marcando `preySlot` só se a conta ainda não tiver. Catálogo expõe `preySlotCoins: 350` e a aba Preys mostra o preço em TC.
- **Botão do slot bloqueado leva à Store**: no modal de Prey, o botão permanente (prey_perm_test) não compra mais localmente — fecha o modal e abre a STORE direto na aba Preys. A compra local de 250k gold (`preyBuyPermanentSlot`, regra da casa) foi removida; a liberação oficial é exclusivamente por TC e vale para a conta inteira (`cosmetics.preySlot` → `ensurePrey` destrava o slot em todo char). O slot temporário gratuito segue igual.
- Testes: `test_store` e `test_account_wardrobe` cobrem o débito NT-first (coins_nt 100 + coins 300 → compra por 350, restam 50 coins), recompra recusada, saldo insuficiente e cosmetics serializado em string. Fix pré-existente: `test_store` ainda procurava a aba "sell" (renomeada para "vouchers").

---

## 2026-11-26 — Fixes: Sell All online, sprites Stag Bastion e admin RMT

- **Sell All / auto sell online ignorava loot de 7 conteúdos antigos**: `brain-head-boss`, `tentugly-boss`, `dream-courts-bosses`, `ratmiral-boss`, `pirat-lower`, `the-void` e `umbral-creation` registravam itens em `GAMEDATA.items` no cliente mas nunca entraram no merge do `authoritative_engine` — a pouch acumulava drops "vendáveis" sem preço no servidor (maxxenius-head 500k, plagueroot-offshoot 280k, alptramun's-toothbrush 270k, ratmiral's-hat 150k, crunor-idol 30k, ornate-locket 18k, golden-skull, energy-vein, umbral items etc.). Os 7 arquivos entraram no merge e o Sell All passa a precificá-los.
- **Ordem do merge reordenada para a sequência de `<script>` do index.html** ("último escritor vence"): carregar os 7 no fim fez o servidor divergir do cliente em slugs compartilhados — potions (sell 1→0 via bashmuul/mimar), onyx-chip (500→0 via azzilon), death-toll (1000→0 via feast-of-souls). `feast-of-souls.js` saiu do bloco sequencial (estava duplicado com o loop — `const` top-level quebrava a 2ª execução no sandbox e deixava o death-toll do brain-head valendo). Auditoria client×engine: **0 divergências novas** e 8 itens dream-courts antes divergentes (living-armor, phantasmal-axe, ring-of-souls...) agora batem com o cliente.
- **Sprites Stag Bastion coloridas**: as sheets dos 3 Raubritters renderizavam como silhueta branca — as outfits 15.x (looktypes 1900/1901/1902) têm camada base grayscale que o cliente oficial recoloriza pela máscara. `tools/colorize_raubritters.py` recompos as sheets com as cores oficiais do staticdata 15.x (skirmisher h94/b19/l3/f19, marksman h94/b19/l118/f2, chastener h94/b19/l21/f78) — geometria byte-idêntica, `ASSET_VERSION` bump. Night-harpy e court-warlock auditados: camada única pintada, já corretos.
- **Broken Mitmah Chestplate** sell/npcSell 0 → **85.000** (Yasir oficial); necklace 210 / crystal 280 / splintered-gem 225k já estavam certos.
- **admin-rmt.js não executava**: `RMT_KYC_ST` declarado `const` em dois scripts (rmt-ui.js + admin-rmt.js) — SyntaxError derrubava o arquivo inteiro no carregamento. Renomeado para `ADMIN_RMT_KYC_ST`.
- Testes: `test_rootkraken` ganha a lista de catálogo na ordem do engine + try/catch por patch; `test_dark_thais` deixava de ser flaky (pack 8–10 re-sorteado podia repor regulares junto do fixed-2 — pack fixado em 10 no trecho do respawn).

---

## 2026-11-26 — Novo boss 400+: The Rootkraken + quest The Rise of Podzilla

- **The Rootkraken** entra no fim da seção BOSSES 400+ (depois do Dragon Pack): boss final da "The Rise of Podzilla" (update 13.40, Archfoe) — ficha completa do dump Canary verbatim (360.000 hp, 600.000 exp, looktype 1765, cooldown 20h, loot oficial de 29 drops). Requisito enforced: nível 400 + kill do **Doctor Marrow** + concluir a **Missão 1** (1500 kills em Podzilla Bottom).
- **Mecânica oficial "Root Deep"**: cada jogador tem um contador que começa em **100** e cresce sem teto — o dano SOFRIDO escala `contador/100` (aplicado em qualquer fonte de dano, cliente e servidor). A sala mantém até **9 Rotten Plant Thing** vivas; não mortas transformam **Rotten → Angry → Frenzied**, e golpe recebido de Frenzied aumenta o contador do alvo. Rampas/Writhing Mass da luta real não implementadas (simplificação documentada — o idle não explora a sala). **DESIGN CALLs** (fontes oficiais descrevem o comportamento, não as taxas): +25/8s passivo, +25 por golpe de frenzied, spawn 1/9s, transformação 20s por estágio, stats das plants (24k/34k/45k hp — adds de boss 400+).
- **3 criaturas novas** ausentes do dump: `rotten/angry/frenzied-plant-thing` com fichas em `game/js/rootkraken-boss.js` (`registerMonsters` no servidor) e sheets 9×4 @64px geradas dos looktypes **1767/1768/1769** do DAT (carniphila verde/amarela/azul — pixel-diff vs o guia oficial).
- Sala `rootkraken.otbm` 44×37 z=7 (publicada byte-igual de `beta-maps/`): playerspawn {1030,1038,7}, bossspawn {1030,1029,7}, centermap {1030,1034,7} — componente de 378 sqm conectados. `tools/import_rootkraken_assets.py`: tile 48104 (ground walkável), ícones de item, catálogo RME.
- **Quest "The Rise of Podzilla"** (QUEST_DEFS, worldQuest, `renderDetail` próprio — padrão Make Believe): M1 = `MISSION_DEFS["podzilla-bottom"]` counter kills ×1500 → `completeReward.bossAccess` libera o boss; M2 = kill do Rootkraken → **outfit Rootwalker addon 1+2** (wardrobe rootwalker-m 1774 / rootwalker-f 1775 + cosmetics da conta, claim 1x/conta em `missionsDone["rise-of-podzilla:outfit"]`).
- **Itens novos** (todos com sprite + cid + preço oficial): fish-eye Yasir **500.000**, root-tentacle Yasir **300.000**, amber **20.000** (NPC value), strange-inedible-fruit (item de quest do outfit) → sell 0. **Fix**: as 8 armas amber (slayer/greataxe/bludgeon/sabre/axe/cudgel/crossbow/kusarigama) ganham cid e sell/npcSell **0** — NPC value oficial 0, sem comprador (padrão Moonsilver/dragon-scale). Poções/gems compartilhadas não reprecificadas (paridade com mimar-haffar).
- The Rootkraken entra no **DAILY_BOSS_POOL**. Teste: `tools/test_rootkraken.js`.

---

## 2026-11-26 — Nova hunt 400+: Podzilla Bottom

- **Podzilla Bottom** entra na seção HUNTS 400+ (última da seção, depois de Nimmersatt's Breeding Ground): a fossa submarina das quaras com **Quara Looter** (11.500 hp), **Quara Plunderer** (13.500 hp) e **Quara Raider** (12.500 hp) — respawn de **8 a 12** por onda (34/33/33).
- Mapa `podzilla_bottom.otbm` 48×50 z=7 (publicado byte-igual de `beta-maps/bossesroom/`): spawn do jogador no centróide caminhável {1031,1038,7} e zona de respawn {1022,1032}–{1040,1043} (19×12, 197 sqm caminháveis, todas conectadas — componente de 312 sqm).
- Loot: tabela do dump Canary mantida verbatim (19 itens). Creature products novos com preço oficial Yasir: amber souvenir 850, resinous fish fin 1.250, mantassin tail 280, quara pincers 410; as três sementes preserved (light blue/violet/purple) são itens de quest sem comprador NPC → sell 0. A wiki lista drops que o dump não tem (ring of orange plasma, spellbook of mind control, quara eye, demon shield, demonrage sword) — não incluídos, documentado.
- **Fix de preço**: necklace of the deep agora vende por **3.000** (Rashid) — o registro antigo da hunt Deathlings zerava o valor.
- `tools/import_podzilla_assets.py`: 41 sprites de tile + 32 patterns + 6 ícones de item novos. Teste: `tools/test_podzilla.js`.

---

## 2026-11-26 — Nova party quest 30+: Hat of The Mad

- **Hat of The Mad** entra na seção PARTY QUESTS (level 30+ — design call próprio, quest no molde das party quests clássicas): entre na sala do mago louco com os seus **4 personagens da conta** e sobreviva às 5 waves. Sem boss — a quest completa quando a última wave é limpa.
- **5 waves de composição fixa** (novo campo `waves` no genérico de questWaves — listas exatas de slugs, sem sorteio do pool): (1) 5 orc-spearman + 3 orc-warrior; (2) 2 rotworm + 2 bonelord + 3 minotaur-archer + 3 minotaur-mage; (3) 4 minotaur + 2 minotaur-guard + 2 minotaur-archer; (4) 2 minotaur-guard + 2 minotaur-mage + 1 dragon + 1 fire-devil; (5) 1 giant-spider + 1 dragon + 3 fire-devil + 1 fire-elemental.
- Novo campo `mobSpawnRange` (local {15..31, 8..17} — 165 sqm livres ao redor do centro): os mobs nascem na arena, não em cima dos jogadores (spawnRange dos players = 3×3 em volta do playerspawn {1032,1027,7}).
- **Recompensa automática por conta viva** (novo `fixedRewards` + `goldReward`, sem modal de escolha): 1× Hat of the Mad + 1× Devil Helmet no Reward Chest + 5.000 gold direto no saldo da conta. Uma vez por personagem.
- Sala `hat_of_the_mad.otbm` 49×39 z=7 (byte-igual de `beta-maps/quests/`, bounds 1010..1058 × 1014..1052, componente de 197 sqm conectados). `tools/import_hat_of_the_mad_assets.py`: 6 sprites de tile novos (2119/2122/2127/2814/2821/2927), 10 patterns, catálogo RME atualizado. Teste: `tools/test_hat_of_the_mad.js`.

---

## 2026-11-26 — Sala do Ratmiral Blackwhiskers remodelada

- **Ratmiral Blackwhiskers** (BOSSES 250+): `ratmiralroom.otbm` (21×13) substituído por `ratmiral_room.otbm` (52×38, z=7, bounds 1013..1064 × 1017..1054) — publicado byte-igual de `beta-maps/bossesroom/`; o arquivo antigo fica no disco sem uso.
- Playerspawn {1038,1037,7}, bossspawn {1038,1031,7} — ambos caminháveis e conectados (componente de 203 sqm; área caminhável total 272 sqm em 1024..1052 × 1028..1040).
- `otbmBounds` removido da hunt def (o `.otbm` novo já é o recorte da sala — o campo cropparia o mapa). Mecânica de adds intacta: a cada ~12s até 4 Elite Pirat + 1 Mister Catkiller (`ratmiralBossTick`).
- Todos os 89 tile ids do mapa novo já tinham sprite + catálogo RME — nenhum asset importado. Teste novo: `tools/test_ratmiral_room.js`.

---

## 2026-11-26 — Novo boss 400+: Dragon Pack

- **Dragon Pack** entra no fim da seção BOSSES 400+: nome do Bosstiary do boss final da "20 Years a Cook Quest" (Nimmersatt's Breeding Ground, update 13.30, Archfoe) — 50.000 hp, 600.000 exp (tibiadb; a wiki.br diz 0 com disclaimer de dados imprecisos), cooldown 20h. Ausente do dump Canary: ficha oficial em `game/js/dragon-pack-boss.js` (looktype 1712 = mesmo outfit do Mega Dragon — sheet copiada; fire imune, earth 25; kit de fogo no molde do Mega Dragon). A mecânica oficial de 7 levers NÃO é implementada — boss-room simples como o Brainstealer/Magmaoid.
- Sala `dragon_pack_room.otbm` 49×38 z=7 (byte-igual de `beta-maps/bossesroom/`), playerspawn {1034,1037,7}, bossspawn {1032,1029,7}, componente de 326 sqm conectados.
- Loot oficial completo (40 drops, mesma tabela do Dragon Hoard). **10 itens novos**: creature products Yasir — crystallized-blood 270k, exalted-seal 190k, gold-scaled-sentinel 380k; herald-s-insignia/wings (addons do outfit Draccoon Herald) → sem comprador, sell 0; 5 dragon scale armors ganham cid + sell 0 (NPC value oficial 0). Fix: broadsword agora vende por 500 (Nah'bob — era item clássico sem preço).
- `tools/import_dragon_pack_assets.py`: 1 sprite de tile novo (7739), 10 patterns, 5 ícones de item, catálogo RME atualizado. Teste: `tools/test_dragon_pack.js`. Também no Daily Boss pool.

---

## 2026-11-26 — Dark Thais (Mirrored Nightmare) com mapa novo + 11 pontos fixos

- **Dark Thais — Mirrored Nightmare** (SOULWAR 400+) migra para o mapa `dark_thais.otbm` (55×49, z=7, bounds 1007..1061 × 1015..1063) — publicado byte-igual em `game/maps/`. O `mirrored_nightmare_sw.otbm` antigo continua no disco, só não é mais usado pela hunt.
- Playerspawn {1029,1041,7}; zona de respawn e câmera = bbox caminhável {1018,1023}→{1049,1053} (32×31; células bloqueadas do retângulo são puladas pelo seletor). Mundo runtime 60×55, FOV 20×12 (padrão Soul War).
- **11 pontos fixos de respawn** (`otbmFixedSpawns`, mesmo mecanismo da Asura Palace): cada célula mantém 1 monstro extra com id `fixed-0..10` que respawna na mesma célula — onda = pack 8–10 + 11 fixos = até 21 mobs. Os 7 monstros, packs, taints e missão não mudam.
- `tools/import_dark_thais_assets.py`: 45 sprites de tile novos (todos renderizados do DAT, nenhum PNG manual), 26 patterns, 0 flags novas, catálogo RME atualizado.
- Fixes de testes pré-existentes descobertos no caminho: `test_mirrored_nightmare.js` (fiação nova + asserts antigos de mapa/missão/cache-bust, slice CRLF do game.js), `test_rotten_wasteland.js` (slices CRLF, contagem de células livres 69→81, enforced do boss, seção em hunt-sections.js), `test_goshnars_greed.js` (acesso Greed via Ebb and Flow, cooldown 16h, cache-busts genéricos). Teste novo: `tools/test_dark_thais.js`.

---

## 2026-11-26 — Nova hunt 400+: Nimmersatt's Breeding Ground

- **Nimmersatt's Breeding Ground** entra no fim da seção HUNTS 400+: Dragolisk, Mega Dragon e Wardragon (pesos 34/33/33), pack 8–10. Mapa `Nimmersatt's Breeding Ground.otbm` publicado byte-igual em `game/maps/nimmersatt_breeding_ground.otbm` (46×32, z=7, bounds 1010..1055 × 1016..1047). Playerspawn {1030,1030,7}; zona de respawn {1023,1024}→{1037,1037} (15×14 = 210 sqm, todas caminháveis e conectadas ao componente de 299).
- Stats/skills do dump Canary — exp oficial do dump: Dragolisk 5.050, Mega Dragon 7.810, Wardragon 5.810 (wiki diz 4.650/7.180/5.340 — mantido o dump). O wiki também lista ultimate potions e dragon-blood que o dump não traz — tabela do dump usada.
- Loot: 24 itens com sprite+preço. **7 creature products novos** com Yasir oficial: nimmersatt-s-seal 520, molten-dragon-essence 840, mega-dragon-heart 1.100, dragolisk-eye 690, dragolisk-poison-gland 475, wardragon-claw 550, wardragon-tooth 730 (cids 44743–44749, ícones 32×32 do DAT). dragon-tongue/prismatic-quartz/white-gem já existiam.
- `tools/import_nimmersatt_assets.py`: 10 sprites de tile (11016–11026/25112/25113, todos renderizados) + 13 patterns + catálogo RME. Teste: `tools/test_nimmersatt.js` (+asserts de "última da seção" atualizados em test_warzone9/test_moonstone_castle).

---

## 2026-11-26 — Novo boss 250+: The Mega Magmaoid + sala do Brainstealer remodelada

- **The Mega Magmaoid** entra no fim da seção BOSSES 250+: boss oficial do update 12.70 ("Too Hot to Handle", Dwelling of the Forgotten) — 104.000 hp, 80.000 exp, Archfoe, cooldown 20h, looktype 1413 (mesmo outfit do Magma Bubble — sheet reutilizada). Ausente do dump Canary: ficha oficial em `game/js/mega-magmaoid-boss.js` (earth imune, fire aproximado como imune — oficialmente ele se cura com fogo; energy 10, death −10; kit de fogo no molde do Magma Bubble). Loot **idêntico ao do The Brainstealer** (35 entradas, inclusive eldritch + gilded). Sala `mega_magmaoid.otbm` 31×29 z=7 (byte-igual do beta-maps), bossspawn {1025,1027,7}, playerspawn {1026,1032,7}, componente de 240 sqm conectados. Também no Daily Boss pool.
- **Sala do Brainstealer remodelada**: `the_brainstealer_room.otbm` (30×27 z=7) publicada por cima do `brainstealer.otbm` antigo; bossspawn {1025,1026,7}, playerspawn {1025,1033,7}, centermap {1025,1030,7}; `otbmBounds` removido (a sala nova já é o recorte).
- **Fixes de catálogo achados no processo**: `violet-gem` vendia a 1.000 no servidor (brainstealer-boss.js zerava por cima do Yasir 10.000 oficial) — corrigido; `gilded-eldritch-bow` e `gilded-eldritch-crescent-moon-spade` ganharam `cid` (36665/50170 — eram itens do loot sem registro).
- Importers: `tools/import_mega_magmaoid_assets.py` (4 sprites) + `tools/import_brainstealer_room_assets.py` (1 sprite, 36589 transparente — renderiza vazio no DAT). Teste: `tools/test_mega_magmaoid.js`.

---

## 2026-11-26 — Nova hunt 400+: Warzone 9

- **Warzone 9** entra no fim da seção HUNTS 400+ (Dwelling of the Forgotten): Cave Chimera, Tremendous Tyrant e Varnished Diremaw (pesos 34/33/33), pack 8–10. Mapa `game/beta-maps/warzone_9.otbm` publicado byte-igual em `game/maps/` (32×25, z=7, bounds 1011..1042 × 1017..1041). Playerspawn {1027,1029,7}; zona de respawn {1022,1024}→{1028,1033} (7×10 = 70 sqm, todas caminháveis e conectadas ao componente de 149).
- Stats/skills/resistências do dump Canary — **atenção**: a exp oficial do dump é Tyrant 6.100 e Diremaw 5.900 (wiki diz 6.950/6.300; mantido o dump, como nas outras hunts).
- Loot: 52 itens com sprite+preço. 6 creature products novos (Yasir oficial): cave-chimera-leg 650, cave-chimera-head 1200, tremendous-tyrant-shell 740, tremendous-tyrant-head 930, varnished-diremaw-brainpan 750, varnished-diremaw-legs 670 (ícones 32×32 renderizados do DAT, cids 36781–36788).
- **Fix client×engine**: `warrior-s-shield` vendia a 0 no cliente (patch de deathlings) mas a 9.000 no servidor — restaurado o oficial 9.000 (Rock in a Hard Place) nos dois lados. Mesmo bug identificado em `warrior-s-axe` (0 no cliente / 11.000 no servidor) — ainda não corrigido.
- `tools/import_warzone9_assets.py`: 14 sprites de tile (36282–36293/36491/36497) + 37 patterns + catálogo RME, nenhum PNG feito à mão. Teste: `tools/test_warzone9.js`.

---

## 2026-11-26 — Timira: sala do boss nova (38×34)

- `beta-maps/bossesroom/timiraroom.otbm` publicado byte-igual em `game/maps/timiraroom.otbm` (38×34, z=7, bounds 1012..1049 × 1016..1049 — antes 18×16 em z=2). Bossspawn {1033,1029,7}, playerspawn {1033,1035,7}: ambos caminháveis e conectados (159 sqm alcançáveis). `otbmRoomBounds` removido (nenhum código o lia).
- `tools/import_timira_room_assets.py`: 19 sprites de tile novos + 28 patterns + catálogo RME. `tools/test_timira_room_return_critical.js` reescrito para a sala nova (+ BFS spawn→boss) — o teste estava quebrado desde que o mapa saiu de `beta-maps/` para `bossesroom/`.

---

## 2026-11-26 — Asura Palace: mapa novo 63×41 + respawns fixos

- **Mapa**: `beta-maps/asura_palace.otbm` publicado byte-igual em `game/maps/` (63×41, z=7, bounds 1010..1072 × 1016..1056). Playerspawn {1044,1034,7}; zona de respawn {1040,1030}→{1049,1040} (10×11, 110 sqm caminháveis e conectados). `walkFloors` removido (o piso 8230 do mapa antigo não existe mais e o novo é caminhável sem ele). `tools/import_asura_palace_assets.py`: 53 sprites de tile + 26 patterns + catálogo RME; 6493/6497 renderizam vazios no DAT → PNG transparente.
- **Respawns fixos (novo, genérico)**: `hunt.otbmFixedSpawns` — cada ponto mantém **1 monstro extra** além do pack (slug pelos spawnWeights), id `fixed-N` no cliente e na autoridade; ao morrer volta na próxima onda no mesmo SQM. Asura Palace: 8 aleatórios + 5 fixos em {1030,1041} {1030,1034} {1030,1028} {1036,1041} {1054,1042}. Os fixos nascem antes do pack (paridade cliente×servidor) e não contam no pack/spawnIds da autoridade.
- Teste: `tools/test_asura_palace.js` (mapa, zonas, tiles, loot, paridade de spawn e hidratação).

---

## 2026-11-26 — Fix: dança da Scarlett Etzel falhava com toque no timing certo

- **Causa**: o merge do snapshot online (`applyOnlineAuthorityState`, `game.js`) copiava toda chave do `state` do servidor para o combate local — e esse `state` é o combate do último checkpoint (autosave 20s), com `_scarlettPendingDirs`. Cada resposta de tick sobrescrevia a fila local: toque feito com o tick em voo sumia (servidor matava por "tecla perdida") e, se o checkpoint pegou a fila cheia, intents velhos eram reenviados e julgados contra a nota seguinte (morte por "sequência incorreta").
- **Fix**: o merge ignora chaves `_` (runtime/intents só do cliente — mesma proteção cobre Malice/PvP push) e o checkpoint não serializa mais a fila da Scarlett. Regressão em `tools/test_scarlett_qte.js`. Simulação de 200 danças no engine (tick 200–450ms, erro humano ±300ms) confirmou que o julgamento do servidor estava correto.

---

## 2026-11-25 — WhatsApp como canal de verificação (Cloud API oficial Meta)

- **`server/whatsapper.js`**: envio via `graph.facebook.com/{ver}/{phone_number_id}/messages` — template aprovado com `{{1}}` = código (fora da janela 24h só template entrega), `WHATSAPP_OTP_BUTTON` para botão "copiar código", fallback texto livre quando não há template, cota `WHATSAPP_DAILY_CAP` (cada msg cobra da Meta), `WHATSAPP_REAL=1` igual ao `MAIL_REAL`. Phone normalizado p/ E.164 (BR +55 default).
- **Vínculo de telefone**: `POST /api/account/phone/send` agora envia o código **no WhatsApp do próprio número** quando configurado — antes sempre ia pro e-mail. Falha na Meta → fallback automático pro e-mail; sem WhatsApp configurado o comportamento anterior se mantém.
- **2FA no login por WhatsApp**: novo `POST /api/login/2fa/whatsapp` — fallback do TOTP que só dispara se a conta tiver `phone_verified` (senão o invasor vincularia o próprio número). Máx. 3 envios por challenge, mesma coluna `tfa_code` do e-mail, rate-limit `login-2fa-wa` 6/10min. Respostas `need2fa` agora trazem `hasPhone` (login senha + OAuth → `?tfa=&hasPhone=1`).
- UI: botão "💬 Enviar código por WhatsApp" no card 2FA ao lado do e-mail; texto do card de telefone atualizado. Fix incluído: login 2FA destravado (`#acc-login-card` que faltava no HTML).

---

## 2026-11-25 — RMT exige verificação 18+ (CPF + PIX do próprio titular)

- **Gate de venda de TC**: `POST /api/rmt/requests` só aceita `verification_status='verified'` — pendente/reprovado/não verificado recebe erro dedicado (`KYC_PENDING`/`KYC_REJECTED`/`KYC_REQUIRED`).
- **Verificação no Payment Information** (`server/kyc.js`): CPF com dígito verificador real + data de nascimento (recusa menor de 18 já no servidor, status `rejected`/`UNDERAGE`) + consentimento LGPD registrado (versão, data, IP) + adapter de provedor (`KYC_PROVIDER`: `none` → análise manual do admin, `mock` → só TEST_SERVER).
- **Saque travado no próprio CPF**: com o gate ativo, a chave PIX precisa ser do tipo `cpf` e idêntica ao documento verificado — menor não consegue sacar para PIX de terceiro.
- **1 CPF = 1 conta**: unicidade por HMAC-SHA256 (`cpf_hmac` UNIQUE) — o CPF nunca é indexado em claro.
- Novos campos em `rmt_payment_profiles`: `birth_date_enc`, `cpf_hmac`, `kyc_checked_at`, `kyc_fail_reason`, `kyc_provider`, `consent_*` (todos sensíveis criptografados AES-256-GCM, sempre mascarados na API).
- **Admin**: fila "Verificação 18+ (KYC)" no painel RMT — lista perfis por status, aprova (`RMT_REVIEW`) ou reprova com motivo (`RMT_REJECT`), log auditado em `rmt_admin_logs`.
- UI do jogador: formulário com máscara CPF/nascimento, checkbox LGPD, badge de status e banner de bloqueio de venda. Rate limit extra `rmt-kyc` (8/h por IP — cada submissão custará uma consulta quando houver provedor).

---

## 2026-11-25 — Recuperar senha com OTP + cards translúcidos de login/2FA

- **Recuperar senha** ganhou o mesmo tratamento da verificação de e-mail: código em 6 caixas (colar inteiro, backspace, setas, Enter confirma), botão "Enviar código" com cooldown de 60s ("Aguarde (Ns)" → "Reenviar código"), status tipado (erro/sucesso/info) com shake nas caixas e ajuda anti-spam. Helpers `_otpHtml`/`_otpWire` compartilhados com a verificação de e-mail.
- **Login e 2FA** agora usam o mesmo card translúcido (`auth-card`: `rgba(13,16,23,.88)` + `backdrop-filter: blur(8px)` + borda dourada); botões sociais Google/Twitch/Discord renderizados dentro de cada card via `renderOauthButtons(host)` — sem o bloco duplicado abaixo.
- **Segurança — OAuth não pula mais o 2FA**: `oauthFinish` passa a criar o mesmo challenge efêmero (5 min / 5 tentativas) do login por senha quando a conta tem `totp_enabled`, e o callback redireciona `/?tfa=<ticket>`; o boot abre a tela de código direto. Vincular provedor numa conta já logada não re-desafia.

## 2026-11-25 — E-mail real em produção (Brevo) + limites anti-abuse

- `MAIL_REAL=1` faz o mailer enviar de verdade mesmo sob `TEST_SERVER=1`; o servidor só devolve `devCode` quando o envio é mock — sem vazamento de código na resposta em prod. Remetente `suporte@global-idle.com` com domínio autenticado no Brevo (SPF/DKIM/DMARC via Cloudflare).
- **Rate limit de e-mail**: cooldown de 60s por conta derivado de `*_code_expires` (resiste a restart), teto de 6 envios/dia por conta somando e-mail + telefone + recuperação, e cota global de 250 e-mails/dia (abaixo do plano Free do Brevo). Tunáveis `EMAIL_DAILY_CAP`/`ACCOUNT_MAIL_DAILY_MAX`/`MAIL_SEND_COOLDOWN_MS`; desligado em mock local.
- **Confirmar e-mail** redesenhado: OTP de 6 caixas com auto-avanço e colar inteiro, timer real de 10:00 (expira → pill vermelha), cooldown de reenvio, edição inline do endereço, shake em erro e ajuda anti-spam.
- Gerenciador de Contas com paleta da cidade + ícones de marca nos cards (Gmail, WhatsApp, Discord, Instagram, autenticador estilo Oracle); fix do badge "undefined".

---

## 2026-11-26 — Login/vínculo com Discord (OAuth)

- `server/oauth.js`: `discordAuthUrl`/`discordExchange`/`discordProfile` no mesmo trilho Google/Twitch — callback unificado `/api/oauth/callback`, `/api/auth/discord`, `discord` em `/api/auth/providers`.
- `oauthFinish` grava `social.discord = {id,username,globalName,email}` e a conta do Discord com **e-mail verificado** pode vincular por e-mail (mesmo privilégio do Google).
- `findAccountBySocial` aceita provider `discord` (`$.discord.id`) nas duas stores.
- Botão "Continuar com Discord" (Clyde, blurple) no login quando `DISCORD_CLIENT_ID/SECRET` estão no `.env`.
- Card Discord no Gerenciador de Contas: com OAuth configurado vira "Conectar com Discord" (vínculo verificado) + "Desvincular conta" (`unlinkOauth` no `/api/account/social`); handle manual migra para `social.discord_handle` e fica como fallback quando OAuth não está configurado. `socialLinks.discordVerified` distingue os dois na UI.

---

## 2026-11-26 — Configurações vira Gerenciador de Contas

- Modal de Configurações ganhou **abas internas**: `Configurações` (idioma, interface, FULLHD, auto-reconnect — inalterado) e `Conta & Segurança`, com rodapé fixo (Sair/Fechar) e estética escura em cards (`cfgm-*`).
- **E-mail**: alterar/confirmar com código de 6 dígitos (endpoints já existentes).
- **Telefone** (novo): `POST /api/account/phone/send|verify` — código enviado **ao e-mail da conta** enquanto não há provedor de SMS (`mailer.sendPhoneCode`); colunas `phone/phone_verified/phone_code/phone_code_expires`.
- **2FA**: card com estado Ativado/Desativado — ativar mostra QR + chave manual inline e valida o 1º código; desativar exige o código atual (endpoints já existentes).
- **Redes sociais**: Instagram e Discord vinculam handle em `accounts.social` via `POST /api/account/social` (mesmo JSON do OAuth google/twitch) — vínculo comunitário declarado, não OAuth verificado.
- `accountPublicView` agora expõe `phone`, `phoneVerified` e `socialLinks`.

---

## 2026-11-26 — Party automática + 4 personagens obrigatórios

- **Sistema multiplayer de party removido**: botão PARTY da topbar, modal de party/analisador e `party-ui.js` deletados. A party continua existindo — os 4 personagens da conta já a formam automaticamente na criação (`partySyncAccount`), com XP share e entrada em grupo nos lobbies mantidos.
- **4 personagens obrigatórios para entrar**: picker exibe cards bloqueados (🔒, sem ENTRAR, sem arraste) + aviso "crie os N restantes" enquanto a conta tiver menos de 4; autoload bloqueado e `GET /api/characters/<id>` devolve `403 PARTY_INCOMPLETE` (gate server-side, sem bypass de cliente).
- **Tutorial atualizado**: fase de montar party manual virou espera automática; troca de personagem para configurar Helper agora guia pelo botão CONTA (picker) em vez do modal de party.
- Colaterais: o painel OTC de membros (canto superior direito) e a aba "Curar aliado" do Helper sumiram junto com `party-ui.js` — spells de cura em aliado continuam configuradas nos presets salvos.

---

## 2026-11-26 — Botão SUPORTE (Discord) na topbar

- Quadrado hero ao lado do WhatsApp: ícone oficial do Discord (SVG inline), glow blurple `#5865F2`, abre `https://discord.gg/nJeqFDrvP3` em nova aba.

---

## 2026-11-26 — Autenticação em 2 fatores (TOTP + fallback por e-mail)

- Login com 2FA ativo devolve `need2fa` + challenge efêmero (5 min, 5 tentativas, uso único); `/api/login/2fa` troca código TOTP (RFC 6238, janela ±1 passo) ou código de e-mail pela sessão.
- Fallback "celular perdido": `/api/login/2fa/email` envia código de 6 dígitos (10 min, máx 3 envios por challenge) via `mailer.sendLoginCode` — e-mail próprio alertando que a senha pode ter vazado.
- Gestão no painel da conta (botão "🔐"): setup gera segredo + QR (lib `qrcode`) + código manual; confirmar o 1º código ativa; desativar exige o código atual. Segredo pendente não interfere no login até confirmado.
- Colunas novas em `accounts` (totp_secret/totp_enabled/tfa_code/tfa_code_expires) com helpers nas duas stores. Logins OAuth não passam pelo 2FA (provedor já autentica).
- Deps: `qrcode@1.5.4` (QR do otpauth) e `nodemailer@7.0.10` (upgrade de segurança — advisories publicados cobrem até 10.1.3; uso aqui é de baixo risco: destinatários do banco + templates fixos).

---

## 2026-11-26 — Turnstile: anti-bot na criação de conta

- `POST /api/register` exige `captchaToken` verificado no siteverify da Cloudflare quando `TURNSTILE_SECRET` está configurada — bloqueia criação em massa e probing de logins (roda antes de qualquer consulta ao banco), enviando o IP real como `remoteip`.
- `GET /api/captcha/config` expõe a sitekey pública; o modal "Criar conta" carrega o `api.js` sob demanda e renderiza o widget (tema dark) — token é coletado no submit e resetado a cada falha (uso único).
- CSP liberado para `challenges.cloudflare.com` (script-src/frame-src/connect-src). Sem as chaves, a verificação fica desabilitada — dev/local não trava.
- `.env.example` documenta `TURNSTILE_SITEKEY`/`TURNSTILE_SECRET`.

---

## 2026-11-25 — Armas Crypt: sprites animadas oficiais (GIFs da wiki)

- As 7 armas Crypt (bile/jaw/spine/slicer/breaker/splitter/strike) agora usam as tiras `_anim.png` montadas dos **GIFs oficiais da TibiaWiki** (update 15.20) em vez dos frames do DAT convertido — bile/jaw tinham tiras erradas do DAT e os outros 5 eram estáticos.
- `weapondata.js`/`weapons.json`: `af/aw/ah` reais por item (bile 7, jaw 7, spine 8, slicer 11, breaker 20, splitter 9, strike 20 frames @32×32). PNG estático = frame 0 oficial.
- `ASSET_VERSION` 71→72 (`weapondata.js?v=crypt-anim-v2`).

---

## 2026-11-25 — E-mail transacional com template temático + SMTP Cloudflare

- `server/mailer.js` reescrito: o e-mail de código (verificação e recuperação) agora usa template HTML temático — pergaminho/selo de cera (`imagens/backconfirmemail.png`) embutido como CID, wordmark GLOBAL-IDLE dourado, card escuro com o código de 6 dígitos em gold monospace.
- Compatibilidade de clientes: `background=` no `<td>` (maioria), bloco **VML** (`v:rect`/`v:fill`) pro Outlook desktop, `bgcolor` fallback quando imagens são bloqueadas.
- `.env.example` documenta o bloco `SMTP_*` com a config Cloudflare Email (`smtp.mx.cloudflare.net:465`, user `api_token`).

---


## 2026-11-25 — Modais de conta com a estética da cidade

- O modal "Confirmar e-mail" (e os irmãos do fluxo de conta: criar, reparar, recuperar senha) usava o tema slate/roxo do global-idle — inputs azulados com foco roxo e card arredondado frio.
- Agora `account-flow-body` recebe a paleta da cidade: card marrom beveled (`#24221e`, bordas `#6f6857/#1a1813`), título escuro com dourado `#ffe680`, inputs quentes (`#1c1a16`, bevel `#17150f/#4b493e`, foco dourado), labels/links `#a89f88`/`#d4af37`, voc-cards quentes.
- O seletor de personagens (`.gi-picker`) já tem a moldura ornamentada própria — fica intacto.

---


## 2026-11-25 — Loadscreen mantém a cena do jogo como background

- Antes: o overlay de loading era quase opaco e `#app` ficava `visibility:hidden` — a tela apagava para preto a cada load (entrada em boss/hunt, transição de mapa).
- Agora: o overlay é translúcido (escurece a cena ~55-82%) e `#app` permanece visível durante loads de sessão — o jogador continua vendo o mapa esmaecido atrás do card de loading, sem flash preto.
- `boot-loading` (primeiro paint após reload) continua escondendo `#app` — nesse caso o jogo ainda não montou o DOM e não há cena para manter.

---


## 2026-11-25 — Fix: instância quebrada não cai mais na seleção de personagem

- **Bug**: quando a instância quebrava ao entrar num boss/hunt (create rejeitado ou watchdog de 45s), o `reloadIntoBrokenInstance` dava `location.reload()` **sem armar o autoload** — o boot não achava `autoId` e caía na tela de seleção de personagem, parecendo que o jogo tinha caído.
- **Fix**: o reload agora arma `tibia-idle-online-autoload` (+ `AUTOLOGIN_KEY` offline) com o char do marker e exibe o overlay "Recuperando instância..." — o boot entra direto no mesmo char e o `reenterBrokenInstance` volta pro mapa automaticamente.
- **Fallback**: se o autoload se perder, o boot recupera o char do marker — guardado por `sessionCharId()` (nunca sequestra a entrada de outro personagem da conta).
- Limites mantidos: até 2 re-entradas automáticas por mapa quebrado (3ª vai pro templo), marker expira em 15min.

---


## 2026-11-25 — Fix: pacote de boss sem drop ressuscitava após APAGAR

- **Bug**: clicar APAGAR num pacote "NOTHING" removia o bundle só localmente — como `rewardChestBundles` é inventário compartilhado server-owned, o próximo sync o ressuscitava.
- **Fix**: descarte autoritativo — `/api/reward/claim` aceita `discard:true`; `rewardChestDiscardBundle` no engine remove apenas pacotes vazios (pacote com loot nunca é destruído) e a remoção é aplicada no shared VIVO pelo pipeline existente `chestRemovalDiff`/`removeBundleIds` (funciona também dentro de instância ativa).
- **Estética**: botão APAGAR agora usa o estilo `danger` (vermelho, com ✕) em vez do azul primário; cards de boss sem drop ganham visual de descarte — sprite esmaecido, texto avermelhado e o canto mostra ✕ em vez do baú dourado.

---

## 2026-11-29 — Fix: item instanciado duplicando ("equipa 1, somem 2")

- **Bug**: o `itemInstances` podia listar a **mesma instância 2×** (mesmo
  id) — ao desequipar apareciam 2 falcon bows na mochila e ao equipar um,
  os dois sumiam (as duas entradas eram o mesmo item).
- **Origens fechadas**:
  - Merge shared↔equipadas (`applySharedToPlayer` /
    `accountApplySharedInventory`): uma cópia bag stale do shared com o
    id da instância equipada entrava junto no concat — agora dedup por id,
    a equipada vence;
  - `stashEquippedAuth` (server): fazia `inst.loc="bag"` + `bag++` sem
    sync — a contagem órfã transitória era materializada pela
    reconciliação de hidratação. Agora recalcula via sync;
  - Cliente: remoções por id em `unequipToContainer`/`stashEquippedItem`
    podiam apagar a entrada errada quando o array já estava corrompido —
    passaram a remover por identidade de objeto.
- **Auto-cura**: a hidratação (`ensureItemInstances` /
  `authReconcileOrphanBagCounts`) dedup por id — saves já corrompidos se
  limpam sozinhos no próximo load, mantendo a entrada referenciada pelo
  equip. A contagem derivada cai junto com a entrada fantasma.

---

## 2026-11-29 — Forja: seleção manual do item a queimar (Convergence Fusion)

- O item consumido na Convergence Fusion agora é **escolha manual** —
  não há mais auto-seleção do primeiro parceiro elegível.
- Fluxo: (1) selecione o item que **recebe** o bônus na grade superior
  (com preview de tier); (2) a seção **"Select Item To Consume"** lista
  os itens elegíveis a queimar (class 4, mesmo slot + mesmo tier) —
  clique para escolher; (3) o Fuse só habilita com parceiro escolhido.
- Trocar o item base invalida a seleção anterior (sem re-pick oculto).
- A linha "Consumed:" mostra o item selecionado; o fallback por API
  (primeiro parceiro quando `partner_inst_id` não é enviado) segue
  válido no servidor.

---

## 2026-11-29 — Fix: sprites animadas Crypt Bile/Jaw (404) + stats oficiais

- `crypt-bile_anim.png` / `crypt-jaw_anim.png` gerados a partir do cid
  oficial do client 15.x (**51315/51314**) — 39 e 30 frames reais de
  animação (a wand/rod gotejam, como no Tibia). Static PNGs regravados
  do frame 0 do mesmo cid.
- **Stats corrigidos**: o `weapondata.js` estava stale desde a quest
  15.20 — apontava pros cids errados (52332-38). Sincronizado com o
  `weapons.json` (fonte de verdade) nos 7 itens Crypt: bile agora é
  **fire 95-115 + pierce fire** (era physical 85-135), jaw **earth
  95-115 + pierce earth**, spine com **hit +100** e pierce holy, e os
  demais com `pierce` do elemento oficial.
- ASSET_VERSION 70→71 (novas artes).

---

## 2026-11-29 — Market: tier nas ofertas e filtro de tier funcionando

- Ofertas com tier agora **mostram o badge T#** na lista (o servidor já
  gravava o tier corretamente — só faltava renderizar).
- Filtro "Tier" do browse **filtra pelos tiers das ofertas ativas** (o
  item do catálogo não tem tier — antes "T1+" não exibia nada). O
  filtro também recorta a tabela de ofertas do item selecionado.
- Novo índice leve `GET /api/market/offers?tiers=1` (slug → tiers
  ativos) carregado ao abrir o browse; modo local (offline) tem o
  mesmo índice. O índice é invalidado ao criar/comprar/cancelar oferta.

---

## 2026-11-29 — Fix: grants SQL/admin de itens instanciados não somem mais

- Bug: conceder item instanciado (ex.: Falcon Bow — usa `itemInstances`
  por ter `imbSlots`) gravando só a **contagem** em `bag[slug]` fazia o
  item **sumir no próximo save**: `syncBagCountsFromInstances` descarta
  contagens de itens instanciados sem instância correspondente — e a
  forja nunca o listava (só enxerga instâncias).
- Cliente: `ensureItemInstances` agora **materializa as instâncias
  faltantes** a partir de contagens órfãs na bag antes do sync (tier de
  `p.forge` vai para a 1ª criada, mesmo critério da migração legada).
- Servidor: nova `authReconcileOrphanBagCounts` aplicada nas duas
  hidratações — `canonicalPlayer` (entrada em qualquer instância) e
  `loadCityPlayer` (todos os endpoints de cidade). Propositalmente fora
  do sync: quem remove instância (venda, consumo) confia no sync para
  derrubar a contagem.
- Como conceder itens instanciados daqui em diante: escrever a
  **instância** em `itemInstances` (`{id, slug, loc:"bag", tier}`) — ou
  só a contagem em `bag` que a reconciliação materializa no próximo load.

---

## 2026-11-29 — Exaltation Forge: aba Convergence (WU23)

- Nova aba **Convergence** na forja — exclusiva de itens **classificação
  4**, com as duas mecânicas oficiais do Winter Update 2023 (valores do
  crystalserver):
- **Convergence Fusion**: funde **dois itens diferentes do mesmo slot do
  corpo** (ex.: Soulshredder + Soulcutter), desde que mesmo tier —
  resultado **garantido** (sem roll, sem cores, sem bonus). Custa
  **130 Dust** + gold da tabela oficial (55M → T1 até 125B → T10).
- **Convergence Transfer**: transfere o tier **sem perder 1 nível**
  (doador T5 → alvo T5), para qualquer item class 4 sem tier — inclusive
  doador T1, que a transfer regular não aceita. Custa **160 Dust** +
  1 Exalted Core + gold da tabela oficial (65M–300B).
- Online as duas operações são **autoritativas no servidor** (`/api/forge/
  fuse` ganhou `convergence`+`partner_inst_id`; novo `/api/forge/transfer`).
  A **transfer regular também passou a usar o endpoint** — fechando o
  mesmo revert de sync do shared_inventory que a fusion já tinha.
- Aba com sub-toggle Fusion/Transfer, grids de seleção/parceiro/alvo e
  os mesmos painéis de custo do client oficial.

---

## 2026-11-29 — PvP: alcance unificado em 10 SQM

- Pedido de balance: na guerra de guilds, tudo passa a alcançar **10 SQM
  em cada direção** — Sudden Death, paralyze, magias de paladino
  (exori con/gran con…), bow/crossbow (ataque à distância) e exura sio.
- Antes: runas até 7sqm, paladino até 8sqm, e a exura sio **não tinha
  limite** — curava aliado do outro lado do mapa.
- Implementado no servidor autoritativo (o cliente não faz gate): as
  três checagens de alcance passam a usar o novo cap, e o heal-friend
  ganha a checagem que faltava (junto da linha de visão existente).

---

## 2026-11-29 — Instância quebrada: reload de volta pro mapa

- Antes: instância quebrada (create nunca confirmado → watchdog 45s, ou
  rejeição definitiva) derrubava o jogador **no templo** — o cooldown já
  estava protegido pelo gate de engage, mas a tentativa se perdia mesmo
  assim.
- Agora: ao detectar a quebra o cliente marca o mapa
  (`tibia-idle-broken-instance-v1` no localStorage), limpa a sessão e dá
  **location.reload()**. No boot, depois do carregamento do personagem,
  o marker é consumido UMA vez e o jogo **re-entra automaticamente** no
  mesmo mapa (hunt ou boss) com estado de cliente limpo.
- **Anti-loop**: o marker conta quebras do mesmo mapa — máximo **2
  re-entradas automáticas**; a 3ª quebra seguida manda pro templo como
  antes (marker expira em 15min).
- **Fora do fluxo** (mantêm o retorno ao templo): world boss (lobby
  próprio), batalha PvP (instância compartilhada) e quests (annihilator
  já tem retorno ao lobby). Arbaziloth reabre a escolha de modo;
  Megalomania/Pale Worm reabrem o lobby pelo próprio `startBoss`.
- Proteção do cd inalterada: marker+reload não passa por `stopHunt`, e o
  gate `authMarkBossEngaged`/`bossFightEngaged` continua garantindo que
  instância quebrada nunca carimba `lastFight`.
- Teste novo: `tools/test_broken_instance_reentry.js` — marker/reload,
  exclusões (pvp/world boss/quest), consumo único no boot, cap anti-loop
  e marker de outro char/vencido.

## 2026-11-29 — Drag-to-push no PvP (Canary) + fim da câmera no aliado

- **Nova mecânica**: arrastar um char pra um SQM adjacente **empurra** ele
  1 tile — o `playerMoveThing`/`playerMoveCreature` do Canary:
  - `pushDelay=1000ms`: o push cai ~1s depois do drag; novo drag substitui
    o pendente (`setNextActionPushTask` cancela o anterior);
  - à distância o pusher **anda até o alvo** e a tentativa re-avalia a
    cada 600ms (autowalk via `walkGoal` no cliente); timeout de 15s;
  - destino tem que ser adjacente **ao alvo**, caminhável e sem criatura
    em cima ("not enough room");
  - **PZ**: alvo em safezone só pode ser empurrado pra dentro de
    safezone; safezone inimiga continua proibida; **rooted** não é
    empurrável;
  - desvio consciente: `pushWhenAttacking=false` faria cast cancelar o
    push — no auto-combate o push nunca cairia; aqui cast não cancela
    (equivale a rodar com `pushWhenAttacking=true`).
- **Removido**: clicar num aliado/AFK selecionava o char e a **câmera
  passava a seguir ele** (`_pvpSelChar`) — a mecânica sai nos dois lados
  (clique em `pvp-ui.js` + branch da câmera em `grid.js`).
- Engine: `input.push` sanitizado no `normalizeVisualState`; o self
  agenda `_pushReq` em `syncAuthorityVisualState`; `pvpPushTick` (dentro
  de `pvpBattleTick`) julga delay/distância/destino/PZ/rooted e emite
  `pvp-push` / `pvp-push-fail` (com `reason` pro cliente).
- Cliente: `pointerdown`/`pointerup` no canvas detectam o gesto; soltar
  adjacente grava `combat._pvpPush` que viaja no visual do char pilotado
  (`pos.push`); o click pós-drag é suprimido; click-walk manual cancela
  o push pendente; `pvp-push` renderiza o POFF oficial e limpa o estado;
  `pvp-push-fail` mostra o motivo num floater.
- Arrastar o **próprio** char equivale a andar até o tile (self-move do
  Canary — vira `walkGoal`, nem chega a agendar push).
- Teste novo: `tools/test_pvp_push.js` — delay/retentativa/timeout,
  destino inválido (range/room), regra de PZ nos dois sentidos, rooted,
  self-push, transporte do input e remoção da mecânica antiga.

## 2026-11-25 — Guerra de Venore: times que não saíam da safezone

- **Bug**: na arena `venore_town` (modo control) os dois times nasciam
  nas safezones e **a guerra nunca acontecia** — o placar corria pra um
  lado só por acidente de posição.
- **Causa**: o goal `CONTEST` da IA (`pvp-ai.js`) lia `controlZone.cx/cy`
  — mas `controlZone` é um rect `{x1..x2,y1..y2}` (`pvpLocalRect`).
  `Number(undefined)||0` mandava **todo char AI_HARD pra (0,0)**.
  Team 2 (sz no canto esquerdo) já nasceu quase em (0,0) → congelou na
  safezone; team 1 marchou da direita, ficou preso no meio do mapa e
  dominava a zona de controle de tabela.
- **Fix**: o goal do CONTEST passa a ser o **centro do rect** da zona
  (mesmo cálculo de `pvpBattleGoal`), com fallback pro shape legado
  `{cx,cy}`.
- Teste atualizado: os mocks de `controlZone` agora usam o shape de
  produção (rect) e a asserção cobre o goal no centro — era exatamente
  o mock `{cx,cy,r}` que escondia o bug.

## 2026-11-24 — Mana Buffer (15.25) agora vale no servidor

- **Bug**: a mecânica do "Mana Buffer" (Sorcerer/Druid) existia só na
  sim local — **online não funcionava**: golpe letal matava o mage
  normalmente.
- Regra oficial espelhada em `absorbIncomingDamage` (cobre melee,
  skills, runas, explosões e PvP): golpe que zeraria o HP deixa o mage
  com **1hp** e o excedente sai da mana — **8 mana por ponto de vida** +
  taxa de 25% da mana máxima (1×/2s). Sem mana suficiente, morre.
- Evento `manabuffer` já era renderizado no cliente (floater "-N mana"
  + log) — agora emitido pelo servidor também.
- Novo `tools/test_mana_buffer.js` cobre: sobrevivência a 1hp, custo
  excedente×8 + taxa 25%, taxa não repetida <2s, morte sem mana,
  druid incluso, outras vocações fora.

## 2026-11-24 — Brain Head: mecânica oficial (Cerebellum que curam o boss)

- **Boss estático** em `{1024,1027,7}` e **8 Cerebellum estáticos** nas
  posições oficiais (4 adjacentes + 4 nos cantos da sala) — antes eram 4
  posições próprias e o boss em `{1024,1028,7}`.
- **A mecânica agora existe no servidor autoritativo**: antes só rodava
  na sim local (`combat.js`) — online o boss era um mob comum e os
  Cerebellum nunca spawnavam de verdade.
- Enquanto houver Cerebellum vivo, todo dano que o Brain Head sofre é
  **curado na hora** (`mob.brainHeal`, flag sincronizada por step; o
  floater de dano aparece junto com o `mobheal` verde — "doação" dos
  Cerebellum). Sem Cerebellum vivo o boss perde vida normalmente.
- `authorityPlayerTarget`: o Helper foca os Cerebellum primeiro enquanto
  eles estiverem vivos (mesma regra do cliente).
- `tools/test_brainhead.js` agora cobre o engine: 8 spawns estáticos nas
  posições, cura-on-hit e vulnerabilidade após matar os Cerebellum.

## 2026-11-24 — Melee oficial em TODO o bestiário (auditoria Canary)

- **Bug**: a heurística `damage === max(skills)` que detectava "melee
  sintetizado" (nagas: `basic_attack` como `name="combat"`) também
  suprimia o melee **real** de qualquer monstro cujo golpe corpo-a-corpo
  coincidisse com a magia mais forte — ou que usasse fórmula
  `skill/attack` no .lua (o import copiava `max(skills)` no damage).
- Auditoria dos 1656 .lua do Canary:
  - **220 monstros** com `damage` divergente do melee oficial
    (corrigidos; ex.: apparitions 630→900, thorn-steed 0→1375,
    Infernatil 1500→2860, Morshabaal 30000→2625);
  - **61 monstros** cujo melee oficial é IGUAL ao maxSkill — a
    heurística jamais os distinguia: Jaul, gazer-spectre, sopping-corpus,
    manta-ray, rahemos, drillworm… marcados `hasMelee:true`;
  - **47 monstros** sem linha `name="melee"` no .lua marcados
    `noMelee:true` (a supressão nesses é legítima — 2 nem a heurística
    pegava e ganhavam melee de graça).
- `mobHasExtractedMelee` agora honra os marcadores explícitos
  (`hasMelee`/`noMelee`) antes da heurística — servidor e sim local.
- Aplicado em `game/data/canarymonsters.json` E `game/js/monsterdata.js`
  (o def do cliente alimenta o `bossSrc` dos bosses).
- `tools/import_monsters.py` emite os marcadores — re-imports não
  regridem.
- Efeito: vários monstros e **bosses** passam a morder o valor oficial —
  hunts ficam mais fiéis (e algumas mais perigosas). `test_hunt_damage_bands`
  voltou a passar no dark-thais (apparitions estavam ~30% abaixo).

---

## 2026-11-24 — Dano dos monstros: skills no timer próprio + melee do Ink Blob

- **Bug**: as magias dos monstros só rolavam a cada golpe corpo-a-corpo
  (~2s). No Canary cada `attackSpell` tem o próprio timer — skills com
  `interval < 2000` (ex.: Icecold Book, Biting Book) ficavam pela metade
  da frequência oficial e, ao falhar a chance, re-rolavam todo swing até
  passar (skills de `interval > 2000` ficavam frequentes demais). Agora
  cada skill rola UMA chance por intervalo próprio (`mob.skillAccs`),
  tanto no servidor (`runMobSkills`) quanto no sim local (`mobCastSkill`).
- **Bug**: o melee do Ink Blob nunca saía — no .lua ele usa fórmula
  (`skill=45, attack=40`, sem min/maxDamage) e o import antigo copiou
  `max(skills)=580` no campo damage, que o motor interpretava como "sem
  melee real" e suprimia. Corrigido para o máximo oficial (~110 via
  `getMaxMeleeDamage`) — morde e ainda envenena (`meleeCond`, que já
  estava certo).
- Resultado medido na Library Ice: ~+20% de dano recebido por tempo na
  box de 10–12 mobs; Ink Blob ~+70%.
- `tools/import_monsters.py` agora calcula melee de fórmula — re-imports
  não regridem.

---

## 2026-11-24 — Fala/ícones de cast mais perto do personagem

- **Ajuste**: textos de magia e os ícones de runa/potion subiam ~1 tile
  acima da cabeça (a âncora somava 34px×escala sobre o nameY, que já fica
  acima da sprite). Agora a bolha nasce logo acima do nome/barra de HP
  (10px×escala) e continua deslizando com o fade de sempre — visualmente
  centrada na criatura como no client oficial.

---

## 2026-11-24 — Dança da Scarlett: movimento e QTE separados

- **Bug**: durante a sequência, WASD/setas moviam o personagem E alimentavam
  o input da dança ao mesmo tempo (a guarda de movimento só existia para a
  Malice). E o intent era slot único — um segundo press no mesmo tick
  sobrescrevia o primeiro → servidor julgava direção errada → morte injusta.
- **Movimento travado**: durante `phase==="qte"` as teclas de direção são
  exclusivas da dança — o char fica parado (mesmo padrão do QTE da Malice).
- **Fila de intents**: `scarlettIntents` leva todos os pressos do tick em
  ordem — nenhum é perdido por overwrite. `scarlettIntent` single fica por
  compatibilidade.
- **Lead-in perdoa**: toque antes da primeira janela abrir (o banner
  "PREPARE A DANÇA") é ignorado — não mata mais quem estava se movendo.

Teste: `node tools/test_scarlett_qte.js`. Ctrl+F5 (`scarlett-qte-v1`).

---

## 2026-11-24 — Cooldown de boss: verificação de instância antes do carimbo

- O cooldown só é carimbado depois que a instância é **confirmada**: um
  cliente precisa enviar um tick com o char pilotado (`self`) — prova de
  que o combate montou na tela. Instância quebrada (cliente preso no
  loading, visual nulo) não queima a tentativa, mesmo que a autoridade
  órfã simule dano/wipe em background.
- Dano/wipe que acontece ANTES da confirmação fica pendente e é promovido
  quando o visual chega — luta real continua carimbando normalmente.
- **Vitória fura o gate**: `boss-defeated` carimba sempre — o boss morto
  já prova que a luta aconteceu.
- Cliente: o carimbo local (`stopHunt`) só conta HP perdido DENTRO da
  luta — entrar já machucado (lobby, hunt anterior) não marca "engajou"
  (snapshot `_entryVitals` no `newCombat`).

Teste: `node tools/test_boss_lasthit_flow.js` (3 cenários novos).
Ctrl+F5 (`boss-cd-gate-v1`).

---

## 2026-11-24 — Cast say: ícone do item no lugar do nome

- **Runas**: em vez do nome da runa ("sudden death", "paralyze rune"...),
  o ÍCONE do item sobe deslizante acima do caster, na altura da fonte —
  mesma animação/ fade das palavras de magia.
- **Potions**: health/mana potions (e heal-runes bebidas como UH/IH)
  agora mostram o ícone da potion — antes eram silenciosas online
  ("Aahhh..." nunca foi desenhado).
- **Magic Shield Potion**: mesmo tratamento (sprite .webp mapeado).
- Cobertura nos dois caminhos: sim local (`combat.js`/`accessories.js`)
  e autoridade (`authoritative_engine.js` — `say` ganha campo `icon`;
  `usePotion` passa a emitir o evento). Log de chat continua mostrando
  o nome da runa — só o flutuante vira ícone.
- Comidas ("Munch.") e palavras de magia (exori, exura sio…) sem mudança.

Teste: `node tools/test_say_icon.js`. Ctrl+F5 (`say-icon-v1`).

---

## 2026-11-24 — The Unwelcome: mecânica oficial (Feast of Souls)

- **Imune a todo dano** (resist 100% em todos os elementos) — a cura de
  200% ao sofrer hit de death foi removida; oficialmente o boss só cai
  pela vida compartilhada com a Brother Worm.
- **Wormlings**: nascem poucos segundos após a entrada e respawnam sem
  parar (cap 4 simultâneos); ao morrer explodem ~750 de earth em raio 2
  SQM — comportamento oficial.
- **Brother Worm** (290k hp): aparece na sala segundos depois e
  some/reaparece ciclicamente (~30s visível, ~20s escondida). Neutra a
  tudo, fraca a fire (+10%), cura com dano de death (-100%), exp/loot 0 —
  o loot e o crédito ficam com o Unwelcome.
- **Vida compartilhada**: a barra do Unwelcome espelha o HP da Brother
  Worm; ela morrendo, o boss cai junto e a luta encerra como
  `boss-defeated` (recompensa normal).
- Fix de consistência do refactor alpha: lobby do Pale Worm criava 9
  slots com `MAX_SLOTS=5` — agora o array segue o cap.

Teste: `node tools/test_unwelcome.js`. Ctrl+F5 (`unwelcome-mech-v1`).

---

## 2026-11-23 — PvP: painel de controle por personagem (4 botões verticais)

- **Coluna de auxiliares**: dentro do box arrastável, 1 botão por char
  auxiliar da conta (até 4, sem o pilotado) — borda na cor da vocação.
  Clique abre as opções pra lateral; `combat._pvpCharCtrl[id]` viaja
  na própria entrada visual (`pvpCtrl`) e vira `item._pvpCtrl` na autoridade.
- **Knight/Monk — CHASE ON/OFF** (ícone boots): OFF = o char não avança
  no alvo chamado nem engaja fora da formação — segura o anel da vocação
  (`pvpBattleGoal` sem push; sem âncora, fica parado).
- **Sorcerer — UE | SD**: UE gasta thunderstorm/avalanche/GFB na ordem
  antes da SD; SD = prioridade atual.
- **Druid — SD | PARALYZE | HEAL**: PARALYZE trava o alvo chamado do time
  (consome paralyze rune real, `_pvpParalyzeUntil` 4s — bloqueia o goal da
  IA e a pose do char pilotado inimigo); HEAL habilita todas as sio
  aplicáveis (92% HP) sem tocar a config salva.
- **Paladin — BOW | XBOW** (ícones elvish-bow/arbalest): troca pra melhor
  arma compatível da mochila (`pvpEquipPreset`, memoizado por modo) +
  munição do preset (diamond-arrow / spectral-bolt); XBOW força
  exori-gran-con/exori-con, BOW força exevo-mas-san quando há 2+ hostis.
- **Bug corrigido**: friend-heal em guerra curava chars do time INIMIGO
  (o filtro de feridos ignorava time) — agora só aliados.

Teste: `node tools/test_pvp_ctrl.js`. Ctrl+F5 (`pvp-ctrl-v1`).

---

## 2026-11-23 — PvP: botões de batalha — WALL (Magic Wall) e TARGET ON/OFF

- **Anti-poluição de dano**: em batalha, número de dano + log só quando
  a PT da CONTA participa (causado por `whoId`/`sourceId` próprio OU
  recebido em `targetId`/`mobId` próprio). Projéteis e impactos do mundo
  seguem — são a leitura da guerra.
- **Fix**: `normalizeVisualState` não copiava `wallTarget`/`pvpAtk` —
  a chamada nunca chegava na autoridade (só `teamTarget` estava na
  whitelist). A wall agora conjura de verdade; e a runa passou a ser
  OPCIONAL (guerra = mecânica de cooldown — consome a carga se houver).
- **Botões flutuantes arrastáveis**: nascem na área livre da coluna
  esquerda (~62% da altura do `.col-left`), grip `✥` arrasta pra
  qualquer ponto da tela, posição salva em localStorage.
- **WALL**: botão estilo hotkey (ícone da magic wall rune) abaixo do
  scoreboard, só durante batalha live. Clique → cursor vira crosshair →
  clique no SQM → a chamada vai pra autoridade e **qualquer char da PT
  com a runa + cooldown livre + alcance (7 sqm) conjura**. Consome a
  carga da runa e entra na sequência de cooldowns do caster
  (_runeCd/_offensiveCd/_groupCd — tipo "suporte", checagem própria).
  Muro = tile oficial 2129, dura 14–20s, bloqueia os DOIS times
  (`authorityCellBlocked` → pathfinding/follow/walkIntent; cliente:
  `buildOccupancy` como parede estática, inclusive corte de quina).
  Regras: célula ocupada/murada/bloqueada descarta a chamada; chamada
  espera até 6s por caster livre (cooldown "respeita a sequência") e
  expira com toast `wall-fail`; máx 10 muros vivos por conta.
- **TARGET ON/OFF**: desliga magias E runas de ataque da PT inteira
  (`pos.pvpAtk` → `_pvpAttackOff` transiente — não toca a config salva)
  pra sequência de cooldowns ficar livre pra Magic Wall. Ataque de arma,
  cura e buffs continuam.
- Serialização: `pvpBattle.walls` vai no descriptor — render com pulso
  nos últimos 3s antes de expirar.
- Teste novo: `tools/test_pvp_wall.js` (cast, escolha do caster, TTL,
  alvos inválidos, gates, serialização) — 20 asserts verdes.

---

## 2026-11-23 — PvP: quadrados de target call no SQM

- Quadrado **vermelho** no SQM do inimigo designado como alvo do time
  (`teams[t].targetId` já viaja serializado no `combat.pvpBattle`) e
  **amarelo** no aliado focado pelo time inimigo — leitura tática
  imediata do call dos dois lados.
- Eco local instantâneo: `combat._pvpTeamTarget` pinta o quadrado no
  clique do líder antes do round-trip autoritativo — o target call
  deixou de parecer "travado".
- `PVP_SYSTEM.md`: documento de referência do sistema PvP completo
  (regras, mapas, IA de batalha, resiliência e backlog de polimento).

---

## 2026-11-22 — Boss/World Boss morto: fluxo restaurado + anti-travamento

- Servidor não "trava" mais no last hit: a simulação autoritativa por
  chamada agora tem orçamento de tempo real (AUTH_TICK_STEP_BUDGET_MS=150ms
  tick, 400ms worker, 2s end). Antes, um catchup grande (aba em segundo
  plano, cursor velho) rodava até ~250 mil steps síncronos dentro da
  transação FOR UPDATE — o event loop congelava e o pool de conexões
  esgotava. O restante vira dívida em carryMs no estado e drena nas
  chamadas seguintes.
- World Boss passa a usar o mesmo caminho "quente" do PvP: descritor em
  memória + mutex in-process + CAS de versão, em vez de FOR UPDATE na row
  — M contas tickando a mesma instância não se estrangulam mais na lock
  (o afogamento máximo acontecia justo no tick terminal do boss).
- fullWipe não sobrescreve mais um terminal já decidido no mesmo step:
  boss morto com a PT toda caída mantinha virando "party-wipe" — agora
  permanece "boss-defeated" e o fluxo de vitória dispara.
- Fluxo de boss morto corrigido no cliente: antes, o retorno ao templo
  era agendado com setTimeout(0) ao receber o terminal — o combate era
  destruído antes do evento kill (loot/toast) drenar (~140ms depois).
  Agora a saída espera ~3s após a morte visível (bossVictoryExitDelayMs)
  em todos os caminhos terminais (snapshot, tick sem estado, SSE e
  reconnect). Se o evento kill foi truncado do snapshot (cap de 120),
  um fallback anuncia a vitória mesmo assim.
- World Boss: wbExitCombat("success") mostra o toast de vitória na hora
  e desmonta a arena ~3s depois (era instantâneo, apagando o resultado).
- Cache-buster: boss-death-flow-v1 (game.js, world-boss-ui.js).

---

## 2026-11-22 — Wheel of Destiny: visual no padrão da cidade

- Interior da roda retematizado da paleta fria OTC (#1a1d24/#12151a/
  #2a2d34) para a paleta quente da cidade: painéis marrons (#221a10/
  #251c11), bordas bronze (#3a2e22/#5a4a32), textos #e8dfd0/#a8a090,
  ouro #d4af37 mantido como cor de destaque. Cobre abas (Wheel/Gem
  Atelier/Fragments), preset bar, palco da roda (radial quente +
  moldura dourada), inspetor, cards de fatia, botões -1/+1/MAX,
  money bar, gem cards, fragment rows e scrollbars.
- Modal standalone (openWheelModal) agora recebe o frame
  cidade-modal-shell (borda biselada Tibia + sombra); planner modal
  (openWheelPlannerModal) migra de hunts-modal-shell para
  cidade-modal-shell, com perk rows virando cards bronze, títulos
  dourados, abas de vocação no padrão cidade e moldura circular
  dourada na roda SVG.
- Cache-buster: wod-cidade-v1 (wheel-otc.css, wheel-ui.js,
  wheel-modal.js, layout.css).

---

## 2026-11-22 — Maxxenius: loots Raros que faltavam

- Tabela do Maxxenius completada com os drops "Raro" oficiais da wiki que
  o dump Canary não traz: Brain in a Jar (3.57%) e Purple Tendril
  Lantern (2.5%, mesma taxa da lanterna no Alptramun). Maxxenius Head já
  estava (7.14%).
- Novo item brain-in-a-jar (cid 29426): escudo oficial — def 19, ML+3,
  proteção earth 7%, sorc/druid 180+, 1 slot de imbuement, 27 oz, sem
  comprador NPC. Ícone já existia.
- DREAM_COURTS_PATCH.registerLoot aplicado em GAMEDATA.monsters/
  MONSTERDATA (cliente) e MONSTERS (engine) — mesma correção nos dois.
- Cache-buster: maxxenius-loot-v1.

---
## 2026-11-22 — Boss/hunt entry: confirmação de instância em loop (fix crítico)

- Bug crítico: ao iniciar boss fight, o PUT de create podia morrer
  silenciosamente na fila de instância em condições transitórias (lease
  expirando entre o end da hunt e o create, CAN_CREATE zerado por um
  apply(null) concorrente, 409 do end), e o retry único não garantia
  nova tentativa — arena órfã até o watchdog de 45s derrubar com
  "O servidor não confirmou a instância. Retornando ao templo."
- Novo confirmOnlineInstanceCreate: re-enfileira uma geração nova a cada
  falha até ~40s (antes do watchdog), para boss E hunts. Aborta com a
  mensagem real do servidor em rejeição definitiva (403/pending).
- accountSaveInstance: create agora espera o lease voltar (até 8s) em vez
  de morrer instantâneo; drops logam motivo; resposta `pending` preserva
  CAN_CREATE; erro 4xx definitivo marca ACCOUNT_INSTANCE_CREATE_REJECT.
- accountEndInstance: restaura CAN_CREATE no caminho 409 quando uma
  geração nova já começou (o ok já restaurava; o conflito esquecia).
- server saveInstance: create de boss de convidado em party de outra
  conta agora recebe 403 BOSS_REQUIRES_OWN_PARTY com mensagem clara —
  antes retornava `pending` para sempre (a sala é da conta líder).
- Cache-buster: instance-confirm-v1 (game.js, account-client.js).
---
## 2026-11-22 — Wheel of Destiny: bônus do Winter Update 2026

- Mitigação corrigida pro valor oficial: MITIGATION_INCREASE 0,03%/ponto
  (fração 0,0003 — era 0,00075, 2,5x alto). Máximo em 800 pts = 24%.
- Augments de Conviction atualizados por vocação (valores oficiais):
  Knight — Fierce Berserk (-30 mana / +10% dano), Front Sweep (+40% dano /
  +2 SQM), Groundshaker (-2s / +12,5%), Intense Wound Cleansing (+125% cura
  / -300s), Shield Slam NOVO (+15% life leech / -25% redução p/ 75%).
  Paladin — Divine Barrage NOVO (+8%/+12% dano), Ethereal Barrage NOVO
  (+10% leech / +10% crit), Strong Ethereal Spear (-2s / +380%), Divine
  Dazzle (+2 alvos / +duração e -8s), Divine Caldera (-20 mana / +10%).
  Sorcerer — Death Echo NOVO (-2s / +12%), Special Spells NOVO grupo
  (Lightning, Strong Energy/Flame Strike: -4s / +50%), Energy Wave (área /
  +10%), Great Fire Wave (15% crit+10% chance / +4%), Focus Spells agora
  só Hell's Core + Rage of the Skies (+5% / -4s).
  Druid — Forked Spells NOVO grupo (Forked Glacier/Thorns: -2s / +1 alvo,
  slots GREEN_50 + BLUE_BOTTOM_150), Heal Friend (+4%/+6% cura), Mass
  Healing (+4% / área), Nature's Embrace (+11% / -10s), Strong Ice Wave
  (+6% / área), Terra Wave (+6,5% / +10% leech).
  Monk — Chained Penance (+5% / +1 alvo), Flurry of Blows (área / +8%),
  Mass Spirit Mend (+8% cura / -4s), Mystic Repulse (-4s / +15%), Thousand
  Fist Blows NOVO (+40% crit / -4s).
- Revelation: sorcerer azul Drain Body → Lord of Destruction; druid azul
  Twin Burst → Twin Bursts. wheel-data.js: Combat Mastery, Blessing of the
  Grove, Lord of Destruction e revelations do Monk (Ascetic, Avatar of
  Balance, Spiritual Outburst) com textos oficiais; modal do Monk ganhou
  tabela de conviction real (era cópia da do knight).
- Novo campo manaFlat (redução em pontos de mana) consumido no cast do
  cliente e do engine; cooldownMs da wheel agora aplicado também no
  startSpellCooldown e no cast de ataque do engine (paridade com o
  cliente, que já reduzia).
- Gem supreme mods 2026: Shield Slam, Intense Wound Cleansing, Divine e
  Ethereal Barrage, Death Echo, Lightning, Forked Glacier/Thorns, Chained
  Penance, Thousand Fist Blows (grade I base, escala x1/1,1/1,2/1,5);
  Revelation Mastery de 150 → 125 pontos oficiais; RM sorcerer Drain Body
  → Lord of Destruction.
- Teste: tools/test_wheel_of_destiny.js cobre todos os augments grade II
  por vocação, grupos __focus__/__special__/__forked__, engine parity,
  mapping do wheel-data e valores de mitigação.

---

- Mawhawk agora pode aparecer na hunt Roshamuul (Guzzlemaw Valley) com
  chance de 0,01% por slot de spawn — peso 1 num total de 10001 via
  hunt.bossMobs + spawnWeights (mesmo padrão dos mini bosses da Falcon
  Bastion; pesos dos 3 regulares escalados x100 p/ 4000/4000/2000, a
  proporção 40/40/20 não muda).
- Ele spawna como miniboss (mob.boss): o loot vai pro Reward Chest com
  bundle próprio e SEMPRE contém 1x Dream Matter — chance:100 max:1
  adicionado por ROSHAMUUL_PATCH.registerLoot (aplicado em
  GAMEDATA.monsters/MONSTERDATA no cliente e no MONSTERS do engine).
- Item novo no catálogo: unrealized-dream (cid 20264, 33 oz, sem
  comprador NPC — sell 0), drop oficial de 30% do Mawhawk; ícone
  renderizado do DAT 15.x (game/assets/item/unrealized-dream.png).
- Paridade: engine HUNTS["roshamuul"] com bossMobs + pesos iguais; roll
  inteiro do servidor e roll float do cliente dão exatamente 1/10001.
- Teste: tools/test_roshamuul.js cobre pesos, bossMobs, amostra 400k de
  pickHuntSpawnSlug (~40 mawhawks esperados), loot garantido e sprites.

---
## 2026-11-21 — Log: fonte de dano/cura +35%

- Linhas de dano e cura do log de combate renderizam com fonte 35%
  maior: 10px→13.5px (hora 9→12px); no modo fullhd 13→17.5px
  (hora 11→15px).
- Nova classe extra `.log-xl` aplicada nos addLog de dano/cura —
  o kind (hit/death/party/skill) continua controlando a cor.
- Cobertas: "X sofreu Y" (hit), "Curou X com spell" + "Mass Healing"
  (party), "Curou condição" (skill, cured) e ticks de condição
  "causou Y de dano" (death). Demais linhas (loot/exp/info) intactas.

---
## 2026-11-21 — Stonerefiner: loot -50%

- A chance de cada entrada da tabela de loot do Stonerefiner (Canary)
  foi dividida por 2 — platinum coin 50.93%→25.47%, rare earth
  39.75%→19.88%, coal 27.98%→13.99% etc. Quantidade min/max de cada
  drop não muda (mesma regra do engine: chance multiplica, count nunca).
- Implementado como patch registerLoot idempotente em
  game/js/stonerefiner.js (padrão putrefactory.js): o cliente aplica em
  GAMEDATA.monsters/MONSTERDATA e a autoridade chama com MONSTERS no
  boot — cliente e servidor ficam iguais. avgGold do card 202.5→101.25.

---
## 2026-11-21 — Catalisadores de Proficiência (oficial 15.25)

- Lesser/Proficiency/Greater Proficiency Catalyst (cids 51587-51589)
  dão +5.000/+25.000/+100.000 XP na proficiência da arma empunhada —
  regra oficial TibiaWiki. Lesser criada (item + ícone 32x32 do
  appearances.dat 15.x + nome no tiledata).
- Menu da mochila: "Usar em <char>" lista os personagens da conta
  (inclui o próprio) com hint da arma + nível atual; XP clampado no
  máximo da árvore e level-ups reportados no toast/log.
- POST /api/characters/use-catalyst: consome 1x da mochila
  compartilhada e credita o XP — em caçada ativa faz patch na
  instância (shared sync + publish), na cidade hidrata o blob do alvo
  e persiste. Alvo fora da instância ativa é rejeitado (mesma regra do
  equip-other).
- Market: os 3 catalisadores passam a aparecer na categoria Others
  (antes t:loot caía em valuables, banida do market).

---
## 2026-11-21 — Status bar: recursos da Forja

- A barra Status do painel de equipamento agora mostra Dust (com limite
  no tooltip), Slivers e Exalted Cores após os ícones de condições,
  separados por divisor. Saldo abreviado (ex.: 3.5k) sobre o ícone e
  tooltip com saldo/descrição completa. A barra passa a ficar sempre
  visível (antes sumia sem condições ativas).

---
## 2026-11-21 — Forge: custo verde quando o ouro cobre

- O valor em gp das abas Fusion e Transfer ficava sempre vermelho, mesmo
  com ouro suficiente. Agora usa a mesma fonte do forgeCanFuse
  (accountGold) — verde quando o saldo cobre o custo, vermelho quando
  falta, neutro sem item selecionado.

---
## 2026-11-21 — Annihilator: trigger no sqm parado + cart nao reseta + modal compacto

- Modal de recompensa só abre com o personagem PARADO sobre o sqm do
  chest (antes disparava ao passar por cima, !p.moving agora exigido).
- Contadores -1/+1 não resetam mais: guard impede reabertura do cart
  enquanto ele já está na tela (o poll re-disparava ao sair/voltar ao
  tile e recriava quantities).
- Modal encolhido pro conteúdo (anni-cart-shell, 660px auto-height) e
  causa raiz do modal gigante corrigida: shells residuais (*-shell,
  gi-picker) agora são removidos genericamente em questPrepareModal,
  openAmmoPicker e charDetails — ammo-modal-shell vazava padding/width
  para os demais modais.

---
## 2026-11-21 — Storm arrows 15.25 + modal de municao no shell da cidade

- Novas municoes AoE oficiais do update 15.25 (13 sqm em losango, hit 100%):
  shatterstorm (fisica, atk 27, lvl 50, 45 gp/tiro) e as elementais
  firestorm/terrastorm/froststorm/thunderstorm (atk 21 elemental, lvl 125,
  75 gp/tiro) — cids oficiais 53168-53172, areaMatrix + areaFx por elemento.
- Clique no slot de municao do equipamento abre o seletor (antes
  desequipava sem aviso); botao Remover dentro do modal mantem o caminho
  de limpar a municao.
- Modal de municao agora usa o ammo-modal-shell — mesmo pergaminho/paleta
  quente dos modais da cidade (hunts/bosses).
- import_ammo.py / import_quivers.py: tabela AMMO_1525 suplementar
  oficial, pois o items.xml local e anterior a 15.25.

---
## 2026-11-21 — Imbuements: 2o/3o slot sumia em cacada online

- p.imbuements nao era preservado no merge da autoridade: o snapshot do
  servidor (que nao conhecia o imbue novo) sobrescrevia a lista local a
  cada tick — aplicar o terceiro "apagava" o segundo. Agora wheel e
  imbuements sao client-owned no merge do char pilotado (demais membros
  seguem o eco da autoridade).
- Tick passa a enviar visual.imbuements do char pilotado; o engine
  sanitiza (sanitizeImbuementState: storeKey inst:/equip:, tier 1-3,
  rest <=24h, max 4 por item) e espelha em item.p — os bonus passam a
  procurar na autoridade E a extracao nao regrava a lista antiga.
- Save durante instancia preserva sentPrefs.imbuements (sanitize do
  engine), mesmo padrao do wheel — um save antes do proximo tick nao
  reverte o imbue aplicado.

---
## 2026-11-21 — Wheel: perks com nitidez total + MAX persiste online

- Nós "locked" da roda nao escurecem mais (opacity/grayscale removidos) —
  todos os perks aparecem com a mesma nitidez; o estado segue legivel
  pela borda (glow verde = alocavel, cor do quadrante = cheio).
- MAX/+/- nao persistia em caçada online: p.wheel nao era preservado no
  merge da autoridade — o snapshot sobrescrevia a roda a cada tick antes
  do save. Agora wheel é client-owned no merge (mesmo padrao de
  helperPresets; o tick já envia visual.wheel e a extração sanitiza
  sentPrefs.wheel).
- Botao CONTA: label "CONTA" vazia pela borda inferior — avatar/nome/
  label compactados para caber no quadrado da topbar.

---
## 2026-11-21 — Charms: select de criatura nao fecha mais sozinho

- O live tick do modal reconstruia a aba a cada mudanca de XP (a cada
  kill), destruindo o <select> aberto de "Associar Criatura". Dois fixes:
  (1) nao re-renderiza enquanto um SELECT/INPUT/TEXTAREA dentro do modal
  tem foco — o dropdown aberto fica intocado; (2) a assinatura usa o %% de
  XP exibido (expProgress) em vez do valor bruto, que mudava a cada kill.

---
## 2026-11-21 — Botao CONTA com "!" de pontos pendentes + modal instantaneo

- Botao da topbar agora mostra a descricao "CONTA" (label visivel,
  era escondido no CSS) e um "!" dourado quando QUALQUER personagem da
  conta tem pontos livres: roda (wheelAvail>0) ou proficiencia (nivel de
  arma sem perk escolhido). Conta chars vivos da instancia + roster salvo;
  chars de outras contas na PT nao contam.
- No modal Detalhes: "!" nas abas Proficiencia/Roda quando o char ativo
  tem pontos naquele sistema, e "!" no card de cada personagem com
  pendencia (atualizado ao vivo).
- Refresh instantaneo: intervalo de 350ms so enquanto o modal esta aberto
  — mudanca de level/XP/skills/ouro/pontos re-renderiza a aba ativa e o
  nivel dos cards (dados vivos da instancia + roster). Antes o modal so
  atualizava ao reabrir.
- charPendingPoints(p) exportado: {wheel, prof} por personagem (blob ou
  snapshot da conta).

---
## 2026-11-21 — Charms: sprite da criatura associada no card

- O card do charm na grade agora mostra a sprite da criatura associada
  no canto superior direito (gi-charm-race, mobImg 24px, tooltip com o
  nome). Padding direito do card aumentado para nao sobrepor o nome.

---
## 2026-11-21 — Monstros invisíveis no menu e in-game (MOBSHEETS)

- court-warlock.js e roost-graveborn.js definiam monstros e registravam
  GAMEDATA/MONSTERDATA, mas nunca registravam MOBSHEETS — monsterPlayable()
  reprovava o slug, mobImg() devolvia espaço vazio no modal e mobCell()
  null no canvas: monstros sumiam no menu e ingame.
- Registradas as geometrias reais dos sheets (célula = PNG/colsx4):
  night-harpy + 3 raubritters (Stag Bastion/Arean Outskirts), court-warlock
  + 8 adds enraged/base, 5 bosses do Roost e ~30 entidades dos encontros
  (avatars, soulcages, spirits, totems, ice-crawler 3x4, humanoides 3x4).
- Cache-busters mobsheet-fix-v1.

---
## 2026-11-21 — Charms: Melhorar também funciona durante caçada online

- "Melhorar"/"Desbloquear" eram bloqueados online (charmLockedOnline)
  — quem caça o tempo todo nunca conseguia usar. Agora as operações de pool
  (buy/upgrade) viram op do POST /api/instance/charm no p autoritativo.
- Contabilidade exactly-once: o débito sai pela extração do p da instância;
  charmPoolCommit shifta _charmPointsBase para o save comum sair com
  delta 0 (antes debitaria 2x). Falha do patch → rollback local sem cobrança.
- p._charmPointsBase passou a ser baseline no accountApplySharedInventory
  e a ser preservado no merge da autoridade (charmPoints/base viram campos
  client-owned como helperPresets).
- Tier é espelhado nos demais membros da MESMA conta dentro da instância.
- Migração do pool local (tibiacoin) preserva tiers (não achata p/ true).

---
## 2026-11-21 — Charms: níveis (tiers) oficiais + procs restaurados

- **Níveis de charm (WU 2024)**: cada charm agora tem 3 estágios com custos
  e efeitos oficiais (ex.: Enflame 400/600/2000 pts → chance 5%/10%/11%).
  `p.charms[id]` guarda o tier (1-3); `true` legado = nível 1.
- Botão **Melhorar** no painel de Charms (mesmo bloqueio do Desbloquear
  durante caçada online — debita o pool da conta).
- `charmFx(id,key,tier)`/`charmCostAt(id,tier)`/`charmTier(p,id)` no
  cliente e no engine; `charmTotals`/procs ofensivos/defensivos escalam
  pelo nível; Gut corrigido p/ oficial (6/9/12%).
- Uniões de `shared.charms` preservam o tier MÁXIMO (não regrediam p/ true).
- **Procs quebrados**: o servidor local rodava build anterior ao endpoint
  `/api/instance/charm` — o assign nunca chegava na autoridade
  (`charmRace {}`), então nenhum charm procava. Reiniciado.

---
## 2026-11-21 — Charms: seleção de criatura não oscila mais após Associar

- Ao clicar em "Associar Criatura", o painel mostrava a primeira criatura
  da lista por alguns segundos até voltar à correta. Causa: um sync de
  conta concorrente reidratava o roster com o blob anterior ao
  PUT/instance-patch e o `charmRace` recém-associado sumia temporariamente.
- `CYCLO._pendingCharm`: overlay otimista em `charmSelectedChar()` — o
  assign/clear local é mantido na UI até o servidor ecoar o mesmo valor
  (ou TTL de 15s). Não toca outros personagens nem outros charms.

---
## 2026-11-21 — Sprites: Distorted Heart/Robe, outfit colors dos phantoms/apparitions

- `distorted-heart`/`distorted-robe` eram placeholders "?": re-renderizados
  do DAT convertido (cids 34142/34149). Preços conferidos na wiki: Yasir
  2.100 / 1.200 gp — já estavam certos.
- Paleta de outfits truncada em 96 cores (oficial tem 133): índices 96-132
  resolviam por módulo em cores erradas. Corrigida em `tibia_assets.py`
  (render) e `outfit.js` (jogo) com a tabela oficial completa.
- Re-render dos sheets com cores oficiais do Canary .lua: distorted-
  phantom (113/94/132/76 = tons de vermelho — estava cinza), capricious
  (81/114/85/83), infernal (114/80/94/78), mould (106/60/131/116),
  knight (19/76/74/114) e monk apparition (114/48/114/95 addon 1).
- `wand-of-defiance`: sprite atual já é o cid 16096 oficial (re-render
  idêntico).
---
## 2026-11-21 — Fix: "Associar Criatura" (Cyclopedia > Charms) em caçada online

- Assign/clear de charm estava sempre bloqueado em caçadas autoritativas
  (toast "fora de caçada online") — e com a PT caçando 24/7 o botão parecia
  quebrado. Novo endpoint `POST /api/instance/charm` faz o patch
  autoritativo do `p.charmRace` na instância em execução (mesmo padrão do
  /api/instance/ammo): a extração terminal preserva a associação e o bônus
  já vale no combate em andamento.
- Desbloquear (compra) permanece bloqueado online — o débito de charm
  points duplicaria na extração (save do char + delta da instância).
- charmPoolSync agora espelha `_charmPointsBase` para chars não-ativos:
  sem isso, salvar o char selecionado injetava a diferença inteira do pool
  de volta (charm points duplicados).
- charmRace também propaga para a entidade de combate local na hora.
---
## 2026-11-21 — Fix: Forge Bonus/Charms zerados no Analyzer (caçadas online)

- Dois bugs impediam os bônus de forja (Momentum/Onslaught/Transcendence/
  Ruse) e charms de aparecer no Analyzer em caçadas autoritativas (online):
  1) o merge de `incoming.stats` em applyOnlineAuthorityState sobrescrevia
  `forgeTrack`/`charmTrack` acumulados no cliente com a cópia congelada do
  descriptor (mesmo bug antigo do damageTrack/takenTrack — agora todos os
  trackers de analyzer são preservados);
  2) `t:"forge"` e `t:"charm"` não estavam no keep-set do cap de 120 eventos
  — em lotes cheios eram descartados sistematicamente.
- O materialize agora também remove damageTrack/takenTrack/forgeTrack/
  charmTrack do `state.stats` (trackers são do cliente; deathTrack segue
  autoritativo do servidor).
---
## 2026-11-21 — Fix CRÍTICO: nível dos personagens zerando (level 1)

- O backfill de "level/exp por conta" (dc5fc64f) falhava silenciosamente
  (JSON_EXTRACT abortava o UPDATE inteiro em data inválido e o catch
  engolia) — todas as contas ficaram level=1/exp=0.
- findCharacter/_applyAccountLevel injetavam o level da conta na leitura:
  todo char lia level 1, e o save seguinte gravava 1 na coluna e no blob
  — destruindo o progresso real (Tomio Ek 183 -> 1).
- Fix: a injeção agora usa MAX(conta, coluna, data) — nunca rebaixa, e o
  save seguinte auto-cura a conta (setAccountLevelExp só sobe).
- Backfill reescrito em JS por conta: tolera data inválido, roda a cada
  boot, grow-only. Escalares protegidos (exp/ml/gold/manaSpent/
  totalKills/stamina) sanitizam para número no save — exp:{} legado não
  propaga mais.
- Reparo de dados: Tomio Ek restaurado para level 183 / exp 95.986.908
  (snapshot_history) + sanitização de campos {} em 9 chars.

---
## 2026-11-21 — Fix grants do painel admin + ER_CHECKREAD nos ticks

- A forja do admin "parava de funcionar" porque o grant era recusado sem
  lease/apos conflito de save e a mensagem culpava sempre o lease. Agora
  distingue: conflito de save pede reload; falta de lease pede fechar a
  outra aba ou Takeover.
- ER_CHECKREAD (errno 1020) derrubava o instanceAuthorityTick a cada tick
  na conta afetada: SELECT consistente da linha de accounts/characters
  seguido de UPDATE na mesma tx falha quando outra tx toca a linha.
  Adicionado FOR UPDATE nos SELECTs (shared_inventory, cosmetics,
  characters) — convencao ja usada em 4572/3149 — o lock na leitura
  serializa escritores e elimina o check-read.

---
## 2026-11-21 — Ícone de item na barra de cooldown ao usar potion/runa

- Ao beber potion de HP/mana (ou runa de cura), o ícone do item aparece
  na barra de cooldown com o compartilhamento de 1s — como no cliente
  oficial (runas de ataque já apareciam).
- p.itemCd separado de p.cd: cdHydrateFromAuthority reconstroi p.cd a
  cada sync do servidor e apagaria os ícones; itemCd sobrevive.

---
## 2026-11-21 — Fix crash "p.skills undefined" no load/treino

- normalizePlayer agora garante skills (10s), skillTries, ml e manaSpent —
  contas criadas via login social e snapshots antigos podiam vir sem o
  bloco, quebrando effSkill → renderStats → startGameReady e a área de
  treino (TypeError "reading 'sword'").
- Guards defensivos em effSkill/skillBreakdown/renderSkills para players
  não-normalizados (membros remotos de party).

---
## 2026-11-21 — Redesign do modal PVP (Guerras de Guild)

- Restyle das 5 abas nos tokens do mockup: cards #21242b, bordas #363b47,
  dourado/crimson/esmeralda — CSS escopado em .pvp-modal-shell.
- Banner da guild com gradiente + glow dourado; ícone maior.
- "Desafiar ›" vira botão metálico crimson com glow no hover do card.
- Pills de status e resultado com fundo colorido (VITÓRIA verde, EMPATE
  âmbar, DERROTA vermelha, AO VIVO pulsante).
- Resumo de histórico e carteira de boosts em chips; último chip com
  acento dourado; resultado da tabela colorido.
- Botões de ação (Ativar/Aceitar/Criar) em dourado metálico com glow.

---
## 2026-11-21 — HP oficial Maior Domus/Phosphorus + kill de boss por conta

- final-radiant.js: HP oficial dificuldade 1 — Maior Domus 460.000,
  Phosphorus 1.500.000 (antes 10.000 de teste).
- accountBossKilled(p, slug): kill de boss passa a valer para a CONTA —
  qualquer personagem que derrotou libera o requisito para os demais.
  Agrega o char atual + os demais do cache da conta. Aplicado em:
  huntRequirementCheck (gate Radiant Skyhold), feastBossesKilled,
  bossAccessChecklist e os estados das quests Make Believe, Stag Bastion,
  Norcferatus, Roost Graveborn e Book World.

---
## 2026-11-21 — Voucher já resgatado exibe modal de prêmios

- Resposta de claim duplicado agora carrega rewards+modal — o cliente
  abre o pop-up de prêmios com "Recompensa já obtida" no lugar do botão.

---
## 2026-11-21 — Modais de voucher em roxo Twitch + botão COLETAR

- Gate "Siga o streamer" e modal de recompensa adotam a identidade roxa
  dos parceiros (gradiente #2b1a4e→#1b1032, glow, logo Twitch animada).
- Gate ganhou botão COLETAR: se já segue → resgata; Twitch não vinculada
  → abre OAuth e coleta automaticamente ao confirmar; vinculada sem
  follow → orienta seguir o canal e tentar de novo.
- Modal de recompensa ganhou botão OK para fechar.
- Fix: gate/status passavam a verificar sempre o canal padrão — agora o
  ?channel= do parceiro correto vai no OAuth e no poll (FLOWERS0800
  verificava buto_pvp antes deste fix).

---
## 2026-11-21 — Novo parceiro: bruno_flowers (voucher FLOWERS0800)

- partners.js: segunda entrada (channel bruno_flowers) — listado no modal
  Parceiros com follow-gate próprio via /api/oauth/callback.
- Voucher FLOWERS0800: 250 NT Tibia Coins + 3 dias VIP + outfit Warrior
  com addons 1 e 2 (cosmetics.outfits.warrior=3, chave canônica) + NOVO
  tipo de recompensa: 12h de skill boost +50%.
- Skill boost por conta: shared.skillBoostUntil persiste em
  accounts.shared_inventory; applySharedToPlayer hidrata p.skillBoostUntil;
  addSkillTries/addManaSpent da engine multiplicam por 1.5 enquanto ativo
  (separado do bônus temporário de guilda +25%, acumulativo).
  accountApplySharedInventory + addSkillTries do cliente espelham.
- voucherRewardsPreview ganhou kinds "outfit" (sprite warrior-f) e
  "boost" (ícone raio); voucherRewardIcon renderiza os dois.
- Fix: loop de itens do redeem tolerava voucher sem `items` — FLOWERS0800
  quebrava após o claim (TypeError em for..of de undefined).

---
## 2026-11-21 — Modal Parceiros em identidade Twitch (roxo radiante)

- Restyle completo: card e modal em gradiente roxo Twitch com glow
  animado (partners-logo-pulse, partner-card-glow, partner-avatar-glow).

---
## 2026-11-21 — Follow-gate usa o callback unificado do OAuth

- /api/twitch/auth agora direciona o authorize para OAUTH_REDIRECT_URI
  (/api/oauth/callback) — a MESMA Redirect URL já registrada no app Twitch
  atende login social E gate de voucher/parceiros (fim do erro
  redirect_mismatch; /api/twitch/callback segue como fallback).
- /api/oauth/callback reconhece states do gate (twitch.newState) e executa
  a verificação de follow do canal do parceiro.

---
## 2026-11-21 — CSP libera CDN da Twitch (avatares dos parceiros)

- img-src ganhou https://static-cdn.jtvnw.net — o avatar do canal no modal
  Parceiros era bloqueado pelo Content-Security-Policy.

---
## 2026-11-21 — "Mover para o depot" no menu do item da backpack

- Nova opção no menu de contexto dos itens da mochila (ao lado de
  "Mover para Loot Pouch"), com hint do uso do depot (ex.: "4/30").
- Reusa o fluxo autoritativo depotAction ("store") — funciona online
  (instância) e na cidade, com sync do shared da conta.
- depotActionAuth e depotStore agora aceitam qty: stacks movem a pilha
  inteira em uma chamada, respeitando o cap de 30 slots do depot.
- Itens instanciados/tierados movem como instância (loc "depot"), como no
  retrieve/equip existentes.

---
## 2026-11-21 — Gate Twitch do voucher mostra as recompensas

- A resposta `needTwitch` do /api/store/voucher agora inclui `rewards`
  (mesmo helper estruturado do resgate — vip/mount/coinsNt/coins/items).
- O modal "Siga o streamer para resgatar" exibe a lista "Ao confirmar o
  follow você recebe:" com os ícones de cada recompensa antes do botão
  Conectar com Twitch.

---
## 2026-11-21 — Botão PARCEIROS na topbar + modal de streamers parceiros

- Novo botão quadrado "PARCEIROS" entre PERSONAGEM e STORE (mesmo tamanho,
  glow roxo Twitch, ícone oficial da plataforma).
- Modal lista parceiros (`server/partners.js`): avatar real + nome
  (helix/users via app token), nível do parceiro, badge AO VIVO/OFFLINE,
  tempo de live + espectadores quando online, links Twitch/Instagram.
- Ordenação: online primeiro; quem está há MAIS tempo em live na frente.
- Voucher exibido como "• • • • •" até o jogador seguir o canal — o botão
  "Seguir para revelar" abre o mesmo OAuth do gate de voucher, agora
  parametrizado por canal (`/api/twitch/auth?channel=` + state carrega o
  canal; apenas canais cadastrados são aceitos).
- Após o follow, o código aparece + copiar com 1 clique + botão "Resgatar"
  (abre STORE na aba Vouchers com o código preenchido).
- Primeiro parceiro: @buto_pvp (voucher BUTO__PVP, Nv. 1).
- `GET /api/partners?token=` — autenticado; reusa credenciais Twitch já
  configuradas; auto-refresh da lista a cada 60s no cliente.

---
## 2026-11-21 — Login/registro social: Google + Twitch (OAuth)

- Novo `server/oauth.js` + callback compartilhado `GET /api/oauth/callback`
  (o state carrega o provider — UMA Redirect URI serve nos dois apps).
- `/api/auth/{google|twitch}` redireciona pro authorize; `/api/auth/providers`
  diz ao cliente quais botões exibir (provedor sem credenciais não aparece).
- `oauthFinish` decide: conta logada → VINCULA o provedor; identidade já
  ligada → login; Google com e-mail verificado → vincula por e-mail;
  senão → CRIA conta nova (login/display únicos, senha aleatória, e-mail
  verificado só quando o Google confirma). Ban ativo bloqueia igual ao
  login por senha; sessão emitida via redirect `/?sso=<token>`.
- Login Twitch reusa `TWITCH_CLIENT_ID/SECRET` e já checa o follow do
  canal do voucher (`user:read:follows`) — quem segue sai do login com o
  gate do BUTO__PVP resolvido.
- `accounts.social` armazena `google.sub` / `twitch.id`; novos métodos
  `findAccountBySocial` e `setAccountEmailVerified` nos dois stores.
- Cliente: tela de login ganha "ou continue com Google/Twitch" (injetado
  só quando configurado) e consome `?sso=` no boot → `/api/me` → picker.
- Requer env: `GOOGLE_CLIENT_ID/SECRET`, `TWITCH_CLIENT_ID/SECRET`,
  `OAUTH_REDIRECT_URI` registrada nos consoles Google e Twitch.

---
## 2026-11-21 — Voucher de streamer exige follow real na Twitch (OAuth)

- Novo `server/twitch.js`: fluxo OAuth completo — `/api/twitch/auth` redireciona
  pro authorize da Twitch (escopo `user:read:follows`), `/api/twitch/callback`
  confirma via `GET /helix/channels/followed` se o jogador segue o canal e grava
  em `accounts.social.twitch`, `/api/twitch/status` expõe `linked/verified` pro
  poll do cliente. Sem precisar de autorização do streamer.
- Voucher `BUTO__PVP` ganha `twitchFollow: "buto_pvp"` — `redeemVoucher`
  responde `needTwitch` ANTES do claim (voucher não é consumido).
- Cliente: modal de gate "Siga o streamer para resgatar" com botão Conectar
  com Twitch (pop-up OAuth), poll de status a cada 2,5s e re-resgate
  automático ao confirmar o follow; "Verificar novamente" repete o OAuth.
- `accounts.social` (MEDIUMTEXT) migrado no boot + `setAccountSocial` nos
  dois stores; hidratação em `hydrateAccount`.
- Requer env: `TWITCH_CLIENT_ID`/`TWITCH_CLIENT_SECRET` (app em
  dev.twitch.tv, Redirect URL = `TWITCH_REDIRECT_URI`) — sem credenciais o
  gate avisa que a verificação está indisponível.

---
## 2026-11-20 — Fix: espaço em branco no modal da Wheel of Destiny

- `.wod-stage` (palco da roda) não tinha `flex-grow` — encolhia para o
  conteúdo (522px) e a folga do workspace ia para o inspetor / ficava
  vazia. Agora `flex:1 1 auto`: o palco absorve todo o espaço livre.
- `wheelFitCanvas` passa a medir o palco real (`.wod-stage`, flex:1) —
  antes media o host encolhido e a roda nunca escalava acima de 522px.
- Inspetor lateral com largura fixa (360px standalone / 330px embutido)
  em vez de `flex:1` — a folga horizontal vai toda para a roda.
- Modal standalone da wheel alargado (1180px) e escala máxima 1.25→1.45;
  seletor `.modal-bg.wide .modal:has(.wheel-window)` corrigido (a classe
  `wide` mora no `.modal-bg`, não no `.modal` — nunca aplicava).
- Paddings do workspace/palco reduzidos; wrap em telas <900px empilha
  inspetor abaixo da roda.
- Cache-buster `wod-fit-v1`.

---

## 2026-11-20 — Fix: Desbloquear de charm não persistia

- `charmSaveChar` pulava o save no servidor para o personagem ativo — o
  unlock ficava só no espelho local e o próximo `sharedInventory`
  (`/api/me`, SSE) revertia. Agora TODOS os personagens empurram
  `accountSaveCharacter` na fila (`ACCOUNT_SAVE_PENDING` protege da
  reversão em voo).
- Operações de charm (desbloquear/associar/remover) bloqueadas durante
  instância autoritativa — lá a engine é dona do estado e o save local
  não persiste; o aviso explica ao jogador.

---

## 2026-11-20 — Voucher tolerante a underscores

- O resgate de vouchers agora ignora variações de underscores no código:
  `BUTO_PVP`, `BUTOPVP` e `buto__pvp` resolvem para o código canônico
  (`BUTO__PVP`). Claims e estado (pause/delete) são sempre gravados no
  canônico — não dá para resgatar duas vezes por variação de digitação.
- Topbar hero: botões agora **atravessam as duas faixas** da topbar
  (ancorados `top/bottom` à direita com `aspect-ratio:1`) — quadrados
  perfeitos que preenchem o canto sem o espaço vazio que sobrava embaixo.
  `.topbar` ganha `padding-right` reservando a faixa dos heróis.

---

## 2026-11-20 — Topbar: PERSONAGEM e STORE quadrados com glow

- Os botões **Personagem** e **STORE** saíram da faixa de botões e agora
  ocupam o canto superior direito da topbar como quadrados **78×78** com
  moldura e glow dourados (`.topbar-hero-*`) — mais destaque visual.
- Personagem mostra o retrato do char + nome; STORE mostra o coin + label.
- Fallback responsivo para telas <640px (quadrados 62×62).
- Modal de patch notes (`alpha-announce.js`) atualizado com a data da
  release e as novidades da sessão.

---

## 2026-11-20 — Aba VOUCHERS no painel Admin + voucher sem cura no treino

- **Painel Admin → aba 🎟 VOUCHERS**: lista todos os códigos definidos no
  servidor com status (ATIVO/PAUSADO/EXCLUÍDO) e contagem de resgates.
  Clicar no card abre o detalhe: recompensas, quem resgatou (login + data)
  e ações **Pausar/Retomar**, **Excluir** (com confirmação) e **Restaurar**.
- **Estado administrável por código** (`voucher_state` — tabela MySQL +
  campo no JsonStore): `paused` bloqueia novos resgates com
  "Voucher pausado temporariamente"; `deleted` responde "Voucher inválido".
  É um overlay — a definição em `store.VOUCHERS` permanece intacta.
- Novas rotas `/api/admin/vouchers` (lista), `/api/admin/vouchers/:code`
  (detalhe) e `/api/admin/vouchers/state` (pause/resume/delete/restore),
  todas atrás de `adminSession` (role=admin).
- **Treino sem cura instantânea**: `startTrainingArea` agora passa
  `keepVitals` ao `stopHunt` — entrar na área de treino vindo de uma hunt
  não enche mais HP/mana na hora (o treino não é templo).

---

## 2026-11-20 — STORE sem a aba "Vender Coins"

- Removida a aba **Vender Coins (BETA)** da STORE (venda player-to-player
  de TC por gold): saíram a entrada da navegação, o card da Home e toda a
  UI `renderStoreSell`. Os endpoints do Market no servidor permanecem
  intactos — a janela do Market não é afetada.
- Chip de PARTY recolhido agora fica no canto superior direito do cenário
  (mesma posição do painel expandido).

---

## 2026-11-20 — Cupom de streamer `buto__pvp` + modal de recompensa

- **Voucher `buto__pvp`** (STORE → VOUCHERS, 1x por conta): concede
  **+3 dias de VIP** (empilha no `vip_until`), **montaria Shock Head**
  (catálogo `shock-head`, creditada em `accounts.cosmetics.mounts`) e
  **+250 Non-Transferable Tibia Coins** (`accounts.coins_nt` — não vai
  para o `coins` normal, não pode ser vendida no market/RMT).
- **Resposta enriquecida**: `redeemVoucher` agora devolve `rewards`
  (lista estruturada por `kind`: vip/mount/coinsNt/coins/items) e `modal`
  opcional com título, intro e links sociais do criador.
- **Modal de recompensa**: resgates com `modal` abrem um pop-up
  (`openStoreVoucherModal` em `store-ui.js`) mostrando as recompensas com
  ícone próprio (coroa VIP, sprite da montaria via primeiro frame do
  sheet, coin NT), a mensagem de agradecimento e os links do streamer
  (Instagram/Twitch com logos em SVG inline). O feedback inline da aba
  VOUCHERS continua aparecendo como fallback.
- DRUWELL e demais vouchers futuros continuam funcionando no mesmo
  fluxo (inline se não definirem `modal`).

---

## 2026-11-20 — Fix: recursos da FORJE do painel admin

- **`accountAdminSaveCharacter` agora aplica `data.sharedInventory`**
  (`accountApplySharedInventory`) na resposta do grant — o autosave comum
  já fazia isso via `accountMaybeApplyShared`. Sem o rebase, `p._forgeBase`
  ficava no valor antigo e o save seguinte re-somava o delta de
  dust/slivers/exaltedCores: o admin aplicava um valor e o recurso vinha
  inflado depois (ou parecia não aplicar).
- **`mergeSharedFromPlayer` mescla `tier`/`charges` por campo** em
  instâncias já presentes no shared (antes `byId.has(id)` pulava inteiro):
  grants de tier no painel FORJE dentro de instância ativa (patch no
  authority → tick grava por merge) agora persistem, assim como consumo de
  cargas de acessórios. `loc`/`slug` continuam autoridade do shared
  (movimentos depot/market são server-side).

## 2026-11-20 — Non-Transferable Tibia Coins + voucher DRUWELL

- **Novo pool `coins_nt`** (não transferível): coluna `accounts.coins_nt`
  (migração MySQL automática) / campo `coins_nt` no JsonStore. Só pode
  ser gasto na **STORE** — o market e o RMT operam exclusivamente em
  `coins` e nunca enxergam o pool NT (coberto por teste: `debitCoins`,
  o mesmo caminho do market, não toca `coins_nt`).
- **Débito NT-first**: `db.spendStoreCoins` (atômico — MySQL usa a ordem
  de avaliação do SET, documentada no código) e `changePreyCards` foram
  convertidos; todas as compras por TC (`buyVip`, `buyCosmetic`,
  `buyBless`, `buyImbuement`, prey cards) debitam `coins_nt` primeiro e
  completam com `coins`. Ledger registra o split como ` (NT N)` na nota.
- **Voucher DRUWELL** (`POST /api/store/voucher`): +3 dias de VIP
  (empilha sobre vip_until), montaria **Roaring Lion** na conta e
  **+250 NT Tibia Coins**. `redeemVoucher` agora entende `coinsNt`,
  `vipDays` e `mount` na definição do voucher.
- **Montaria `roaring-lion`** registrada no catálogo
  (`appearancedata.js` + `appearances.json`, mountId 242): art do leão
  dourado (mesma família do Roaring Lion, looktype 570/571 — sprite
  `assets/appearance/mount/roaring-lion.base.png`).
- **Cliente**: `accountCoinsNt()`/`accountSetCoinsNt()` no tibiacoin.js;
  `storeApplyCoins` aplica o pool NT de todas as respostas de store;
  login/`accountPublicView` carrega `coinsNt`; header da STORE mostra
  "TC + N NT" quando houver; resgate de voucher aplica VIP e
  cosmetics.mounts no sessionStorage (mesma fonte que `ownsMount` lê).
- `listAccountCoinSummaries` (faturamento admin) inclui `coinsNt`.
- `tools/test_nt_coins.js` (novo, 6 testes): split NT-first, market não
  alcança NT, voucher DRUWELL completo e resgate único, montaria no
  catálogo + sprite.
- Cache-busters `nt-coins-v1` em `tibiacoin.js`, `account-client.js`,
  `store-ui.js`, `appearancedata.js`.

---

## 2026-11-20 — Guilds: redesign gi-guild (diretório + painel interno)

- Modal de GUILDS reestruturado no layout `gi-guild-*` (mockup do usuário)
  na paleta quente do jogo.
- **Diretório (2 colunas)**: cards `gi-guild-card` com moldura de ícone,
  pílula de nível, badge **SUA GUILD** dourado e **RECRUTANDO**/**CHEIA**;
  glow dourado em `is-mine`/`is-selected`, hover com elevação.
- **Botão duplicado corrigido**: "⚔️ Acessar minha guild" agora é um único
  CTA (`gi-guild-primary-cta`) na coluna esquerda. No preview à direita só
  aparece "Ver guild completa" — e apenas para guilds de terceiros.
- **Barra de EXP**: `gi-exp-track`/`gi-exp-fill` com gradiente âmbar e
  glow (`box-shadow`), label sobreposto legível — antes era um medidor
  apagado sem preenchimento luminoso.
- **Membros**: `gi-member-row` com `is-leader`/`is-vice`, ícone de cargo
  (👑/⭐), badges `gi-role-tag` coloridos por cargo (líder ouro, vice
  azul, membro neutro) e `gi-task-pill` de contribuição.
- **Painel interno**: 8 abas viraram pílulas `gi-gtab` (ativa dourada com
  glow, PVP com hover avermelhado, blink `has-pending` em solicitações);
  banner `gi-interior-banner` com avatar emoldurado + stat chips
  (✨EXP/🪙GP/💎TC); gerenciamento do líder em card `gi-manage-box`
  (ícone em grade + `gi-dark-input` + botão TC azul `gi-tc-btn`).
- Ações de membro (promover/rebaixar/expulsar) e aceite/recusa de
  solicitações viraram `gi-act-btn` compactos com hover por função.
- Handlers e dados inalterados (`data-guild-*`/`data-char-profile`);
  helper novo `guildMemberRowHtml`/`guildRoleTag`/`guildRankIcon`
  compartilhado entre preview e abas MEMBROS/RANKING/SOLICITAÇÕES.
- Cache-busters `guild-redesign-v1` em `layout.css` e `guild-ui.js`.

---

## 2026-11-20 — Analyzer: aba Forge Bonus (contador de ativações por char)

- Nova aba **⚒ Forge** no Analyser (`OTC_ANALYSERS` + `forgeTrack`):
  por personagem, contagem de ativações de **Momentum**, **Onslaught**,
  **Transcendence** e **Ruse**, com legenda e tooltips.
- Fontes de verdade por bônus (mesmo evento para o floater e o contador):
  - Momentum/Transcendence → `t:"buff"` `nome:"Momentum"|"Transcendence"`;
    o cliente agora emite `whoId` nesses eventos (o engine já emitia).
  - Onslaught → novo `t:"forge"` `nome:"onslaught"` emitido no roll
    (`forgeTryOnslaught` no cliente, `forgeRollOnslaught` no engine, nos 3
    call sites de cada: auto attack, spell e runa). O flag `fatal` do hit
    não servia — se repete em cleave/área e inflaria a contagem.
  - Ruse → `t:"miss"` `ruse:true` com `targetId` = quem esquivou (o
    cliente passou a emitir `targetId` no evento).
- Ingest: `t:"forge"`/`t:"buff"`/`miss ruse` são consumidos antes do
  filtro de `dmg` (esses eventos não carregam dano). Ativação de
  Transcendence conta a ATIVAÇÃO (buff), não cada crítico do avatar.
- Reset de sessão zera o `forgeTrack`; linhas mostram os 4 contadores por
  personagem (células apagadas quando zero, âmbar quando >0).
- `tools/test_account_charms.js` cobre a ingest dos 4 bônus por char.
- Cache-busters `forge-analyser-v1` em `layout.css`, `combat.js`,
  `analyzers.js`.

---

## 2026-11-20 — Charms: pool por conta, assign por personagem, procs ativos + Analyzer

**Modelo de dados — charms/charm points são DA CONTA:**

- `server/shared_inventory.js`: `shared.charms` (unlocks major+minor) e
  `shared.charmPoints` entram no normalize; `seedSharedCharms` migra o
  legado por personagem com **união dos unlocks + soma dos pontos não
  gastos** (flag `charmsSharedDone` nas duas stores do `db.js`);
  `applySharedCharms` espelha o pool no char (baseline `_charmPointsBase`);
  `mergeSharedCharms` faz merge por **delta** (gastos/ganhos somam sobre o
  pool sem reverter ops de outra cópia) + união dos unlocks.
- `tibiacoin.js`: `acc.charms`/`acc.charmPoints` + `bindAccountCharms(p)`
  — accessors `p.charms`/`p.charmPoints` direto na conta (mesmo padrão de
  gold/lootPouch), com migração lazy `charmsMigrated` lendo o roster bruto.
  `bindAccountCharms` chamado em `normalizePlayer` (game.js) — vale
  offline e online (o servidor aplica o espelho via
  `accountApplySharedInventory`).
- **`p.charmRace` (assign por criatura) e `p.charmsPagos` continuam POR
  PERSONAGEM** — dois chars da conta podem associar runas diferentes à
  mesma criatura e o bônus só vale para quem associou.
- `buyCharm` reatribui o mapa inteiro (`Object.assign`) — mutation
  `p.charms[id]=true` não dispara o setter do accessor.
- `ensureCyclopedia` só escreve nos accessors quando o valor muda
  (evitava um `accountSave` por ataque no hot path do `charmTotals`).

**Modal de Charms redesign (`gi-charms-panel`):**

- Novo layout em `cyclopedia-ui.js` + `layout.css` seguindo o mockup:
  topbar com regra + saldo ✦, subtabs Major/Minor, legenda
  desbloqueada/associada, corpo 2 colunas com grid de cards (ícone, nome,
  custo, tipo) e inspetor lateral (thumb, descrição, criatura associada,
  ações) — paleta quente do jogo.
- **Seletor de personagem** (`#gi-charm-char-sel`, `CYCLO.charmChar`):
  dropdown com todos os chars da conta ("Aplicar em"); assign/clear
  operam no `charmRace` do char escolhido — `charmSaveChar` persiste no
  roster e no servidor (`accountSaveCharacter`) mesmo quando não é o
  ativo. O saldo/unlocks exibidos são sempre os da conta
  (`charmPoolSync` espelha o pool do G.p no char selecionado).
- O inspector mostra "Criatura Associada (**nome do char**)": reforça
  que o assign é individual.

**Funcionalidades ativadas/auditadas (cliente + engine):**

- **Ofensivos (freeze, wound, enflame, zap, curse, divine, carnage,
  overpower, overflux):** cliente não proccava — `applyCharmDamage` era
  no-op e `charmOffensiveProc` nunca era chamado. Agora `playerAttack`
  dispara os procs no **alvo principal** (auto attack; cleave/área não
  disparam, paridade Canary/engine) com mitigação/resist do elemento e
  evento `t:"charm"` por proc.
- **Vampiric Embrace / Void's Call:** leech agora filtrado por raça
  (antes `charmTotals(p)` sem slug valia contra QUALQUER criatura — bug),
  cura capada no max e emite `heal`/`mana` no evento de charm. Engine:
  `applyOutgoingLeech` ganhou `auth/now` e emite os mesmos eventos.
- **Dodge:** ambos emitem `charm:"dodge"` + `mitigated` (dano evitado) no
  evento `miss`; cliente passa a filtrar por raça também.
- **Parry:** engine NÃO refletia (só somava no totals) — agora reflete
  `dmg*reflete%` no atacante como o cliente, com evento `dmg`.
- **Gut:** engine não aplicava; agora ambos rolam % de creature product
  extra da tabela da raça (filtro: sem currency/supply/ammo/equip) com
  evento `extra:1`.
- **Cripple/Numb:** chance de paralisar — no idle vira slow pesado de
  movimento (`slowUntil`+`slowMul`, 3s, 0.5×) no atacante alvo (cripple,
  no proc ofensivo) ou no agressor (numb, ao sofrer o golpe); honrado em
  `authoritySpeedPts` (engine) e `moveMobs` (cliente); respeita
  `imune:["paralyze"]`.
- **Adrenaline Burst / Cleanse:** implementados nos dois lados ao sofrer
  golpe da raça associada — haste `utani-hur` 10s / remove 1 condition.
- `charmTotals` (cliente+engine) ganhou `numb`/`adrenaline`/`cleanse`.
- Bless/Scavenge/Fatal/Void Inversion: sem mecânica de skin/flee/
  mana-drain no jogo — seguem inertes (descrição já diz "quando
  aplicável").

**Analyzer — nova aba Charms (✦):**

- `analyzers.js`: `OTC_ANALYSERS` + `charmTrack` por personagem — por
  runa: `procs`, `dmg`, `heal`, `mana`, `mitigated`, `extra`, `aplicado`.
- Ingest: eventos `t:"charm"` (whoId = quem proccou) e `miss` com
  `charm:"dodge"` (targetId = quem esquivou + `mitigated`).
- Dano de charm (procs + parry) também entra no `damageTrack`.
- Reset da sessão zera o `charmTrack` junto; render lista runas por
  personagem com procs× e métricas (Life Leech curado, Freeze dano,
  Dodge vezes+mitigado, Gut itens…).

**Testes:** `tools/test_account_charms.js` (novo) cobre seed/apply/merge
do pool, assigns independentes na mesma raça, accessor offline
compartilhado, totals do engine e ingest do Analyzer. Bateria AGENTS
(charms/hunts/wardrobe) verde. Cache-busters `gi-charms-v1` em
layout.css, combat.js, cyclopedia.js, cyclopedia-ui.js, analyzers.js,
account-client.js, tibiacoin.js, game.js.

**Ressalva conhecida:** o servidor valida débito de pontos via merge por
delta (nunca fica negativo), mas um save de cliente malicioso poderia
reinvindicar unlocks sem custo — mesma classe de confiança dos demais
campos client-authored fora da lista `PVP_CLIENT_HEAVY_KEYS`.

---

## 2026-11-20 — Chat dockado: sai da tela do jogo e fica SEMPRE aberto

- O `#global-chat` era overlay `absolute` dentro do `#scene-wrap`
  (canto inferior esquerdo, cobrindo o jogo). Agora o `chat.js` monta o
  chat dentro do novo `#chat-dock` — bloco em fluxo na `.col-mid`,
  logo abaixo do `scene-wrap` e acima da barra de cooldown / painéis.
- `#global-chat` virou `position: static` com `width:100%` (o overlay
  tinha `max-height`/largura proporcional à scene); o visual OTC
  (borda metal, cabeçalho, abas, input) é mantido.
- **SEMPRE aberto**: removido o botão de minimizar
  (`#global-chat-toggle`) e o handler de collapse; `applyCollapsed()`
  virou no-op que só remove a classe `collapsed` (prefs antigas com
  `collapsed:true` não dobram mais o chat). O pref `collapsed` ainda é
  lido/salvo mas não tem efeito.
- `#chat-dock:empty { display:none }` evita gap fantasma no flex antes
  do login/montagem do chat.
- Cache-busters `chat-dock-v1` em `chat.css` e `chat.js`.

---

## 2026-11-20 — Painel de party: recolhido encolhe pra esquerda (chip mínimo)

- Antes, recolher o `#party-panel` só escondia o corpo — a barra de
  200px com "👥 PARTY" continuava no canto superior direito, cobrindo o
  jogo. Agora `.party-panel.collapsed` vira um **chip mínimo encostado
  na borda esquerda do scene** (vertical: 👥 + contador + seta), com
  `top:50%/translateY(-50%)` pra não sobrepor o painel de TREINO no
  topo esquerdo. O texto " PARTY" (`.pp-label`) e o spacer somem no
  estado recolhido; clicar no chip reabre o painel normal no canto
  direito.
- `party-ui.js`: `renderPartyPanel` passa a alternar `collapsed`
  também no elemento `#party-panel` (antes só no body).
- `index.html`: markup do head ganhou `.pp-title`/`.pp-label` pra
  esconder só o texto sem perder o emoji e o contador.
- Cache-busters `party-collapse-v1` em `layout.css` e `party-ui.js`.

---

## 2026-11-20 — Topbar: personagem em destaque à esquerda + botões unificados

- **Herói do personagem** (`#btn-switch.gi-char-hero-btn`): movido pro
  início da faixa de botões — avatar do outfit em pedestal escuro com
  moldura dourada (30px, canvas proporcional em vez do 20×20 esmagado),
  **nome do personagem** (`#btn-switch-name`, preenchido no
  `paintSwitchPortrait`) + sub "Personagem", borda `#e6b84c` com glow
  suave. O label i18n continua oculto (menu mobile/acessibilidade).
- **Agrupamento com divisores** (`.gi-toolbar-divider`): [herói] |
  Admin, Calendário, Config | Cyclopedia, Guild, PVP, Party, Prey,
  Social, Store | cidade/academia.
- **Botões unificados**: `.topbar-btns .sm` ganhou quadro metálico
  escuro (gradiente `#2a2620→#1c1913`, borda `#3a3428`, raio 4px,
  hover dourado). `#btn-city` perdeu o `primary` estourado — vira
  `is-exit` discreto só quando `G.training` ("Sair da academia" com
  ícone 🚪). `#btn-store` com filete dourado, `#btn-pvp` hover avermelhado.
- **Fix lateral**: `renderTopbar` fazia `textContent =` no `#btn-city`
  e destruía os spans internos do botão a cada render — agora atualiza
  só `.topbar-btn-label`/`.topbar-btn-emoji` e alterna `is-exit`.
- Cache-busters `topbar-hero-v1` em `layout.css`, `ui.js` e
  `char-details.js`.

---

## 2026-11-20 — Limite de 4 personagens por conta + mísseis mort-area/ice-attack corrigidos

- **Limite de 4 chars por conta**: `ACCOUNT_MAX_CHARS = 4` enforced no
  servidor (`POST /api/characters` rejeita o 5º com mensagem) e no
  `showCharacterCreator`. No picker de party, quando a conta atinge o
  limite o botão "Criar personagem" vira **Logout** (o slot troca de
  lugar, mantendo sempre exatamente um botão de logout no rodapé).
- **Fix pré-existente — `db.findCharacterByName` ausente no MySQL**: o
  endpoint de criação quebrava com 500 (`is not a function`) no
  adaptador MySQL; só o JsonStore tinha o método. Adicionado
  `findCharacterByName` (LOWER(name) = LOWER(?), LIMIT 1) — sem ele a
  checagem de nome duplicado nem chegava a rodar.
- **Mísseis `mort-area`/`ice-attack` → sprites reais**: os dois nomes
  são efeitos de **hit** (fx), não projéteis — pediam `mort-area_*.png`
  inexistentes. CW death strike → `miss:"death"` + `fx:"mort-area"`
  (oficial, igual ao SPELLFX de death strike); spirits do Roost →
  `miss:"death"`/`"ice"` com o fx correspondente mantido no impacto.
- `spear_s.png` confirmado: existe e serve 200 — o `CONNECTION_REFUSED`
  era o blip do restart, sem relação com sprite faltante.

---

## 2026-11-20 — Guarda-roupa do personagem: novo layout gi-wardrobe (preview + catálogo)

- **Redesign da aba Outfit/Montarias** (`chardTabOutfit`): o layout antigo
  `.chard-outfit-*` deu lugar ao `.gi-wardrobe` em duas colunas — à
  esquerda o estúdio de prévia (palco com pedestal, sprite em 84px,
  **botão ↻ que gira a prévia** pelas 4 direções, nome do outfit +
  montaria), e à direita o catálogo com abas **Visuais/Montarias com
  contagem**, busca e grade de cards responsiva.
- **Addons viraram 2 toggles independentes** (`✓ Addon 1`/`✓ Addon 2`)
  em vez do seletor de 4 estados; o bitmask interno 0–3 e as regras de
  posse (`ownedAddonMask`) continuam valendo — pílulas não desbloqueadas
  ficam desabilitadas com dica no `title`.
- **Montaria virou switch A pé/Montado**: "A pé" desmonta; "Montado"
  abre a aba de montarias do catálogo para escolher (clicar num card
  de montaria continua equipando direto).
- **Cards do catálogo próprios** (sem depender do `cycloAppearance`):
  sprite pintado em lotes de 12/frame via `AppearanceRenderer`
  (outfit com as cores do jogador / montaria virada pro sul), nome,
  meta (`addons x/y` ou `+vel`), tag **EM USO** no equipado e 🔒 +
  `Bloqueado` nos não possuídos — clicar num bloqueado mostra toast
  explicando onde desbloquear (Addoner/Lothar/Store).
- **Cores preservadas** no painel esquerdo (4 partes + paleta compacta
  `.gi-palette`), e **Aplicar Visual** faz o mesmo do antigo Salvar
  (save + volta pra aba Personagem).
- Busca continua reativa (`CHARD.outfitBusca`), agora filtrando a
  lista antes de renderizar em vez de esconder cards no DOM.
- CSS novo em `game/css/layout.css` (todas as classes `gi-*`) na
  **paleta quente do jogo** (fundos `#0d0c0a`/`#14120e`/`#1c1913`,
  bordas `#3a3428`, acentos ouro `#d4af37`/`#e6b84c` — substituindo o
  slate-azul do mockup original); cache-busters `wardrobe-gi-v2`.
- **Ajustes pós-feedback**: catálogo exibe **apenas outfits/montarias
  desbloqueados** (filtro `"owned"`, contadores das abas acompanham),
  e a prévia escala **proporcionalmente** para caber inteira no palco
  (o canvas do `AppearanceRenderer.preview` é recortado pelo conteúdo —
  montado fica ~64×100; antes era forçado 84×84 e esmagava).
- **Paleta sem scroll + botão Random**: as 96 cores ficam em 6 linhas
  de 16 dentro da coluna (`.gi-palette`, sem `outfit-palette-compact`),
  stage reduzido pra 128px, e 🎲 **Random** no cabeçalho do grupo CORES
  sorteia as 4 partes de uma vez (save + refresh completo).

---

## 2026-11-20 — Lothar: troca aceita Loot Pouch, `enough` autoritativo e sprites que sempre renderizam

- **Fix — "NPC não confirma a troca"**: o botão Trocar usava o espelho
  local `G.p.bag`, que podia ficar atrasado, e a receita só aceitava a
  Bag — mas o loot das hunts cai na **Loot Pouch**. Agora o catálogo do
  servidor devolve `enough`/`have` por alternativa calculados sobre
  `shared.bag + shared.lootPouch` (autoridade), o `exchange` consome da
  Bag primeiro e completa da Pouch, e o modal mostra "(tem X)" por item.
  No cliente o espelho local virou só fallback.
- **Fix — sprite da montaria sempre renderiza**: o preview trocou o
  canvas/`Sprites.get` por `background` CSS do `.base.png` (mesmo padrão
  das recompensas de quest). Um 404 transitório envenenava o cache e o
  slot ficava vazio pra sempre.
- **Novo — sprites dos 2 últimos itens nome-only**: `frostheart-shard`
  (Norseman addon) e `mermaid-comb` (Oriental addon) são itens custom
  sem equivalente no client 15.x — ganharam definição própria e sprite
  emprestada de ice shard (54128) / coral comb (5945). Todos os 154
  itens de troca agora têm def + sprite.
- Drop do `marinated-sturgeon` permanece no oficial **0,01%**
  (raubritter-skirmisher, cliente + engine).

---

## 2026-11-20 — Lothar: montarias 15.x + sprites de troca, Vladrukh com drops raros, recuperação de senha por e-mail

- **Fix — troca de montaria travada no Lothar**: o Battlefrazzle (e
  outras montarias 15.x) não existiam em `APPEARANCES.mounts`, então o
  catálogo marcava a oferta como indisponível ("Aparência ainda não
  disponível no cliente") e o botão Trocar nunca habilitava mesmo com o
  item na Bag. Renderizadas as sheets oficiais do client 15.20:
  **Alpha Demonosaur** (looktype 1827), **Battlefrazzle** (1882),
  **Reliable Ram** (1936) e **Jaracal** (1962) — todas trocáveis. A
  receita falsa `hell-demonosaur` foi removida.
- **Novo — preview da montaria no modal**: cada oferta de montaria do
  Lothar mostra a sprite da montaria a receber (frame parado) e os
  ícones dos itens exigidos.
- **Novo — sprites dos itens de troca**: 75 itens sem definição nem
  ícone (reins, diapason, music box, demon-in-a-box, horseshoes,
  vouchers gnomish, peças de addons etc.) ganharam definição com cid
  oficial do `appearances.dat` 15.x + sprite renderizado em
  `assets/item/`. `frostheart-shard` e `mermaid-comb` não existem no
  client 15.20 — permanecem nome-only.
- **Fix — Marinated Sturgeon 0,01%**: drop oficial somente no
  Raubritter Skirmisher; chance ajustada de 1,5% para **0,01%**
  (cliente + engine).
- **Fix — Vladrukh sem drops raros/muito raros**: adicionados
  Blood Sceptre e Blood Crown (raros, 1,5%) e as 10 peças do set
  Norcferatu (muito raras, 0,5%): Bloodhide, Bloodstrider, Bonecloak,
  Bonehood, Goretrampers, Thornwraps, Tuskplate, Skullguard,
  Fleshguards e Fangstompers — 33 drops no total, com paridade
  cliente/engine.
- **Novo — recuperação de senha por e-mail**: link "Esqueci a senha" no
  login abre o fluxo em 2 passos (código de 6 dígitos/10 min + nova
  senha). Resposta genérica anti-enumeração, hash bcrypt, revoga todas
  as sessões da conta. SMTP usa a configuração existente; em
  `TEST_SERVER=1` o código volta como `devCode`. Confirmação por SMS
  fica desativada — `server/smser.js` é só o stub do provedor futuro.

---

## 2026-11-20 — Arean Outskirts: outfits oficiais + FOV da arena

- **Fix — FOV fora da arena**: a FOV 21×13 é centrada no centro do mapa
  OTBM (39×41), então a arena (y1014–1020) ficava acima da janela
  visível (y1017–1029) — o centermap {1020,1018} colava na borda
  superior da tela e 3 linhas da zona de spawn ficavam fora/inacessíveis.
  Adicionado `otbmBounds` {1010,1012,21,13} que recorta o mapa centrado
  no centermap: jogador nasce no centro exato da tela e 100% da zona de
  spawn fica visível.
- **Fix — 404 de projéteis (`physical_*.png`)**: as skills dos
  monstros declaravam `miss: "physical"` (nome de elemento, não de
  sprite) — o client pedia `missile/physical_<dir>.png` inexistente e o
  engine marcava `projectile` até em skill de área. O Marksman agora
  dispara `bolt` real; os `miss` mortos de skills de área (groundshaker
  do Skirmisher, swoop da Night Harpy, groundshaker do Yorik Youngbook
  no Roost e o root do Zharvorin's Spirit — que pedia
  `rooting-effect_*.png`) foram removidos. Consumers de `sk.miss`
  (client + engine) agora resolvem nome de elemento via
  `ELEMENT_MISSILE` antes de virar nome de arquivo.
- **Fix — sprites errados na Arean Outskirts (400+)**: os 4 monstros
  usavam looktypes estimados do lote livre 15.20. Corrigidos para os
  looktypes oficiais do staticdata do client 15.20 (race→outfit):
  Night Harpy **1899** (era 1901 — o looktype do Marksman), Raubritter
  Skirmisher **1900**, Raubritter Marksman **1901** e Raubritter
  Chastener **1902**. As mesmas fichas valem para a Stag Bastion.
  Sheets 9×4 re-renderizados a partir do DAT convertido.

---

## 2026-11-20 — Vladrukh: drops raros e muito raros oficiais

- **Loot do Vladrukh corrigido** — faltavam os tiers raros do loot
  oficial. Adicionados: **Blood Crown** (item novo, 116k no Yasir) e
  as 10 peças do **set Norcferatu** (Bloodhide, Bloodstrider,
  Bonecloak, Bonehood, Goretrampers, Thornwraps, Tuskplate,
  Skullguard, Fleshguards e Fangstompers) como drops muito raros.
  Blood Sceptre passou a ser classificado como drop raro, como na
  tabela oficial.

---

## 2026-11-20 — Progresso por CONTA: level/exp, nome público, bless no wipe

- **Level e EXP passam a ser da conta, não do personagem**: todos os
  personagens da conta compartilham o mesmo nível — a leitura injeta
  `accounts.level/exp` no snapshot de cada char e todo save (cidade,
  checkpoint de hunt, compras) só faz o progresso da conta AVANÇAR.
  Migração automática: `accounts.level/exp` = maior char existente.
- **Nome da conta no registro**: criar conta agora exige um nome público
  (3-24 caracteres, único) exibido no chat, ranking e perfil — o
  nickname do chat passa a ser esse nome, não mais o do personagem.
- **Ranking por jogador**: cada linha é uma conta (nome público); clicar
  no nome expande a lista de personagens daquele jogador com vocação
  e nível.
- **Bless cobrada só no wipe da PT**: morte individual não consome mais
  o flag de bless — o custo acontece quando o grupo inteiro morre
  (revive pago ou carga da Store), como antes no wipe.

---

## 2026-11-20 — Wheel of Destiny: pontos persistem durante a hunt

- **Fix — pontos da roda não salvavam**: durante uma hunt ativa o
  autosave era ignorado (instância ativa) e o snapshot autoritativo
  regravava a roda antiga no fim do combate. A roda agora viaja no
  tick como preferência do cliente (mesmo canal dos Helper presets):
  o cliente espelha `p.wheel` no `visual`, o engine sanitiza contra
  o budget real (ids válidos, `spec.max`, gasto ≤ pontos por nível)
  e aplica em `item.p` — e `enforceAuthoritativeProgress` preserva
  a roda enviada no save.
- **OK (Aplicar) não fecha mais o modal** — continua aberto para
  distribuir +1 por fatia enquanto houver pontos; fecha pelo botão
  "Close" ou pelo X do modal.

---

## 2026-11-20 — Modal de patch notes compacto

- Modal de boas-vindas/patch notes **menor** (720 → 560px, logo 96px,
  lista até 260px) e **fundo no padrão dos painéis da cidade**
  (`#23262d`, header/footer `#1b1e24`).

---

## 2026-11-20 — Wheel of Destiny: novo layout do modal (wod)

- **Palco circular** — a roda fica contida em um palco com gradiente
  radial e borda dourada metálica (`#755b29`), escondendo as bordas
  irregulares da arte original.
- **Nós claros** — ícones circulares com estados distintos:
  disponível = glow verde `#4ade80`; selecionada = borda/glow ciano
  `#38bdf8` + escala; bloqueada = apagada/grayscale. Cada nó exibe um
  mini-contador `pts/max` abaixo do ícone.
- **Inspetor direito** — painel lateral com botão "Show bonus
  summary", card da fatia selecionada (nome, progresso, descrição) e
  os controles **−1 / +1 / MAX** logo abaixo dos detalhes.
- **Ações fixas na base** — **OK (Aplicar)** dourado e **Reset**
  vermelho sempre visíveis no rodapé do inspetor.
- Layout 2 colunas com coordenadas percentuais — redimensiona junto
  com a janela; todos os ids/handlers originais preservados.

---

## 2026-11-20 — Sprite da Wand of Defiance + preços oficiais de NPC

- **Wand of Defiance** — ícone reimportado do client (cid 16096,
  32×32): o sprite anterior estava quebrado/truncado.
- **Preços corrigidos** (npcvalue oficial TibiaWiki, venda ao Yasir):
  Brooch of Embracement 0 → **14.000** · Crown 0 → **2.700** ·
  Vibrant Heart 0 → **2.100** · Telescope Eye 0 → **1.600** ·
  Vibrant Robe 0 → **1.200**.
- **Rotten Blood** (valores confirmados): Unstable Darklight Matter
  0 → **5.000** · Yellow Darklight Matter 0 → **5.000** ·
  Darklight Obsidian Axe 0 → **8.000**.
- Verificados já corretos: Dark Obsidian Splinter 4.400 e
  Darklight Basalt Chunk 3.800.

---

## 2026-11-20 — Modal de patch notes redesenhado

- O aviso pré-login (`alpha-announce`) agora usa o layout `gi-patch-*`:
  faixa "BETA OFICIAL" no topo, logo hero, bloco de boas-vindas, barra
  dourada de data/hora, lista com badges **NOVO**/**FIX** parseados do
  prefixo de cada bullet, footer com botão OK dourado e copyright.
- Itens sem prefixo renderizam como texto puro (sem badge). Badge FIX
  em azul, NOVO em vermelho.
- Conteúdo atualizado: timestamp 20/11 e os 5 updates mais recentes
  (Order of the Stag, Roost of the Graveborn, Dragon Ancestor Spirit,
  badge "!" de quests, fix do loot de boss) no topo da lista.

---

## 2026-11-20 — Notificação "!" de recompensa de quest a coletar

- Sempre que uma missão de quest está concluída e a recompensa ainda
  não foi resgatada, um badge **"!"** dourado aparece:
  - no botão **QUESTS** da topbar (`#btn-quests`), e
  - no **card da quest** dentro do modal QUESTS (sobre o retrato).
- Detecção por quest via `rewardReady(p)` no `QUEST_DEFS`:
  - **Roost of the Graveborn** — Crypt Runes (M3, auto-resgate ao abrir)
  - **Order of the Stag** — Royal Bounacean Advisor Outfit (M3)
  - **Make Believe** — outfit/elmo/montaria/arma Moonsilver pendentes
  - **Book World** — Illuminator Outfit · **Bloody Tusks** — Gloom Maw
  - **Primal Ordeal** — Noxious Ripptor (Hazard 6, claim manual)
- O badge do botão atualiza em todo `renderAll`; o do card no render do
  modal. Some ao resgatar/receber a recompensa.

---

## 2026-11-20 — Dragon Ancestor Spirit: outfit corrigida + novo modal de troca

- **Outfit corrigida** — o retrato do NPC usava o looktype 1899, que é a
  Night Harpy (o NPC aparecia como uma ave). Agora usa o looktype 1883
  (dragão espectral sombrio). Importer atualizado para não regredir.
- **Modal dedicado** — a troca de Crypt Runes saiu do painel genérico
  para um layout próprio (`gi-crypt-*`): cabeçalho com retrato do NPC,
  citação, grade de 5 runas com destaque `.is-owned` nas que o jogador
  possui, caixa de recompensa com a roleta de armas Crypt, botão
  TROCAR que só habilita (`.is-ready`) com as 5 runas e status de
  bloqueio. O botão Fechar usa o fechamento padrão do modal de NPC.
- Regras inalteradas: 1 de cada runa → 1 arma Crypt aleatória com os
  mesmos pesos oficiais; débito antes do giro e crédito na Loot Pouch.

---

## 2026-11-20 — Roost of the Graveborn: Missão 1 reduzida para 500 kills

- A Missão 1 da quest (`MISSION_DEFS["unhallowed-crypt"]`) passa de
  **5.000 para 500 kills** na Unhallowed Crypt para liberar a cadeia de
  bosses (Adventurer Group → … → Bonelord's Phylactery). Label,
  descrição da quest, `roostState` (progresso/conclusão) e testes
  atualizados. Progresso já acumulado continua valendo — quem tinha
  ≥500 kills tem a missão completa automaticamente.
- `game/js/roost-graveborn.js` → `?v=roost-m1-500-v1`.

---

## 2026-11-20 — Reward Chest: loot de boss aparece na Loot Pouch na hora + correções de integridade

- **Bug corrigido**: ao recolher o loot de boss online, o item não
  aparecia na Loot Pouch até trocar de personagem. `rewardChestApplyServer`
  atualizava os dados mas nunca repintava o painel `#lootpouch` (na cidade
  não há loop de render — só `renderAll` o atualizava). Agora repinta
  Loot Pouch, mochila e Supply Stash no ato do claim.
- **Duplicação corrigida (servidor)**: o patch do claim dentro de
  instância ativa não rebasiava `_pouchBase` — o split
  terminal/dirty via `pouchDelta` somava o MESMO delta de novo e os
  itens entravam duplicados no shared. O patch agora rebasia a
  baseline de todos os membros que compartilham a pouch por
  referência (mesmo padrão de `syncInstancePouchCopies`).
- **Ressurreição de bundles corrigida**: `rewardChestBundles` é array
  compartilhado por referência entre os membros da conta na instância
  (`shareInstanceContainers`). Remover bundle via `filter()` trocava a
  ref só no personagem que clicou — o tick seguinte ressuscitava o
  pacote nos demais. Remoções agora são `splice` in-place
  (`rewardChestRemoveBundleIfEmpty`/`rewardChestCompactBundles`), com
  paridade no cliente.
- `tools/test_boss_reward_online.js` cobre: remoção in-place com ref
  compartilhada, rebase de `_pouchBase`, repaint e aplicação do estado
  do claim (pouch/stash/chest) num sandbox.
- `game/js/reward-chest.js` → `?v=reward-claim-repaint-v1`.

---

## 2026-11-20 — Modal de hunts: Ferumbras Ascendant movido para HUNTS 250+

- As 3 hunts de Ferumbras Ascendant (**Ferumbras Ascendant Way**,
  **Grounds of Damnation/Tafariel** e **Grounds of Destruction/
  Apocalypse** — todas minLevel 250) saíram da seção dedicada
  "FERUMBRAS ASCENDANT" e entram em **HUNTS 250+** no modal.
- `game/js/hunt-sections.js` → `?v=ferumbras-250-v1`. A `cat`
  `ferumbras-ascendant` dos hunts permanece (só a seção mudou).

---

## 2026-11-20 — The Roost of the Graveborn Quest — informações in-game atualizadas

A página da quest (QUEST_DEFS `roost-of-the-graveborn-quest`) agora
descreve as mecânicas realmente implementadas de cada encontro — não
mais só a cadeia nominal:

- **Descrição** reescrita: M1 5.000 kills na Unhallowed Crypt →
  cadeia de 4 bosses com as mecânicas de cada um (avatares + Bright
  Crystal + Fatal Bug; vulcões→Flame Totems/imortalidade; Ice
  Crawlers; Bonelord Totems invulneráveis) → Phylactery em 2 fases
  (Soulcages de pool compartilhado + dragon spirits; Phylactery + 4
  Enthralled Dragons sob os gazes) → 5 Crypt Runes.
- Novo painel **"MECÂNICAS DA CADEIA"** no detalhe da quest, com uma
  linha de estratégia por boss.
- `game/js/roost-graveborn.js` → `?v=roost-info-v1`. Nenhuma
  mecânica alterada — apenas a informação exibida.

---

## 2026-11-20 — The Order of the Stag Quest (350+) — 3 missões

A quest que amarra a região da Isle of Ada: duas missões de caça nos
hunts 400+ recém-lançados e o boss final, com recompensas oficiais.

### Missões (registradas como MISSION_DEFS dos hunts)

- **M1 — Stag Bastion**: eliminar **500 monstros** na hunt.
  Recompensa: **The Mariner's Compass from the Antoinette** ×1 —
  item oficial `itemid 52759`, `w 30`, **extra slot com arm 3**
  (a pedido do jogador; oficialmente é um extra-slot item).
  `npcvalue 0` → **sem comprador NPC → sell 0**.
- **M2 — Arean Outskirts**: eliminar **50 Night Harpies**
  (contador `monster:"night-harpy"` — só harpias contam).
  Recompensa: **acesso ao Court Warlock** (`bossAccess`); o
  requirement do boss agora é `level 400 + mission arean-outskirts
  + access court-warlock` — com migração automática para quem já
  tiver a missão completa.
- **M3 — Court Warlock**: derrotar o boss. Recompensa: **Royal
  Bounacean Advisor Outfit (addon 1 + 2)** — looktypes oficiais
  m=1436 / f=1437 (já presentes no `appearancedata`), concedida
  automaticamente ao abrir a quest após o kill
  (`missionsDone["order-of-stag:outfit"]`).

### Detalhes

- `QUEST_DEFS["order-of-the-stag-quest"]`: level 350, `questType:
  "boss"`, renderDetail próprio com barras de progresso das 3
  missões, ícone do compass, preview da outfit e requisito 350+.
- Paridade: progresso por hunt counter (`p.missions[huntId].progress`)
  — engine incrementa `.kills` e `.progress[slug]` a cada kill;
  claims/recompensas pelo fluxo genérico de missões
  (`tryCompleteMissionRewards`) + `missionsDone` sincronizado à conta.
- Kills já registrados nos hunts (progress acumulado desde o
  lançamento) contam retroativamente — mesmo comportamento da
  missão de 5.000 da Unhallowed Crypt.
- `game/js/court-warlock.js` (`?v=order-of-stag-v1`), ícone
  `assets/item/mariners-compass-from-the-antoinette.png` (cid 52759).

---

## 2026-11-20 — Court Warlock — boss 400+ final da The Order of the Stag (update 15.20)

### Ficha oficial

- **race_id 2741 · looktype OFICIAL 1903** (decodificado do bestiário
  do client 15.20) · **hp 120.000** · **exp 147.000** · Archfoe;
  walksthrough Fire/Energy/Poison, para-immune, sense-invis;
  cooldown 20h (oficial: resetável com Twisted Marionette).
- Sala `court_room.otbm` — center {1021,1025} / bossspawn {1021,1022} /
  playerspawn {1021,1028} (coords oficiais), z=7.

### Encontro oficial em 3 fases (Spoiler da quest)

- **F1 — Raubritters**: waves spawnam **na posição do jogador** —
  Poisoned (imune earth), Frozen (imune ice), Raging (imune fire),
  Energised (distance fighter, imune energy); hp oficial 35.000.
  **4 do mesmo tipo vivos → viram a versão enraivecida** (+hp/dano).
  Teleporte periódico pela sala + **terreno especial** (as 12 células
  de ground 500 do OTBM, anel central) causa **Death Damage alto por
  exposição**.
- **F2 — Falcons**: após as waves a sala enche de **Falcon Knights e
  Falcon Paladins**; o terreno especial some.
- **F3 — Court Warlock**: entra com **menos HP conforme a luta**
  (implementado: hp base + 15k por transformação forçada).
- Paridade: `tickCourtWarlock` + bind em `arenaBossBindMechanics` no
  engine; `courtWarlockBossInit/BossTick/Cleanup` no cliente
  (`court-warlock.js`), hooks em `combat.js`/`game.js`.

### Loot oficial completo

- **Stag Set** (10 peças, lvl 350, upgrade class 4, ids oficiais
  52348–52357): helmet/robe/plate/legs/shinguards/boots/footwraps/
  spellbook/scrolls/shield — "Negotiable", **sem comprador NPC →
  sell 0** (padrão das crypt weapons).
- **Twisted Marionette** 52746 — npcvalue 125.000 (Yasir), drop raro.
- **Wooden Spellbook** 25699 — npcvalue 12.000 (Talila/Valindara).
- Spellbook of Mind Control, Terra Hood, Lightning Headband, Magma
  Coat, Blue/Red Gem, moedas (até **500 cc very rare**), poções
  ultimate (health/mana/spirit).
- Looktypes dos Raubritters **estimados** do lote livre 15.20
  (não-bestiário, sem ficha pública): poisoned 1895, frozen 1890,
  raging 1910, energised 1909; enraivecidos 1888/1885/1919/1882.
  Valores de waves/teleporte/bônus de hp são design documentado.

### Stag Bastion — hunt 400+ (mesma sessão)

- `stag_bastion.otbm` (20×19, z=7): spawn radius oficial
  {1017,1020}–{1025,1028} (81/81 caminhável), center {1020,1024},
  **respawn 8–10** (pack 9).
- **3 Raubritters de hunt** (fichas OFICIAIS do wikitext):
  - **Skirmisher** — melee: hp 11.000, exp 8.550, armor 100, mit 3.92
  - **Chastener** — conjurador elemental + escudo: hp 10.000, exp 9.500,
    armor 80, mit 3.68
  - **Marksman** — distance fighter oficial: hp 10.500, exp 9.025,
    armor 90, mit 3.45
  - resistências oficiais (dmgMod→resist), walksthrough campos,
    para-immune + sense-invis; looktypes estimados (1908/1920/1889).
- **Loot oficial completo** — creature products novos: stag parchment
  (52664→3k), silver poniard (52662→2k), cuirass plate (52663→1k),
  bottle of raubritter lager (52745→sem comprador), marinated sturgeon
  (52638→sem comprador), crystalline arrow, rings plasma verde/laranja
  (23531/50150→8k); placeholders de preço corrigidos ao oficial
  (shockwave amulet 3k, magma amulet 1,5k, gold ingot 5k).

### Arean Outskirts — hunt 400+ (mesma sessão)

- `arean_outskirts.otbm` (39×41, z=7): spawn rect oficial
  {1015,1014}–{1023,1020} (63/63 caminhável), center {1020,1018},
  respawn 8–10 — hunt mista Isle of Ada.
- **Night Harpy** (ficha oficial): hp 14.000, exp 21.000, armor 90,
  mit 3.92, speed 190, Bird/Hard — resistente earth 40%/fire 30%,
  fraca a ice/death/holy; loot oficial: potions 8-12, **night harpy
  feathers** (52633→5k), gems gigantes e 100cc very rare.
- + os 3 Raubritters (mesma área oficial da Isle of Ada).
- Correções de preço: 5 giant gems placeholder → npcvalue oficial
  (50k–90k).

### Correções de looktype (staticdata do client 15.20)

- Adventurer Group: yorik 268 · percy 137 · grendel 144 ·
  fiona 1681 · nigel 1837 (estimativas anteriores substituídas).
- Zharvorin's Spirit → 1884 (1903 é o looktype oficial do
  Court Warlock — colisão resolvida).

---

## 2026-11-20 — The Roost of the Graveborn Quest — boss quest 450+ (update 15.20)

### Progressão (oficial)

- **M1** — 5.000 kills na Unhallowed Crypt → libera **Adventurer Group**
  (The First Dragon, `first_dragon.otbm`).
- **M2** — cadeia sequencial de 4 bosses → libera **Bonelord's
  Phylactery** (boss final):
  1º Adventurer Group (first_dragon) → 2º Eldritch Dragon Lord
  (Under Fire, `eldritch_dl.otbm`) → 3º Ice Horror (The Frozen Hoard,
  `ice_horror.otbm`) → 4º The Gravedigger (The Last Dragon Soul,
  `gravedigger.otbm`).
- **M3** — derrotar a Phylactery (`bonelords_phylactery.otbm`) →
  **1 de cada Crypt Rune** (auto-resgate ao abrir a quest).

### Bosses (fichas oficiais 15.20)

- **Adventurer Group** (The First Dragon, `first_dragon.otbm`,
  center {1029,1031} / bossspawn {1030,1027} / playerspawn {1029,1034}) —
  encontro oficial **multi-membro**: a sala abre com **5 aventureiros
  por vocação** (Yorik=Knight 2712, Percy=Paladin 2713, Grendel=Druid
  2714, Fiona=Sorcerer 2715, Nigel=Monk 2716 — HP só Nigel é oficial,
  155k) + uma **Bright Crystal** estática (oficial: explode em Mana
  Drain AoE raio 2 ao morrer — drena 35% da mana máx.).
  - **Transformação oficial**: membro em vida vermelha (≤30%) vira o
    **avatar da vocação** — Steel 1593 / Light 1594 / Storm 1595 /
    Nature 1596 / Balance 1823 — que acerta **crítico em todos os
    ataques** (+30%) e **sofre 30% menos dano**
    (`def.damageTakenMul`, funnel único em `applyOutgoingDamage`;
    `mob.critAll` no melee + skills). Ordem de abate livre — a
    estratégia oficial é um avatar por vez.
  - Os 5 caem → **Fatal Bug** (race 2773, `lookItem 52836`, voices
    oficiais "BRRRRMM"/"I'm bugged!") entra na sala; matá-lo encerra e
    credita `adventurer-group`. Loot oficial dele: Ancient Crypt Rune
    + Worn Guide Book (rare). HP/XP ocultos — 520k/750k estimados.
- **Eldritch Dragon Lord** (Under Fire, `eldritch_dl.otbm`, center
  {1021,1028} / bossspawn {1021,1024} / playerspawn {1021,1030}) —
  race 2739, looktype 1879, exp 750.000, 680k hp; fire imune (oficial:
  se cura com fogo). **Vulcões oficiais**: 4 vents fixos
  ({1017,1024} {1026,1024} {1016,1034} {1026,1033}) que acumulam vida e
  evoluem **Pulsating Lava → Eruption → Flame Totem** (~18s/estágio,
  vent destruído respawna como lava em 30s). **3+ Flame Totems vivos →
  boss IMORTAL** (`mob.eldritchImmune` → dano 0 no funnel
  `applyOutgoingDamage`; totens atacam nova de fogo). Objetos oficiais:
  Eruption 51952 / Flame Totem 51953 (lookItem); Pulsating Lava sem
  objectID público → lava vent 391.
- **Ice Horror** — race 2733, looktype 1881, **hp oficial 542.700**,
  exp 259.000; ice 0% (imune), Death Ring 950+, Great Energy Wave 1300+.
  Sala `ice_horror.otbm` nas coords oficiais (center {1030,1029},
  boss {1030,1025}, player {1030,1031}). **Invoca Ice Crawlers**
  durante a batalha — sprite da Crystal Spider oficial ("looks the
  same as a Crystal Spider"), até 3 vivos, um a cada 12s
  (`tickIceHorror` no engine + `iceHorrorBossInit/BossTick/Cleanup`
  no cliente).
- **The Gravedigger** — race 2721, looktype 1880, exp 750.000;
  Fire Ball 600–800 (oficial). Sala `gravedigger.otbm` nas coords
  oficiais (center {1023,1032}, boss {1023,1029}, player {1023,1035}).
  **Invoca Bonelord Totems ×2** (oficial `Summon amount=2`) — objetos
  `lookItem 51192` **invulneráveis** (todos os dmg mods 0% →
  `damageTakenMul 0` no funil) que fazem área de morte; cooldown oficial
  resetável com Shrunken Head.
- **Bonelord's Phylactery / Bone Overlord** — race 2771,
  `lookItem 52831`, exp 1.000.000, 850k hp; earth 110% (fraco).
  Batalha máx. oficial 900s. Sala `bonelords_phylactery.otbm`
  (boss {1026,1025}, player {1026,1035}). Encontro oficial em
  **2 fases** (`tickBoneOverlord` + `boneOverlordBossInit/BossTick/
  Cleanup`):
  - **Fase 1** — 4 **Soulcages** (`objectID 52546`, hp oficial 120.000
    cada, **pool compartilhado**: dano em qualquer uma drena todas —
    propagado por delta de sync, nunca min() das vivas) + 4 **dragon
    Spirits imunes a todo dano** (Zharvorin/rooted, Myzareth/feared,
    Scarith/drunk, Elyrax/slowed — Energy Missile 450+ e Bleed
    Explosion 800+ oficiais); espírito a ≤2 sqm da sua cage **cura o
    pool** (~5.000/turno oficial) e teleporta à cage quando o pool
    cai abaixo de 50%. Resistências oficiais das cages: Zharvorin
    fraco Death+Physical, Myzareth fraco Energy, Scarith fraco Ice
    (mitigation 3.45 oficial), Elyrax fraco Death+Holy + Holy Chain
    1600+.
  - **Fase 2** — pool zerado → a **Phylactery entra** junto de **4
    Enthralled Dragons** ao sul (atravessam Fire/Energy/Poison —
    resist 100% oficial; life drain vital). Até 4 de cada invocável,
    como pedido.
  - **Gazes** durante toda a luta (~20s): *An Eye* (fuse 5s → 30% maxHP
    agony raio 2), *Wraithfire* (15% hp atual + campo 52441), *Mana
    Drain* (5% maxMP ×5), *Curse* (4 explosões físicas), *Bone Barrier*
    (4 barreiras objectID 6972 hp 10.000 ao redor do jogador —
    simplificação documentada do teleport à sala lateral).
  - Looktypes dos summons são **estimados** do lote livre 15.20
    (dragão 1883; espíritos 1886/1903/1904/1905) — o appearances.dat
    não traz nomes.
- Cooldown **20h** em todos; gates `enforced` + `killsRequired`
  sequencial (boss modal "ROOST OF THE GRAVEBORN 450+").

### NPC Dragon Ancestor Spirit

- `crypt-exchange` (catálogo de NPCs): exige **1 de cada Crypt Rune**
  (fiery/icy/deathly/ancient/necromantic) e troca por **1 arma Crypt
  aleatória** — debita antes do giro (troca persistida).
- Roleta gif igual à do Make Believe: preview ciclando ícones + giro
  que desacelera até o sorteado. Pesos oficiais (Crypt Runes
  Statistics): Spine 82/15,8% · Slicer 79/15,3% · Bile 76/14,7% ·
  Strike 75/14,5% · Splitter 73/14,1% · Breaker 69/13,3% ·
  Jaw 64/12,4%.

### Itens novos (12, cids oficiais 15.20)

- 7 **Crypt weapons** lvl 450 cls 4 — sell 0 ("Negotiable", sem
  comprador NPC): spine (bow pal, atk+8 hit+5 dist+3 range6 ice+5%),
  slicer/splitter/breaker (sword/axe/club knight, atk 58 def 33 +4),
  strike (fist monk, atk 45 def 20 fist+4 ml+1), bile (wand sorc,
  85-135 physical, range 7, ml+4, fire+6%), jaw (rod druid, range 5,
  ml+4, energy+6%). **ids 52332–52338 corrigidos** (estavam 51309–15
  no weapondata).
- 5 **Crypt Runes** — sell 0 (quest, npcvalue 0): cids 52657–52661.
- Creature products novos (Yasir, npcvalue oficial): worn-guide-book
  250k, golden-claw 250k, shrunken-head 250k, ancient-scales 400k,
  soul-trap 250k, skull-tendril 650k, bone-spikes 1,5M, icy-scales
  250k, icy-horns 250k, frozen-crapace 500k, dragon-tongue 550, shard
  2.000 (id 7290 — item antigo que faltava no catálogo).

### Sprites e mapas

- Sheets 9×4 reais do DAT: eldritch (1879), gravedigger (1880),
  ice-horror (1881); sheets estáticos dos `lookItem` 52836/52831;
  portrait do NPC (looktype 1899); 166+ tiles importados dos 5 OTBMs
  (2 ids invisíveis: 33720/51935 metadata).
- Paridade cliente/servidor: `roost-graveborn.js` carrega no sandbox
  do engine + `registerMonsters(MONSTERS)` + 5 HUNTS `*-room`.

### Teste

- `node tools/test_roost_graveborn.js` — OTBM bounds/spawns conectados,
  cadeia de gates, fichas oficiais, cids/preços, sheets, âncoras,
  roleta ponderada (40k giros), troca 5-runas, paridade engine.

---

## 2026-11-20 — Unhallowed Crypt — nova hunt 400+ (update 15.20)

### Hunt

- **Unhallowed Crypt** (HUNTS 400+): mapa oficial OTBM 34×27 z=7
  (bounds 1009–1042 × 1016–1042), centermap {1027,1030,7}, zona de
  spawn {1021,1028}→{1030,1034} 10×7 = 60 sqm conectados, respawn de
  **8 a 12 monstros por onda**.

### Monstros (fichas oficiais TibiaWiki/tibia.gg)

- **Creepy Crawler** — 27.000 hp / 22.380 exp, armor 100, mit 6.60,
  speed 260, raceId 2763, looktype 1890. Ability oficial **Fear (2s)**
  (mesmo modelo do Soul War: condição no cliente, fx no servidor).
- **Crypt Construct** — 25.000 hp / 19.730 exp, armor 100, mit 5.36,
  speed 240, raceId 2760, looktype 1887. **Area Healing oficial**
  10.000–13.250 (uncommon) como defSkill de cura.
- **Crypt Fiend** — 30.000 hp / 19.070 exp, armor 140, mit 4.39,
  speed 240, raceId 2758, looktype 1885, som oficial "Uhhh!".
- Todas: Skeletons/Undead **Challenging** (200/2.000/5.000 → 100
  charms), melee, paraimmune + veem invisível, sprites 9×4 reais
  (4 direções) renderizadas do DAT convertido.

### Itens novos (7, cids do update 15.20)

- amber 20.000 · necromantic-core 10.000 · giant-tusk 6.000 ·
  toe-nails 4.500 · crystallized-death 3.000 ·
  cluster-of-crystallized-death 9.000 (Yasir)
- **fetid-heart: sell 0** — item de quest (5 Ancestral Charges), sem
  comprador NPC oficial.

---

## 2026-11-20 — Prey Cards: seleção paga de criatura + 3º slot na Store

### Prey

- **SELECIONAR (qualquer criatura)** — novo botão em cada slot de prey
  (ativo ou inativo) abre o picker com todas as criaturas caçáveis,
  com busca: escolhe qualquer uma — mesmo fora da grade de 9 — por
  **1 Prey Card** (o `ListAll_Cards` oficial; `isPreyExclusive` só entra
  nesse pool). O bônus rola normalmente e o timer de 2h começa. Serve
  também para trocar a criatura de uma prey ativa.
- **3º slot de prey por conta** — compra permanente na **Store → Preys**
  por **50 Prey Cards** (`/api/store/prey-slot`, débito + grant em um
  único UPDATE atômico). Desbloqueia o slot 3 em todos os personagens
  da conta via `cosmetics.preySlot` (o unlock por 250k de gold por
  personagem segue valendo).

### Fix

- **Make Believe — Illuminated Warrior/Radiant Nimbus** — os claims
  persistiam só `missionsDone` no servidor enquanto o cosmético ficava
  no sessionStorage; `wardrobe.migrate()` agora deriva os cosméticos por
  conta dos claims (outfit com addons 1+2, montaria) em toda leitura do
  wardrobe — cura retroativa de quem já resgatou.
- `test_store.js` — `adminSummary` exige role admin real (TEST_SERVER
  não é bypass); assert desatualizado corrigido.

---

## 2026-11-19 (v2) — Savestate global sem desconexão + visual gótico do login

### Server save → savestate global

- **Fim da desconexão das 00h** — o server save não derruba mais o
  processo: às 00:00 (America/Sao_Paulo) o servidor executa um savestate
  global — libera a recompensa diária de exercise weapon, marca o cache
  quente de PvP como sujo (o próximo tick commita o blob inteiro da
  batalha no banco) e flusha o runtime do JsonStore. Jogadores seguem
  online, sem countdown de manutenção.
- `SERVER_SAVE_EXIT=1` restaura o restart legado supervisionado (uso
  exclusivo de ops/deploy). A topbar passa a exibir "DAILY RESET IN".

### Visual da entrada (login / seleção / loading)

- **Background Verão 2026** — novo wallpaper global
  (`backgroundverao2026.webp`), sem filtros escuros sobre a imagem
  (`#login-bg`/`#login-overlay` transparentes).
- **Login sem modal** — caixa transparente integrada ao ambiente;
  logo e botões LOGIN/CREATE ACCOUNT (arte) mantidos, sem moldura
  amarela atrás da arte.
- **Seleção de party gótica** — moldura dourada com ornamentos de canto
  em SVG, header "Selecione sua Party • Global Idle" + saldo de TC,
  cards com alça de arraste, badge 👑 LÍDER, level verde e botão ENTRAR
  outlined; rodapé com botões primário/secundário/danger.
- **Loading bestiário** — mesmo padrão gótico: pedestal iluminado com
  sprite flutuante, badge elemental colorido (HOLY/FIRE/ICE/DEATH/
  EARTH/ENERGY), pills HP/EXP/ARMOR e barra de progresso dourada com
  contador fixo `N/M` (tabular-nums).

### Outras correções acumuladas

- **Phosphorus** — mapa OTBM com bounds reais (crop correto), sem
  cooldown, mecânica Agony em área 3000–5000 (20% a cada 8s, true
  damage), missile físico corrigido (fim do 404 physical_w.png).
- **PvP multi-guerras** — cache de batalhas sem thrash (PVP_AUTH_CACHE_MAX),
  pool MySQL configurável (MYSQL_POOL_LIMIT=25) e lock de conta com 1 query
  (fim do N+1 de rosters).
- **Topbar** — botões padronizados (mesmo tamanho/espaçamento/ícones).
- **FOV +1 coluna** em todas as hunts — laterais do combate sem faixas
  pretas.
- Regressões de testes corrigidas (pillar-of-dark-energy restaurado no
  mobsheetdata, asserts de cache-bust/SHA atualizadas).

---

## 2026-11-19 — RMT: recompra oficial de Tibia Coins via PIX

### Novo módulo (economia)

- **Market → aba RMT** — o servidor passa a recomprar Tibia Coins dos
  jogadores com pagamento manual via PIX: dashboard (saldo, cotação,
  reservadas, últimas transações), formulário de venda com simulação e
  confirmação, cadastro de dados PIX do titular (CPF/CNPJ/e-mail/
  telefone/chave aleatória) e histórico de tickets com linha do tempo.
- **Reserva atômica de TC** — ao criar a solicitação as TC são debitadas
  na mesma transação de banco (FOR UPDATE + UPDATE condicional); TC
  reservadas não podem ser usadas em market, transferências ou outras
  solicitações. Devolução idempotente em cancelamento/reprovação.
- **Cotação fixa configurável** — padrão 1.000 TC = R$ 10,00; cada
  ticket grava snapshot imutável da cotação e dos dados de recebimento.
  Valores sempre em centavos inteiros (nunca ponto flutuante).
- **Máquina de estados** — pending → under_review → approved →
  payment_processing → paid, com rejected/cancelled; comprovante PIX
  (upload jpg/png/pdf com SHA-256) é obrigatório para concluir.
- **Painel admin → aba RMT** — tesouraria (TC compradas/reservadas,
  comprometido, caixa disponível), fila com filtros, tela do ticket com
  ações por permissão, configurações com histórico e auditoria.
- **Segurança** — permissões granulares RMT_* (nova coluna
  accounts.admin_perms; role=admin continua super), PIX/CPF cifrados
  AES-256-GCM (RMT_ENC_KEY) e exibidos mascarados, logs administrativos
  append-only em rmt_admin_logs, ledger reusa coin_ledger, rate limits,
  elegibilidade (idade da conta, bans, rejeições repetidas, fila aberta).
- **Backend**: server/rmt.js + tabelas rmt_requests, rmt_payment_profiles,
  rmt_settings(+history), rmt_admin_logs, rmt_receipts — MySQL only;
  em modo JSON o módulo responde indisponível.

---

## 2026-11-17 (v2) — Norcferatus Fortress, Vladrukh e Bloody Tusks Quest

### Novo conteúdo

- **Norcferatus Fortress (400+, hunt)** — a fortaleza dos vampiros do
  update 15.10: Dworc Shadowstalker, Gloom Maw, Norcferatu Heartless,
  Norcferatu Nightweaver e Orclops Bloodbreaker (pack 8–10, **respawn
  de 8 em 8 segundos**). Mecânica própria: a cada respawn há **3% de
  chance de nascer 1 Varg extra** além do pack. Loot completo com os
  creature products do update — Blood Amulet, Norcferatu Talisman,
  Chain Leash, Piece of Frozen Night, Heart Amphora, Pot of Orcish
  Warpaint, Spiked Gorget/Bracers, Blood Hood, Orcish Toothbrush,
  Bone Fibula, Bloodshot Giant Eye, Ritual Bone Knife, Bone Rattle e
  Greater Garlic Necklace (10k no Haroun).
- **Vladrukh (400+, boss)** — o lorde Norcferatu: 390.000 HP, sala
  própria na câmara sul da fortaleza, cooldown de 20h. Loot com
  **Blood Sceptre** (178k no Yasir), Greater Proficiency Catalyst,
  Blood Preservation, catalisadores de proficiência e poções supreme/
  ultimate em quantidade.
- **Bloody Tusks Quest (400+)** — Missão 1: derrotar **5 Vargs** na
  Norcferatus Fortress libera o acesso ao Vladrukh; Missão 2:
  derrotá-lo concede a **montaria Gloom Maw** (resgate único por
  conta).

### Ajustes

- **Urmahlullu the Weakened** — HP reduzido de 500k para **150k**.
- **Mimar Haffar** — movido para a seção **BOSSES 800+** (o requisito
  oficial já era nível 800 + Doctor Marrow + Make Believe M1).

---

## 2026-11-17 — Book World, Sir Leonard, Make Believe Quest e 8 novas hunts/bosses

### Novo conteúdo

- **Book World (150+, hunt)** — a biblioteca viva do update 15.10:
  Bluebeak, Bramble Wyrmling, Crusader, Hawk Hopper, Headwalker e
  Lion Hydra (respawn 6–8), todos Inkborn com loot oficial — incluindo
  Paper Boat, Star Ink, Book with a Dragon/Hourglass, Sealing Wax e o
  novo Cookbook (produto de criatura, vende no Yasir).
- **Sir Leonard (150+, boss)** — o centauro-menestrel guardião da Book
  World: sala própria, melee + UE de terra + Death Strike + Bomba
  Musical, invoca até 5 Crusader Guardians, cooldown 2h. Loot com os
  raros **Ink Blade/Quill/Claw/Vine/Brush**, Axe e Helmet of Sir
  Leonard, Gearwheel Chain e Proficiency Catalyst.
- **Book World Quest (150+)** — Missão 1: derrotar 1.000 monstros em
  Book World libera o acesso ao Sir Leonard; Missão 2: derrotá-lo
  concede a **outfit Illuminator com addons 1 e 2** (resgate único por
  conta).
- **Urmahlullu the Weakened (150+, boss)** — estágio único de 500k HP
  com a sala própria e loot completo.
- **Bashmuul - Issavi (250+)** e **True Asuras - Thalassara (400+)** —
  novas hunts OTBM com sprites e loot oficiais.
- **Moonstone Castle (400+, hunt)** — os cavaleiros de pedra-lua da
  Make Believe, porta de entrada da quest 800+.
- **Make Believe Quest (800+)** — quest em 4 missões encadeadas:
  2.500 kills em Moonstone Castle liberam os bosses **Mimar Haffar** e
  **Maior Domus**; matá-los libera a hunt **Radiant Skyhold (800+)**;
  5.000 kills lá liberam o World Boss **Phosphorus** (lobby até 5,
  level 800+). Recompensas finais por conta: outfit **Illuminated
  Warrior** com addons, montaria **Radiant Nimbus** e sorteio com
  animação de roleta de **1 arma + 1 equipamento Moonsilver**.
- **4 hunts OTBM anteriores** também entram neste deploy: **Buster
  Spectre - Darashia (150+)** e **Putrefactory, Darklight Core e Gloom
  Pillars (BLOOD ROTTEN 600+)** — a ala da Blood Rotten Quest com
  Wandering Pillar, Darklight Matter e Basalt.
- **HP oficial dos World Bosses** — Deathstrike 200k, Gnomevil 250k,
  Abyssador 340k, Baron/Count/Duke 350k, World Devourer 25k, Pale Worm
  420k, Goshnar's Megalomania 620k (valores de teste removidos).
- **Urmahlullu entrou no sorteio de boss do dia** (daily boost).

### Melhorias e correções

- **Cadeado nas hunts com requisito** — o modal de hunts mostra 🔒 com
  o motivo (nível, boss ou missão pendente) e o jogo bloqueia o início
  até cumprir.
- **Contador de kills de missão no servidor** — hunts online agora
  progridem as missões `kills` no engine autoritativo, em paridade com
  o contador do cliente.
- **Gate de Phosphorus por missão** — o join valida a Missão 3 da Make
  Believe (5.000 kills em Radiant Skyhold) além dos kills de Maior
  Domus e Mimar Haffar.
- **Outfit Illuminator masculina corrigida** — a variante estava com a
  sprite feminina duplicada; agora usa o looktype 1860 correto.
- **Brain Grounds - Venore** movida para a seção HUNTS 400+.
- **Cobra Bastion**: ajuste de células bloqueadas no mapa.
- **Preview de outfit nas quests** respeita o nº de colunas da sheet
  (corrige frames cortados nas outfits novas).
- Preços NPC oficiais de **40+ itens novos** (loot de todas as hunts e
  bosses acima) com paridade cliente/servidor.

---

## 2026-11-06 — Prey por conta, proteção no templo/treiners e PvP fluido

### Mudanças

- **Prey agora é DA CONTA** — slots, criaturas selecionadas, bônus
  (exp/dano/defesa/loot) e wildcards passam a ser compartilhados entre
  **todos os personagens da conta**, como stamina e inventário. O estado
  mora em `accounts.shared_inventory.prey`; qualquer personagem que
  hidratar recebe o mesmo objeto (`applySharedToPlayer`), e rerolls,
  seleções e uso de wildcards feitos em um char valem para os demais
  (`extractSharedFromPlayer`/`mergeSharedFromPlayer` persistem de volta).
  Migração automática: o primeiro personagem com prey já preenchida
  semeia o estado compartilhado da conta.
- **Templo e treiners protegem cargas e timers** — enquanto o personagem
  está na cidade (templo) ou nos treiners/dummies, **itens não perdem
  cargas** (soft boots, time rings etc.), **imbuements não perdem tempo**
  (eles já só decaem por tempo de combate) e **o relógio de 2h da prey
  congela** — a expiração desliza junto, então a prey só gasta tempo
  caçando de verdade.
- **PvP: opção 3v3** no modal de criação de batalha (3 contas por time,
  ~12–15 personagens) além de 5/10/15/20/50/100; **zoom da arena maior**
  (FOV 15×11, estilo Tibia clássico).
- **PvP: início rápido de teste em 3s** (somente TEST_SERVER).

### Correções de performance/estabilidade (PvP)

- **Servidor destravado**: o tick autoritativo segurava `FOR UPDATE` na
  mesma linha por ~35 req/s e afogava o pool do MySQL (menus travavam em
  "Carregando"). Agora o avanço é serializado por mutex em processo com
  persistência por compare-and-swap de `version` — menus voltam a
  responder em ms.
- **Chars remotos não "teleportam" mais**: merges descartados por
  `version` (só bumpava a cada ~4s com o hot-persistence) congelavam os
  personagens simulados; em batalha PvP o dedupe é dispensado (requests já
  são ordenadas na fila da conta), respostas duplicadas mantêm a
  interpolação e deslocamentos de até 4 SQMs deslizam em vez de saltar.
- **Render mais leve**: cache de sprites de texto (nomes/floaters/falas),
  janela de células visíveis no tilemap (FOV+margem em vez do mapa inteiro),
  cache de `maxStats` e da ocupação do grid.
- **Modal "ASSUMIR O CONTROLE"**: logar numa conta já em batalha PvP não
  trava mais numa tela escura — aparece aviso e botão para tomar o lease.
- **Regressão de mapa preto corrigida** (cache offscreen do chão
  removido; o culling por janela visível permanece).

---

## 2026-11-05 — Buraco nas paredes corrigido, telas com cara da cidade

### Correções

- **Espaço vazio nas paredes da Lion Sanctum (e de ~25 mapas)** — grounds
  como `16866` (swamp clay mountain) têm grupo 2×2 no .dat, mas só 1 dos 4
  sprites tem pixels (quadrante superior-esquerdo). Ancorados no canto
  inferior-direito, a textura caía um SQM para cima/esquerda e as células
  da borda ficavam vazias (buraco preto / parede "comendo" a sprite).
  Os **11 ids** afetados (`1128, 4415, 4416, 9246, 16866, 26995, 32570,
  32638, 36565, 36566, 36571`) foram recortados para o 1×1 real e o
  `import_otbm_sprites.py` agora detecta esses "grupos fake multi-SQM"
  automaticamente em imports futuros.
- **Bordas de ground border** (brainstealer, grimvale etc.) passam a
  renderizar exatamente na célula onde foram pintadas no RME.
- **Annihilator: grupo teleportado para a entrada** — o servidor teleporta
  ao disparar a alavanca, mas o merge de checkpoint preservava a posição
  local e o teleporte era descartado (o grupo ficava travado nos SQMs de
  preparo). O evento `annihilator-lever` agora também posiciona os
  personagens na entrada, na mesma ordem esq→dir do servidor.
- **Annihilator: líder caminha ao SQM de preparo** — o `walkGoal`
  scriptado (botão "Posicionar") era ignorado para `c.player`; se o líder
  não estava num SQM de preparo, a alavanca nunca disparava.

### Interface

- **Login, patch notes e tela de loading** agora usam a estética da
  cidade — paleta escura quente (`#1c1a16`/`#4b493e`/`#d8d0bc`) com
  acentos dourados (`#ffe680`/`#8a7a40`/`#d4af37`), no padrão
  `.ranking-table`/`.market-tabs`.
- **Seleção de personagens e modais pré-jogo** (login, patch notes,
  social, ui-mode) na mesma estética da cidade: botões `.primary` dourados,
  secundários escuros, cartões com bevel `#4b493e`/`#17150f`.

### Bosses

- **4 novos Archfoe na seção BOSSES 1–250** (últimos da lista): **Katex
  Blood Tongue** (6.300 HP / 5.000 exp), **Srezz Yellow Eyes** (6.200 /
  4.800), **Utua Stone Sting** (6.400 / 5.100) e **Yirkas Blue Scales**
  (6.300 / 4.900) — stats e loot oficiais do Canary/TibiaWiki.
- Sala dos 4: `lion_sanctum.otbm` (a própria sala do Sanctum) — spawn do
  jogador `{1024,1031,7}`, boss `{1023,1024,7}`, com `walkFloors` de
  areia/trilha igual à hunt.
- **20 itens novos** no catálogo (creature products + Spellweaver's Robe,
  Warrior's Axe, Ring of Green Plasma) com sprites extraídos do DAT e
  preços oficiais de NPC onde existem; itens sem comprador oficial ficam
  com valor 0.
- **14 itens sem preço ganham venda a NPC** (valores oficiais Rashid):
  Skull Helmet 40k, Mercenary Sword 43k, Demonrage Sword 36k, Jade
  Hammer 25k, Assassin Dagger 20k, Ornate Crossbow 12k, Spellweaver's
  Robe 12k, Alloy/Magma/Lightning Legs e Glacier Kilt/Robe 11k, Noble
  Axe 10k, Chaos Mace e Guardian Axe 9k.

---

## 2026-11-04 (b) — Annihilator jogável, abas no personagem, bosses em breve

### Quests

- **Annihilator vira Party Quest** — sem lobby: INICIAR entra direto com os
  4 personagens elegíveis da conta (sem seletor, sem countdown).
- **Modal de explicação** ao entrar na quest com os 5 passos
  (preparo → alavanca → 6 Demons → saída → recompensa).
- Correções: `kind:'quest'` aceito no schema de instâncias (bug que fazia a
  quest falhar instantaneamente), spawnCells com fallback, lobbys órfãs
  removidas ao criar nova.
- **Sprites do mapa**: 25 tiles faltantes extraídos (pisos de fogo, paredes)
  — os SQMs "quebrados" agora renderizam.

### Personagem (UI)

- **LOYALTY, CHARMS, PROFICIÊNCIA e WHEEL** saíram da topbar e viraram
  **abas** do modal do personagem (junto de Proficiência, Roda do Destino).
- Botão **Personagem** ampliado na topbar.
- **Wheel**: botões **OK** (salva pontos) e **RESET** (zera a roda).
- Helper → Ataque → Echo Raid: ícone agora usa a **sprite oficial** do
  portal (Exploraid_Trigger.gif).

### Bosses

- Nova seção **EM BREVE** no modal: The Primal Menace, Magma Bubble,
  Court Warlock, Maior Domus, Phosphorus, Mitmah Vanguard, Bakragore e
  Vladrukh (preview, entrada bloqueada).
- **GRIMVALE 100+** é a segunda seção do modal de bosses.
- Bosses da Grimvale exigem nível 100 + as 2 missões da hunt — o botão
  fica travado sem os requisitos (sem cooldown indevido).

### Correções

- **Bossbar não fica mais sob o corpse** — corpos de jogadores mortos
  passam a desenhar antes da barra do boss.
- **Templo/treino curam** — ao entrar na cidade ou área de treino, o
  personagem recupera HP e mana completos.

---

## 2026-11-04 — Echo Raid, Oberon sem falas, Annihilator no modal

### Novidades

- **Sistema de Echo Raid** (novo). Ao matar monstros comuns/incomuns
  (bestiário 1–2★, sem boss/summon/forge stack), 0,05% de chance de nascer
  um **portal** no SQM do cadáver 30s após a morte, disponível por 2min.
  Pisar no portal arma a raid: **60s de espera** e nascem o **Echo Warden**
  (mesmo monstro, 4x HP) + **7–12 minions** (1,5x HP). Abater o warden
  concede **charm points** por estrelas do bestiário (1x por espécie por
  personagem): 1★→10, 2★→15, 3★→20, 4★→25, 5★→30.
  - **Helper → Ataque → Echo Raid**: checkbox ativa/desativa e modos
    **AUTO** (corre para pisar assim que aparece) e **SAFE** (só pisa sem
    monstros vivos). Funciona offline e online (servidor autoritativo).
  - Arquivos: `game/js/echo-raid.js` (novo), `combat.js`, `gridai.js`,
    `render.js`, `game.js`, `ui.js`, `helper-presets.js`, `index.html`,
    `server/authoritative_engine.js`.

### Mudanças

- **Grand Master Oberon — mecânica de debate removida.** As falas/modal de
  réplicas foram retirados. A luta agora é direta: Oberon precisa ser
  **morto 4 vezes** e **cada morte invoca 4 falcons** (2 Falcon Knights +
  2 Falcon Paladins — ou 10% de chance de 1 mini boss do Falcon Bastion).
  A quarta morte é a morte real. Sem invulnerabilidade/debate.
  - `spawnMobAt` implementado no cliente (helpers agora nascem de verdade
    também no modo offline).
- **Annihilator Quest jogável no modal QUESTS** (nível 100, até 4
  jogadores, rewards: demon armor / magic sword / stonecutter axe /
  demonbone). Mecânica dedicada implementada no servidor: os personagens
  nascem nos **4 SQMs de preparo** — quando todos ficam parados neles por
  3s a **alavanca dispara**: o grupo é teleportado para a entrada e
  **6 Demons** nascem em posições fixas. Mortos todos, fase de **saída**:
  os sobreviventes caminham para os SQMs ao norte e a quest termina
  (`quest-completed` → escolha de recompensa por personagem). O mapa
  `annihilator.otbm` foi copiado para `game/maps/`.

---
- **Grant admin não reverte mais** (Kina/skills): `accountAdminSaveCharacter`
  serializava `G.p` só DEPOIS de enfileirar instância/save + ensureVersions —
  nesse intervalo o merge da autoridade regravava `G.p` com os valores
  remotos e o PUT saía com o skill antigo. O payload agora é congelado na
  entrada (`frozenPayload`). Hardening no servidor: `prepareCharacterSave`
  (adminGrant) e `enforceAuthoritativeProgress` restauram chaves protegidas
  ausentes (skills/exp/ml/gold/kills/...) a partir do banco — payload
  parcial ou `item.p` intermediário nunca mais remove progresso.

- **The First Dragon — outfits sem cor corrigidos**: os 6 monstros com
  looktype 947 (colorizável) renderizavam o template cinza — sheets
  re-geradas com cores e addons oficiais do Canary: The First Dragon
  (94/80/101/79, addons 3), Tazhadur (24/119/19/95, addons 3), Kalyassa
  (56/113/19/95, addons 3), Gelidrazah the Frozen (19/11/0/0, addons 3),
  Ice Dragon (0/9/0/0) e Dragon Warden (5/5/8/8). Zorvorax (928),
  Unbeatable Dragon/Dragon Servant (39), Dragon Essence (248),
  Fallen Challenger/Haunted Dragon (231), Somewhat Beatable (34),
  Spirit of Fertility (11), Angry Plant (120) e Dragon Wrath (351)
  conferidos — já estavam com as cores próprias do sprite.

- **Tela de login sem véu/partículas** (a pedido): removido o
  `radial-gradient` escuro de `#login` (layout.css) que esmaecia o
  wallpaper Verão 2026, e removidas as "bolinhas" — `#bg-particles` +
  spawn loop em client-background.js + CSS `.bg-particle`/`bgFloat`.
  O background agora aparece limpo; grid sutil e label de versão mantidos.

- **404 de máscara montada resolvido**: addons montados sem área colorível
  no DAT não geram `.mounted.mask.png` (52 casos, ex.: knight-m-a1) e o
  preload/renderer pediam o arquivo mesmo assim. Novo manifesto
  `MOUNTED_MASKS` (mountedmaskdata.js, gerado por
  `tools/gen_mounted_masks.py`) lista os sufixos existentes por outfit —
  preload e AppearanceRenderer só requisitam máscaras que existem.

- **Topbar mobile corrigida**: as regras escondiam `.topbar > button`
  (filho direto), mas todos os botões moram dentro de `.topbar-hero`
  (absoluto) e `.topbar-btns` (faixa wrap) — no celular a topbar
  empilhava 3 linhas de ações. Agora hero + faixa são escondidos
  (ficam só CONFIG e Cidade), os itens de info não encolhem e a faixa
  rola na horizontal. `rebuildMobileMenuActions` passa a listar os
  botões descendentes da topbar — o sheet Menu estava vazio de ações.

- **4 monstros recoloridos com dados oficiais**: vibrant-phantom
  (1298: 85,85,88,91), glooth-bandit (129: 115,80,114,114) e
  glooth-brigand (137: 114,114,110,114) com lookHead/Body/Legs/Feet do
  canary .lua; true-feverbloom-asura (1068: 62,61,114,15 — fora do dump
  15.30, derivada pixel-a-pixel do sprite oficial da wiki: pele verde,
  cabelo preto, flores rosa).

- **Hunt Session Analyser: Echo Raids**: nova seção na aba Hunt Session
  mostra quantos portais de Echo Raid apareceram na sessão, quantas o
  jogador ativou (pisou), lista de ativações com horário da sessão e o
  monstro, wardens mortos e charm points ganhos. Funciona nos modos
  local e online (eventos echo-* do engine autoritativo também chegam
  com slug+armedAt). Reset de sessão zera o contador.

- **FIX — Bonelord's Phylactery não nascia após limpar as Soulcages**: o hit
  final que derrubava a última cage saía do dano antes do sync do pool
  compartilhado — a cage morria segurando o resto do HP (212 no caso real) e
  `cagePool>0` + zero cages vivas travava a luta para sempre. Agora o delta
  de dano de cages mortas no step também drena o pool, e se não restar cage
  viva o pool zera e a fase do boss libera (Phylactery + 4 Enthralled
  Dragons). Corrigido no servidor (`tickBoneOverlord`) e no cliente
  (`boneOverlordBossTick`, modo solo). Instâncias travadas existentes se
  curam sozinhas no próximo tick.
- **FIX — blockedCells de salas de boss recalculados no servidor**: instâncias
  `boss-room` agora rehidratam a colisão direto do OTBM (paredes/footprint,
  espelho do `huntMapBlocked` com `noFovBound`) a cada tick — pathfinding e
  respawns não ficam presos em cercas velhas de snapshots antigos.

- **FIX — Loadscreen como cortina de fumaça no resume de instância**: ao
  retomar uma caçada/boss (login, reabrir aba, takeover), o overlay de
  carregamento agora permanece até a arena e as sprites de TODA criatura
  viva do combate restaurado estarem carregadas — adds de mecânica
  (Soulcages, Spirits, Enthralled Dragons...) e o pendingBoss segurado
  fora de mobs não constam em hunt.monsters e pipocavam na tela. A barra
  mostra o progresso N/M do preload. Sem a cortina a instância aparecia
  "quebrada" (sprites faltando) logo após o build.
- **FIX — Instância remota que quebra o resume não prende mais a conta**:
  se `resumeIdleInstance` lança erro numa instância autoritativa, o
  cliente agora encerra a instância no servidor ("resume-failed") em vez
  de só limpar a sessão local — antes, cada login repetia o mesmo fetch
  → throw → cidade, num ciclo sem saída.

- **BALANCE — Scarith's Soulcage cura 30% menos**: o espírito linkado à
  cage da Scarith passa a curar o pool compartilhado em 3.500 por turno
  (era 5.000). As outras três cages (Zharvorin, Myzareth, Elyrax) seguem
  em 5.000/turno — espelhado no servidor e no modo solo.

- **NEW — Inquisition: recompensas e progressão da outfit Demonhunter**:
  o modal da quest agora lista a trilha da outfit e os 10 itens oficiais
  de recompensa. Progressão da outfit: base ao derrotar o Ungrezz (era
  base+addon 1), addon 1 ao derrotar o Ushuriel (grant novo, aplicado a
  quem estiver na sala do boss no kill), addon 2 ao finalizar a quest —
  a conclusão é marcada pelo acesso `inquisition-complete` que o boss do
  último trono concederá via `inqOnBossDeath` quando implementado. Com a
  quest finalizada, cada personagem resgata ATÉ 4 itens dos 10
  (Emerald Sword, Hellforged Axe, Obsidian Truncheon, Warsinger Bow,
  Royal Crossbow, Spellbook of Dark Mysteries, Master Archer's Armor,
  Fireborn Giant Armor, Robe of the Underworld, Merudri Nanbando) pelo
  modal — `POST /api/inquisition/rewards` deposita no Reward Chest e
  acumula em `p.quests["the-inquisition"].rewards`.

- **CHANGE — Inquisition: acesso por conta + party inteira + presença por
  trono**: o acesso aos tronos (Demon Forge, Crystals Cave) passou a ser
  da CONTA — qualquer personagem que destravou libera para todos.
  Entrar não pede mais escolha: clicar no trono mostra os monstros do
  local + quantos jogadores estão lá agora, e a party inteira entra
  (todos os chars vivos nível 100+, até 4). char_ids explícito segue
  validado (morto/nível). Cards dos tronos mostram "N jogadores dentro"
  ao vivo (atribuição por trono mais próximo — voronoi dos rects de
  spawn + sala do boss + entrada); o card da quest na lista QUESTS
  exibe "Jogadores Ativos: X" ao vivo.
