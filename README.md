# EstudaAí: app Android de estudos com IA

O aluno, de qualquer curso ou nível, envia os materiais de estudo. O app **analisa o conteúdo** e **gera questionários** para ajudar na preparação para uma **prova** ou para uma **apresentação de trabalho**. Se o aluno tiver **provas antigas**, o app gera questões no mesmo estilo delas.

## O que o app faz

| Etapa | Como funciona |
|---|---|
| 1. Materiais | Aceita PDF (inclusive escaneado), Word (.docx), PowerPoint (.pptx), TXT e fotos do caderno ou da lousa. Também dá para colar texto. |
| 2. Provas antigas (opcional) | O aluno envia provas anteriores, e a IA identifica o estilo do professor: tipos de questão, nível e assuntos que mais caem. |
| 3. Análise | A análise traz um resumo, os tópicos por importância, os termos e definições, como são as provas e dicas de estudo. |
| 4. Questionários | São três objetivos: **Prova**, **Apresentação** (perguntas que a banca faria, com resposta modelo) e **Revisão rápida** (flashcards). As questões podem ser de múltipla escolha, verdadeiro ou falso e dissertativas. Também dá para escolher a quantidade, a dificuldade e o assunto em foco. |
| 5. Correção | A correção é feita na hora, com explicação. A IA corrige as dissertativas e dá nota. Ao final aparecem os tópicos a revisar, e o aluno pode refazer só as questões que errou. |
| 6. Desempenho | Mostra o histórico de notas por disciplina. |

Tudo fica salvo **no próprio celular**. Também dá para exportar e importar um backup.

### Inteligência artificial
Em **Ajustes**, o aluno escolhe uma destas opções:
- **Google Gemini** (grátis): crie uma chave em https://aistudio.google.com, no botão “Get API key”.
- **Claude** (pago por uso): crie uma chave em https://console.anthropic.com.
- **Offline**: funciona sem internet e sem chave, mas só gera questões simples, de completar frases e de verdadeiro ou falso, a partir do texto. Nesse modo o app não lê fotos nem PDFs escaneados.

O nome do modelo pode ser trocado em Ajustes. Se o modelo do Gemini não estiver disponível para a conta, o app escolhe sozinho o melhor modelo liberado.

> **Importante:** as chaves do Gemini e da Claude funcionam no **APK**. Na versão web publicada no Claude, o navegador bloqueia essas chaves. Lá, use a opção "Claude (sem chave)".

---

## Como baixar e instalar o app

A cada alteração enviada a este repositório, o GitHub compila o APK sozinho, em cerca de 5 a 8 minutos (veja a aba **Actions**).

1. No celular Android, abra a página **Releases** deste repositório e baixe o arquivo **EstudaAi.apk** da versão mais recente.
2. Toque no arquivo. Se o Android pedir, permita a instalação dessa fonte. Se o Play Protect avisar que o app é desconhecido, toque em "Mais detalhes" e depois em "Instalar mesmo assim".
3. Abra o app, vá em **Ajustes**, escolha **Google Gemini**, cole sua chave e toque em "Testar conexão".

Versões novas instalam por cima das antigas sem apagar os dados.

## Gerar no computador (opcional)

Você vai precisar do Node.js 24 ou mais novo, do JDK 21, do Python 3 com Pillow e do Android Studio.

```bash
npm install
npm run preparar          # monta a pasta android/ (bibliotecas, ícones, assinatura)
npx cap open android      # abre no Android Studio: Build → Build APK(s)
```

## Estrutura

```
www/                 ← o app (HTML/CSS/JS). Edite aqui.
scripts/             ← monta o projeto Android, desenha o ícone e configura a assinatura
.github/workflows/   ← compila o APK automaticamente no GitHub
```

## Observações
- A chave de assinatura (`scripts/chave.b64`, senha `estudaai123`) serve para instalar o app direto no celular. Para publicar na **Google Play**, crie uma chave própria e guarde a senha em segredo.
- Materiais muito grandes, com mais de cerca de 150 mil caracteres por disciplina, são cortados antes de ir para a IA. Para esses casos, divida o conteúdo em disciplinas ou assuntos menores.
- O conteúdo só sai do celular quando o aluno pede uma análise ou um questionário, e vai apenas para o provedor de IA escolhido.
