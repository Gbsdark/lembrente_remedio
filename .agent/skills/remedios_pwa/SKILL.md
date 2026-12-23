---
name: remedios_pwa
description: Regras e convenções de engenharia para o PWA mobile-first Lembrete de Remédios (HTML5, CSS3, ES6+ puro, localStorage por data ISO).
---

# Regras do Projeto: Lembrete de Remédios (PWA)

Este documento define as diretrizes arquiteturais, visuais, de acessibilidade e de persistência de dados do aplicativo **Lembrete de Remédios**. Qualquer alteração futura deve respeitar rigorosamente estas regras.

## 1. Filosofia e Stack
- **Zero frameworks pesados:** apenas HTML5 semântico, CSS3 moderno (custom properties, Flexbox, Grid, `env(safe-area-inset-*)`) e JavaScript puro (ES6+ Modules).
- **100% client-side e offline-ready:** nenhum dado sai do aparelho do usuário. Toda persistência ocorre localmente via `localStorage`.
- **Simplicidade e manutenibilidade:** código modular separado por responsabilidade (`js/storage.js`, `js/notifications.js`, `js/app.js`).

## 2. Mobile-First e Experiência Nativa
- O layout base é projetado para telas de smartphone (360px a 430px), escalando com elegância para tablets e desktop sem quebrar o foco de app (container centralizado em telas grandes).
- **Safe Area do iOS:** respeitar `viewport-fit=cover` e aplicar `env(safe-area-inset-top)`, `env(safe-area-inset-bottom)`, `env(safe-area-inset-left)` e `env(safe-area-inset-right)` no cabeçalho fixo, navegação inferior e modais.
- **Alvos de toque confortáveis:** todo botão, chip de dia, aba e controle interativo deve ter área mínima clicável de `44px × 44px`, preferencialmente `48px+` para ações principais (ergonomia para o polegar).
- **Prevenção de zoom acidental no iOS:** inputs, selects e textareas devem usar `font-size` mínimo de `16px`.
- **Feedback imediato:** estados `:active`, transições suaves, animações discretas respeitando `prefers-reduced-motion` e mensagens de confirmação (toast) não intrusivas.
- **Instalação como app:** manter `manifest.json` válido e meta tags `apple-mobile-web-app-capable`, `apple-mobile-web-app-status-bar-style` e `theme-color`. Exibir dica discreta para usuários de iOS/Safari adicionarem à Tela de Início.

## 3. Acessibilidade e Usabilidade
- Uso rigoroso de elementos semânticos (`<header>`, `<nav>`, `<main>`, `<section>`, `<article>`, `<button>`, `<dialog>`/`role="dialog"`).
- Atributos ARIA adequados em abas (`role="tablist"`, `role="tab"`, `aria-selected`, `role="tabpanel"`), modais (`aria-modal="true"`, `aria-labelledby`), barras de progresso (`role="progressbar"`, `aria-valuenow`, `aria-valuemin`, `aria-valuemax`) e botões somente-ícone (`aria-label`).
- Contraste mínimo **WCAG AA (4.5:1)** entre texto e fundo em todas as superfícies e estados de alerta (verde, amarelo, cinza, perigo).
- Navegação por teclado funcional (foco visível com `:focus-visible`, fechamento de modais com `Escape`).
- Linguagem simples, acolhedora e direta em português brasileiro (`pt-BR`).

## 4. Persistência Estrita por Data ISO (`YYYY-MM-DD`)
- **Chave única de data local:** todas as datas devem ser geradas no fuso horário local do aparelho no formato `YYYY-MM-DD` (nunca usar `new Date().toISOString().slice(0, 10)` diretamente para evitar deslocamento de fuso UTC próximo da meia-noite).
- **Histórico imutável na virada do dia:** os logs diários são indexados por data (`logs["YYYY-MM-DD"][medId] = { taken: true, takenAt: "HH:MM", updatedAt: ISO, snapshot: { name, dosage, time } }`).
- **Zero perda de histórico:** nunca executar rotinas que apaguem ou sobrescrevam dias anteriores automaticamente. Ao abrir o aplicativo em um novo dia, a visualização de "Hoje" inicia automaticamente pendente enquanto todo o passado permanece intacto.
- **Snapshot da dose:** ao registrar uma dose como tomada, armazenar também o horário exato (`HH:MM`) e um retrato básico do medicamento (`name`, `dosage`, `time`) para preservar a coerência histórica mesmo se o medicamento for editado ou excluído posteriormente.
- **Cálculo de status diário:**
  - `complete` (Verde): todas as doses aplicáveis do dia foram tomadas.
  - `partial` (Amarelo): pelo menos uma dose foi tomada, mas nem todas.
  - `pending` (Cinza): nenhuma dose tomada ou sem registro no dia.
- **Janela de histórico mínima:** a faixa horizontal rápida e a aba de Histórico devem exibir sempre no mínimo os **15 dias anteriores + hoje (16 dias no total)**, permitindo visualizar e corrigir registros passados a qualquer momento.

## 5. Alertas, Áudio e Notificações
- Sempre solicitar permissão da `Notification` API apenas após ação explícita do usuário (botão **"Ativar Alertas"**).
- Desbloquear o `AudioContext` da Web Audio API dentro do gesto de clique do botão **"Ativar Alertas"** para compatibilidade com Safari/iOS.
- Emitir alerta sonoro suave e agradável (sintetizado via oscilador senoidal, sem depender de arquivos de áudio externos).
- Quando chegar o horário exato de um medicamento não tomado hoje:
  - Dispara notificação do sistema (se permitido) e exibe obrigatoriamente o banner/modal interno com duas ações rápidas: **"Tomei"** e **"Adiar 10 min"**.
  - Impedir disparo duplicado no mesmo minuto usando controle de chaves notificadas em memória + `localStorage` por data.
- Lidar graciosamente com a mudança de dia enquanto a aba permanece aberta (verificação periódica da data local atual).

## 6. Backup e Portabilidade
- Disponibilizar **Exportar JSON** (download de arquivo datado contendo medicamentos, logs e metadados de versão) e **Importar JSON** (com validação de estrutura e mesclagem segura ou substituição explícita mediante confirmação, sem quebrar o aplicativo em caso de arquivo inválido).

## 7. Convenções de Código
- Nenhuma dependência externa ou CDN obrigatória (zero erro offline).
- Funções pequenas, nomes descritivos e comentários objetivos onde houver regra crítica de negócio (como fuso horário local e prevenção de duplicidade de alertas).
- Sanitizar todo texto inserido pelo usuário antes de renderizar no DOM (usar `textContent` ou função `escapeHtml`).
- Usar caminhos relativos (`./css/styles.css`, `./js/app.js`, `./manifest.json`) para compatibilidade imediata com GitHub Pages em subpastas (`https://usuario.github.io/repositorio/`).
