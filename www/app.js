// EstudaAí — app de estudos: materiais → análise → questionários
// Funciona com IA (Google Gemini ou Claude) ou em modo offline simples.

/* ================== Armazenamento (IndexedDB) ================== */
const DB_NOME = 'estudaai', DB_VER = 1;
let _db;
function abrirDB() {
  if (_db) return Promise.resolve(_db);
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB_NOME, DB_VER);
    r.onupgradeneeded = () => {
      const d = r.result;
      if (!d.objectStoreNames.contains('disciplinas')) d.createObjectStore('disciplinas', { keyPath: 'id' });
      if (!d.objectStoreNames.contains('quizzes')) d.createObjectStore('quizzes', { keyPath: 'id' });
    };
    r.onsuccess = () => { _db = r.result; res(_db); };
    r.onerror = () => rej(r.error);
  });
}
async function dbOp(store, modo, fn) {
  const d = await abrirDB();
  return new Promise((res, rej) => {
    const tx = d.transaction(store, modo);
    const req = fn(tx.objectStore(store));
    tx.oncomplete = () => res(req && req.result);
    tx.onerror = () => rej(tx.error);
  });
}
const db = {
  todos: (s) => dbOp(s, 'readonly', (o) => o.getAll()),
  pegar: (s, id) => dbOp(s, 'readonly', (o) => o.get(id)),
  salvar: (s, v) => dbOp(s, 'readwrite', (o) => o.put(v)),
  apagar: (s, id) => dbOp(s, 'readwrite', (o) => o.delete(id)),
};

/* ================== Configurações ================== */
const CFG_PADRAO = { provedor: 'offline', chaveGemini: '', modeloGemini: 'gemini-3.5-flash', chaveClaude: '', modeloClaude: 'claude-haiku-5-5' };
function lerCfg() {
  try { return { ...CFG_PADRAO, ...JSON.parse(localStorage.getItem('estudaai_cfg') || '{}') }; } catch { return { ...CFG_PADRAO }; }
}
function salvarCfg(c) { try { localStorage.setItem('estudaai_cfg', JSON.stringify(c)); } catch {} }
let cfg = lerCfg();
// modelos antigos do Gemini que o Google restringiu para contas novas
if (/^gemini-(1\.|2\.)/.test(cfg.modeloGemini)) { cfg.modeloGemini = CFG_PADRAO.modeloGemini; salvarCfg(cfg); }
// Versão web publicada no Claude: o navegador bloqueia chamadas ao Google e à API da Anthropic
const NA_WEB = !!window.claude?.use;
// Na versão web publicada no Claude, a IA funciona sem chave (capacidade "sample")
let claudeWeb = null;
const temIA = () => (cfg.provedor === 'gemini' && cfg.chaveGemini) || (cfg.provedor === 'claude' && cfg.chaveClaude) || (cfg.provedor === 'claudeweb' && claudeWeb);
(async () => {
  try {
    if (!window.claude?.use) return;
    claudeWeb = await window.claude.use('sample');
    if (!claudeWeb) return;
    let salvo = null; try { salvo = localStorage.getItem('estudaai_cfg'); } catch {}
    if (!salvo || cfg.provedor !== 'offline') cfg.provedor = 'claudeweb';
    if (pilha.length) render();
  } catch { claudeWeb = null; }
})();

/* ================== Utilidades de interface ================== */
const $app = document.getElementById('app');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const dataBR = (t) => new Date(t).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' });
function toast(msg, ms = 2600) {
  const t = document.getElementById('toast'); t.textContent = msg; t.classList.add('on');
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('on'), ms);
}
function carregando(msg) {
  const c = document.getElementById('carregando');
  if (msg === false) { c.hidden = true; return; }
  document.getElementById('carregandoMsg').textContent = msg || 'Processando…'; c.hidden = false;
}
function atualizarChipIA() {
  const chip = document.getElementById('modoIA');
  chip.textContent = temIA() ? (cfg.provedor === 'gemini' ? 'IA: Gemini' : 'IA: Claude') : 'Modo offline';
}

/* ================== Navegação ================== */
let pilha = [];
function ir(rota, params = {}, substituir = false) {
  if (substituir) pilha.pop();
  pilha.push({ rota, params });
  render();
}
function voltar() { if (pilha.length > 1) { pilha.pop(); render(); } }
document.getElementById('btnVoltar').onclick = voltar;
document.querySelectorAll('.bottomnav button').forEach((b) => b.onclick = () => { pilha = []; ir(b.dataset.nav); });
window.addEventListener('popstate', () => voltar());
// botão "voltar" do Android (Capacitor)
document.addEventListener('backbutton', voltar);
try { window.Capacitor?.Plugins?.App?.addListener('backButton', () => { if (pilha.length > 1) voltar(); else window.Capacitor.Plugins.App.exitApp(); }); } catch {}

async function render() {
  const { rota, params } = pilha[pilha.length - 1];
  document.getElementById('btnVoltar').hidden = pilha.length <= 1;
  const raiz = ['inicio', 'historico', 'ajustes'].includes(rota) ? rota : (pilha[0]?.rota || 'inicio');
  document.querySelectorAll('.bottomnav button').forEach((b) => b.classList.toggle('ativo', b.dataset.nav === raiz));
  atualizarChipIA();
  window.scrollTo(0, 0);
  const telas = { inicio: telaInicio, disciplina: telaDisciplina, material: telaMaterial, gerar: telaGerar, quiz: telaQuiz, resultado: telaResultado, historico: telaHistorico, ajustes: telaAjustes, analise: telaAnalise };
  await telas[rota](params);
}
const setTitulo = (t) => document.getElementById('titulo').textContent = t;

/* ================== Leitura de arquivos ================== */
let pdfjs;
async function carregarPdfjs() {
  if (!pdfjs) {
    pdfjs = await import('./lib/pdf.min.js');
    pdfjs.GlobalWorkerOptions.workerSrc = new URL('./lib/pdf.worker.min.js', import.meta.url).href;
  }
  return pdfjs;
}
const lerComoArrayBuffer = (f) => f.arrayBuffer();
const lerComoDataURL = (f) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(f); });

async function reduzirImagem(dataURL, max = 1400) {
  return new Promise((res) => {
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      res(c.toDataURL('image/jpeg', 0.8));
    };
    img.onerror = () => res(dataURL);
    img.src = dataURL;
  });
}

// Retorna { texto, imagens[] }
async function extrairArquivo(f) {
  const nome = f.name.toLowerCase();
  if (nome.endsWith('.pdf') || f.type === 'application/pdf') {
    const lib = await carregarPdfjs();
    const doc = await lib.getDocument({ data: await lerComoArrayBuffer(f) }).promise;
    let texto = '';
    for (let p = 1; p <= doc.numPages; p++) {
      const pg = await doc.getPage(p);
      const tc = await pg.getTextContent();
      let linha = '';
      for (const it of tc.items) { linha += it.str + (it.hasEOL ? '\n' : ' '); }
      texto += `\n[Página ${p}]\n` + linha;
    }
    const imagens = [];
    // PDF escaneado (sem texto): transforma as primeiras páginas em imagem para a IA ler
    if (texto.replace(/\[Página \d+\]|\s/g, '').length < 80 * doc.numPages) {
      for (let p = 1; p <= Math.min(doc.numPages, 8); p++) {
        const pg = await doc.getPage(p);
        const vp = pg.getViewport({ scale: 1.6 });
        const c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height;
        await pg.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
        imagens.push(await reduzirImagem(c.toDataURL('image/jpeg', 0.8)));
      }
    }
    return { texto: limparTexto(texto), imagens };
  }
  if (nome.endsWith('.docx')) {
    const r = await window.mammoth.extractRawText({ arrayBuffer: await lerComoArrayBuffer(f) });
    return { texto: limparTexto(r.value), imagens: [] };
  }
  if (f.type.startsWith('image/') || /\.(jpe?g|png|webp|heic)$/.test(nome)) {
    return { texto: '', imagens: [await reduzirImagem(await lerComoDataURL(f))] };
  }
  if (/\.(txt|md|csv|html?|rtf)$/.test(nome) || f.type.startsWith('text/')) {
    let t = await f.text();
    if (/\.html?$/.test(nome)) { const d = document.createElement('div'); d.innerHTML = t; t = d.textContent; }
    return { texto: limparTexto(t), imagens: [] };
  }
  if (nome.endsWith('.pptx')) {
    return { texto: limparTexto(await extrairPptx(f)), imagens: [] };
  }
  throw new Error('Formato não suportado: ' + f.name + '. Use PDF, Word (.docx), PowerPoint (.pptx), TXT ou foto.');
}

// .pptx é um ZIP: lê o texto dos slides sem biblioteca extra (usa DecompressionStream)
async function extrairPptx(f) {
  const buf = new Uint8Array(await f.arrayBuffer());
  const dv = new DataView(buf.buffer);
  let eocd = -1;
  for (let i = buf.length - 22; i >= 0; i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('Arquivo .pptx inválido');
  const n = dv.getUint16(eocd + 10, true); let p = dv.getUint32(eocd + 16, true);
  const slides = [];
  for (let k = 0; k < n; k++) {
    const metodo = dv.getUint16(p + 10, true), tamC = dv.getUint32(p + 20, true);
    const lenN = dv.getUint16(p + 28, true), lenE = dv.getUint16(p + 30, true), lenC = dv.getUint16(p + 32, true);
    const ofs = dv.getUint32(p + 42, true);
    const nome = new TextDecoder().decode(buf.slice(p + 46, p + 46 + lenN));
    p += 46 + lenN + lenE + lenC;
    const m = nome.match(/^ppt\/slides\/slide(\d+)\.xml$/);
    if (!m) continue;
    const ini = ofs + 30 + dv.getUint16(ofs + 26, true) + dv.getUint16(ofs + 28, true);
    let dados = buf.slice(ini, ini + tamC);
    if (metodo === 8) dados = new Uint8Array(await new Response(new Blob([dados]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
    const xml = new TextDecoder().decode(dados);
    const txt = [...xml.matchAll(/<a:t>([^<]*)<\/a:t>/g)].map((x) => x[1]).join(' ');
    slides.push([+m[1], txt]);
  }
  slides.sort((a, b) => a[0] - b[0]);
  return slides.map(([i, t]) => `[Slide ${i}]\n${t}`).join('\n\n');
}
function limparTexto(t) {
  return t.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
}

/* ================== IA ================== */
const LIMITE_CARACTERES = 150000, LIMITE_IMAGENS = 10;

function montarConteudo(disc, incluirProvas = true) {
  let texto = '', imagens = [];
  const mats = disc.materiais.filter((m) => m.tipo === 'material');
  const provas = disc.materiais.filter((m) => m.tipo === 'prova');
  for (const m of mats) { texto += `\n\n===== MATERIAL DE ESTUDO: ${m.nome} =====\n${m.texto}`; imagens.push(...(m.imagens || [])); }
  if (incluirProvas) for (const m of provas) { texto += `\n\n===== PROVA ANTIGA (referência de estilo): ${m.nome} =====\n${m.texto}`; imagens.push(...(m.imagens || [])); }
  let cortado = false;
  if (texto.length > LIMITE_CARACTERES) { texto = texto.slice(0, LIMITE_CARACTERES); cortado = true; }
  if (imagens.length > LIMITE_IMAGENS) { imagens = imagens.slice(0, LIMITE_IMAGENS); cortado = true; }
  return { texto, imagens, cortado };
}

function extrairJSON(txt) {
  txt = txt.replace(/```json|```/g, '');
  const i = txt.indexOf('{'), j = txt.lastIndexOf('}');
  if (i < 0 || j < 0) throw new Error('A IA não devolveu um resultado válido. Tente novamente.');
  return JSON.parse(txt.slice(i, j + 1));
}

function erroRede(nome, e) {
  return new Error(NA_WEB
    ? `Nesta versão web, o navegador não deixa o app falar com o ${nome}. Use a opção "Claude (sem chave)" em Ajustes, ou use sua chave no app Android (APK), onde ela funciona.`
    : `Não consegui conectar ao ${nome}. Verifique sua internet. (${e.message})`);
}
function traduzErroGemini(status, msg = '') {
  if (/api key not valid|API_KEY_INVALID/i.test(msg)) return 'chave inválida. Copie de novo a chave em aistudio.google.com (ela começa com "AIza").';
  if (status === 429 || /quota|exhausted/i.test(msg)) return 'limite gratuito atingido. Espere alguns minutos e tente de novo, ou envie menos material de uma vez.';
  if (/location|region|not supported/i.test(msg)) return 'a API não está disponível para esta conta ou região. ' + msg;
  return msg || 'erro ' + status;
}
async function melhorModeloGemini() {
  try {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?pageSize=200&key=${encodeURIComponent(cfg.chaveGemini)}`);
    const j = await r.json();
    const nomes = (j.models || []).filter((m) => (m.supportedGenerationMethods || []).includes('generateContent')).map((m) => m.name.replace('models/', ''));
    const versao = (n) => parseFloat((n.match(/gemini-(\d+(?:\.\d+)?)/) || [])[1] || 0);
    const estaveis = nomes.filter((n) => /^gemini-[\d.]+-flash(-lite)?$/.test(n));
    const ordem = (a, b) => versao(b) - versao(a) || (a.includes('lite') ? 1 : -1);
    return estaveis.sort(ordem)[0] || nomes.find((n) => n === 'gemini-flash-latest') || nomes.filter((n) => /flash/.test(n) && !/image|tts|audio|live|embed/.test(n)).sort(ordem)[0] || null;
  } catch { return null; }
}

async function chamarIA(prompt, imagens = []) {
  const dataParts = imagens.map((d) => { const [cab, b64] = d.split(','); return { mime: cab.match(/data:(.*?);/)[1], b64 }; });
  let resp, txt;
  if (cfg.provedor === 'gemini') {
    const parts = [...dataParts.map((x) => ({ inline_data: { mime_type: x.mime, data: x.b64 } })), { text: prompt }];
    const chamar = (modelo) => fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelo)}:generateContent?key=${encodeURIComponent(cfg.chaveGemini)}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contents: [{ role: 'user', parts }], generationConfig: { responseMimeType: 'application/json', temperature: 0.7 } }),
    });
    try { resp = await chamar(cfg.modeloGemini); } catch (e) { throw erroRede('Google Gemini', e); }
    let j = await resp.json().catch(() => ({}));
    // Modelo inexistente ou bloqueado para esta conta: escolhe sozinho o melhor modelo disponível
    if (!resp.ok && [400, 403, 404].includes(resp.status) && !/api key|API_KEY/i.test(j.error?.message || '')) {
      const novo = await melhorModeloGemini();
      if (novo && novo !== cfg.modeloGemini) {
        cfg.modeloGemini = novo; salvarCfg(cfg);
        resp = await chamar(novo); j = await resp.json().catch(() => ({}));
      }
    }
    if (!resp.ok) throw new Error('Gemini: ' + traduzErroGemini(resp.status, j.error?.message));
    txt = (j.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('');
  } else if (cfg.provedor === 'claude') {
    const content = [...dataParts.map((x) => ({ type: 'image', source: { type: 'base64', media_type: x.mime, data: x.b64 } })), { type: 'text', text: prompt + '\n\nResponda SOMENTE com o JSON, sem texto antes ou depois.' }];
    resp = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': cfg.chaveClaude, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
      body: JSON.stringify({ model: cfg.modeloClaude, max_tokens: 12000, messages: [{ role: 'user', content }] }),
    }).catch((e) => { throw erroRede('Claude', e); });
    const j = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Error('Claude: ' + (j.error?.message || resp.status));
    txt = (j.content || []).map((c) => c.text || '').join('');
  } else if (cfg.provedor === 'claudeweb' && claudeWeb) {
    let blobs = [];
    try { if (dataParts.length && (await claudeWeb.limits?.())?.images) blobs = await Promise.all(imagens.map((d) => fetch(d).then((r) => r.blob()))); } catch {}
    try {
      const r = await claudeWeb(prompt + '\n\nResponda SOMENTE com o JSON, sem texto antes ou depois.', { images: blobs.length ? blobs : undefined, modelTier: 'default' });
      txt = r.text;
    } catch (e) { throw new Error(e.code === 'not_granted' ? 'Permissão para usar o Claude negada.' : e.code === 'rate_limited' ? 'Muitas solicitações seguidas. Aguarde um pouco e tente de novo.' : (e.message || 'Falha ao chamar o Claude')); }
  } else throw new Error('Configure a IA em Ajustes.');
  return extrairJSON(txt);
}

const PROMPT_ANALISE = (conteudo) => `Você é um professor experiente que ajuda estudantes de QUALQUER curso ou nível (ensino médio, técnico, graduação, concursos etc.).
Analise o material abaixo (e as imagens, se houver) e responda em português do Brasil, em JSON com este formato exato:
{
 "area": "área/disciplina identificada",
 "nivel": "nível aparente (ex.: ensino médio, graduação)",
 "resumo": "resumo geral em 1 a 3 parágrafos",
 "topicos": [ { "titulo": "...", "importancia": "alta|media|baixa", "resumo": "2-4 frases", "pontos_chave": ["..."] } ],
 "termos": [ { "termo": "...", "definicao": "..." } ],
 "estilo_provas": "se houver PROVAS ANTIGAS: descreva tipos de questão, nível de dificuldade, assuntos que mais caem e padrões. Se não houver, deixe vazio",
 "dicas_estudo": ["dicas práticas e específicas para este conteúdo"]
}
Liste de 4 a 12 tópicos e até 20 termos importantes. Baseie-se SOMENTE no conteúdo fornecido.

CONTEÚDO:
${conteudo}`;

function promptQuiz(conteudo, op, disc) {
  const tipos = { multipla: 'múltipla escolha (4 ou 5 alternativas, só uma correta)', vf: 'verdadeiro ou falso', aberta: 'dissertativa/discursiva (com resposta modelo)' };
  const objetivo = {
    prova: 'O aluno vai fazer uma PROVA. Crie questões como as que um professor cobraria, exigindo compreensão e aplicação, não só memorização.',
    apresentacao: 'O aluno vai fazer uma APRESENTAÇÃO DE TRABALHO/SEMINÁRIO. Crie perguntas que a banca, o professor ou a plateia provavelmente fariam, incluindo perguntas de aprofundamento, de "por quê", de aplicação prática e pontos fracos/críticas ao tema. Prefira questões dissertativas com resposta modelo curta e objetiva, que o aluno possa falar em voz alta.',
    revisao: 'Crie uma REVISÃO RÁPIDA em estilo flashcard: perguntas diretas e curtas com respostas curtas, cobrindo os conceitos essenciais.',
  }[op.objetivo];
  const usarEstilo = op.estiloProvas && disc.materiais.some((m) => m.tipo === 'prova');
  return `Você é um professor que prepara estudantes de qualquer curso. ${objetivo}
Gere exatamente ${op.qtd} questões em português do Brasil.
Tipos permitidos: ${op.tipos.map((t) => tipos[t]).join('; ')}. Distribua entre os tipos.
Dificuldade: ${op.dificuldade}.
${op.foco ? 'Dê ênfase a: ' + op.foco + '.' : ''}
${usarEstilo ? 'IMPORTANTE: há PROVAS ANTIGAS no conteúdo. Imite o estilo delas (formato dos enunciados, tipo de cobrança, nível, assuntos que mais caem). NÃO copie questões idênticas; crie questões novas no mesmo estilo.' : 'Baseie as questões nos materiais de estudo.'}
${disc.analise?.estilo_provas && usarEstilo ? 'Estilo das provas já identificado: ' + disc.analise.estilo_provas : ''}
Para múltipla escolha, as alternativas erradas devem ser plausíveis. Varie a posição da correta.
Responda em JSON exatamente assim:
{ "titulo": "título curto do questionário",
  "questoes": [
   { "tipo": "multipla", "enunciado": "...", "alternativas": ["...", "...", "...", "..."], "correta": 0, "explicacao": "por que está certa e por que as outras estão erradas", "topico": "..." },
   { "tipo": "vf", "enunciado": "afirmação", "correta": true, "explicacao": "...", "topico": "..." },
   { "tipo": "aberta", "enunciado": "...", "resposta_modelo": "...", "pontos_chave": ["itens que uma boa resposta deve conter"], "topico": "..." }
  ] }
"correta" na múltipla escolha é o ÍNDICE (começando em 0) da alternativa correta.

CONTEÚDO:
${conteudo}`;
}

const promptCorrecao = (q, resposta) => `Corrija a resposta de um estudante, em português do Brasil, com justiça e de forma construtiva.
PERGUNTA: ${q.enunciado}
RESPOSTA MODELO: ${q.resposta_modelo}
PONTOS-CHAVE ESPERADOS: ${(q.pontos_chave || []).join('; ')}
RESPOSTA DO ESTUDANTE: ${resposta}
Responda em JSON: { "nota": número de 0 a 10, "acertou": true se nota >= 6, "comentario": "o que ficou bom, o que faltou e como melhorar (máx. 5 frases)" }`;

/* ================== Modo offline (sem IA) ================== */
const STOP = new Set('a o e é de da do das dos em no na nos nas um uma uns umas para por com sem que se ao aos à às ou como mais mas também já foi ser são está estão sua seu suas seus isso este esta esse essa eles elas ele ela entre sobre quando onde qual quais pelo pela pelos pelas há ter tem têm muito muita pode podem cada mesmo outros outras outro outra the of and to in is não nao sim seja sendo assim através após antes depois todo toda todos todas ainda apenas desde até lhe nós eu você vocês meu minha página slide ocorre ocorrem produz produzem chamada chamado processo forma formado formada partir libera liberam realiza responsável possui possuem exemplo importante maior menor parte partes'.split(' '));
function frases(t) {
  const lista = t.replace(/\[(Página|Slide) \d+\]/g, ' ').replace(/\s+/g, ' ').split(/(?<=[.!?;])\s+(?=[A-ZÁÉÍÓÚÂÊÔÃÕÇ0-9])/).map((s) => s.trim());
  return [...new Set(lista)].filter((s) => { const n = s.split(' ').length; return n >= 8 && n <= 45; });
}
function palavrasChave(t, n = 40) {
  const freq = {};
  for (const w of t.toLowerCase().match(/[a-záéíóúâêôãõçü]{5,}/g) || []) if (!STOP.has(w)) freq[w] = (freq[w] || 0) + 1;
  return Object.entries(freq).filter(([, c]) => c >= 2).sort((a, b) => b[1] - a[1]).slice(0, n).map(([w]) => w);
}
const embaralhar = (a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

function analiseOffline(disc) {
  const texto = disc.materiais.filter((m) => m.tipo === 'material').map((m) => m.texto).join('\n');
  const kws = palavrasChave(texto, 15);
  const fs = frases(texto);
  const termos = [];
  for (const f of fs) {
    const m = f.match(/^([A-ZÁÉÍÓÚ][^,.;:]{2,50}?)\s+(é|são|consiste em|refere-se a|define-se como|significa)\s+(.{10,250})$/);
    if (m && termos.length < 15 && !termos.some((x) => x.termo.toLowerCase() === m[1].toLowerCase())) termos.push({ termo: m[1], definicao: m[2] + ' ' + m[3] });
  }
  return {
    area: '—', nivel: '—', offline: true,
    resumo: fs.slice(0, 4).join(' ') || 'Material sem texto legível no modo offline.',
    topicos: kws.slice(0, 8).map((k) => ({ titulo: k[0].toUpperCase() + k.slice(1), importancia: 'media', resumo: fs.find((f) => f.toLowerCase().includes(k)) || '', pontos_chave: [] })),
    termos, estilo_provas: '', dicas_estudo: ['Ative a IA em Ajustes para uma análise completa e questões mais inteligentes.'],
  };
}

function quizOffline(disc, op) {
  const texto = disc.materiais.filter((m) => m.tipo === 'material').map((m) => m.texto).join('\n');
  const kws = palavrasChave(texto, 60);
  const fs = embaralhar(frases(texto).filter((f) => kws.some((k) => f.toLowerCase().includes(k))));
  if (fs.length < 3 || kws.length < 5) throw new Error('Pouco texto para gerar questões offline. Adicione mais material ou ative a IA em Ajustes.');
  const questoes = [];
  const tipos = op.tipos.filter((t) => t !== 'aberta').length ? op.tipos.filter((t) => t !== 'aberta') : ['multipla'];
  for (const f of fs) {
    if (questoes.length >= op.qtd) break;
    const k = kws.find((w) => new RegExp(`\\b${w}\\b`, 'i').test(f));
    if (!k) continue;
    const tipo = tipos[questoes.length % tipos.length];
    const re = new RegExp(`\\b${k}\\b`, 'i');
    if (tipo === 'multipla') {
      const distr = embaralhar(kws.filter((w) => w !== k)).slice(0, 3);
      const alts = embaralhar([k, ...distr]);
      questoes.push({ tipo: 'multipla', enunciado: 'Complete a frase:\n\n"' + f.replace(re, '______') + '"', alternativas: alts, correta: alts.indexOf(k), explicacao: 'Frase original do material: "' + f + '"', topico: k });
    } else {
      const verdadeira = Math.random() < 0.5;
      const troca = embaralhar(kws.filter((w) => w !== k))[0];
      questoes.push({ tipo: 'vf', enunciado: verdadeira ? f : f.replace(re, troca), correta: verdadeira, explicacao: verdadeira ? 'A afirmação está igual ao material.' : `Falsa: o correto é "${k}" no lugar de "${troca}". Frase original: "${f}"`, topico: k });
    }
  }
  return { titulo: 'Questionário offline', questoes };
}

/* ================== TELAS ================== */
/* ---------- Diálogos próprios (funcionam no Android e no navegador) ---------- */
function dialogo({ titulo = '', msg = '', entrada = false, ok = 'OK', cancelar = entrada ? 'Cancelar' : null, perigo = false }) {
  return new Promise((res) => {
    const fundo = document.createElement('div'); fundo.className = 'dlg-fundo';
    fundo.innerHTML = `<div class="dlg" role="dialog" aria-modal="true">${titulo ? `<h3>${esc(titulo)}</h3>` : ''}<p>${esc(msg)}</p>${entrada ? '<input type="text" id="dlgIn">' : ''}<div class="dlg-bt">${cancelar ? `<button class="btn sec" data-r="0">${esc(cancelar)}</button>` : ''}<button class="btn ${perigo ? 'perigo' : ''}" data-r="1">${esc(ok)}</button></div></div>`;
    document.body.appendChild(fundo);
    const inp = fundo.querySelector('#dlgIn'); (inp || fundo.querySelector('[data-r="1"]')).focus();
    const fim = (r) => { fundo.remove(); res(entrada ? (r ? inp.value : null) : r); };
    fundo.querySelectorAll('[data-r]').forEach((b) => b.onclick = () => fim(b.dataset.r === '1'));
    inp?.addEventListener('keydown', (e) => { if (e.key === 'Enter') fim(true); });
  });
}
const aviso = (msg) => dialogo({ msg });
const confirmar = (msg) => dialogo({ msg, ok: 'Apagar', cancelar: 'Cancelar', perigo: true });

async function telaInicio() {
  setTitulo('EstudaAí');
  const discs = (await db.todos('disciplinas')).sort((a, b) => b.atualizado - a.atualizado);
  let h = '';
  if (!temIA()) h += `<div class="aviso">Você está no <b>modo offline</b>, que gera questões simples. Para análise completa e questões inteligentes, ative a IA em <a href="#" id="lnkAjustes">Ajustes</a>. A chave do Gemini é gratuita.</div>`;
  h += `<button class="btn bloco" id="novaDisc">+ Nova disciplina ou assunto</button><h2>Suas disciplinas</h2>`;
  if (!discs.length) h += `<div class="vazio"><div class="grande">📚</div><p><b>Comece criando uma disciplina</b><br>Por exemplo: “Anatomia – P2”, “História – Revolução Francesa” ou “TCC – apresentação”.</p><p class="peq">Depois envie seus materiais (PDF, Word, slides, fotos do caderno) e gere questionários.</p></div>`;
  for (const d of discs) {
    const nm = d.materiais.filter((m) => m.tipo === 'material').length, np = d.materiais.filter((m) => m.tipo === 'prova').length;
    h += `<div class="card clicavel" data-id="${d.id}"><div class="linha"><div class="cresce"><b class="trunc">${esc(d.nome)}</b><div class="sub peq">${nm} material(is) · ${np} prova(s) antiga(s)${d.analise ? ' · analisado ✓' : ''}</div></div><span>›</span></div></div>`;
  }
  $app.innerHTML = h;
  document.getElementById('lnkAjustes')?.addEventListener('click', (e) => { e.preventDefault(); pilha = []; ir('ajustes'); });
  document.getElementById('novaDisc').onclick = async () => {
    const nome = await dialogo({ titulo: 'Nova disciplina', msg: 'Nome da disciplina ou assunto (ex.: Bioquímica – Prova 1)', entrada: true, ok: 'Criar' });
    if (!nome?.trim()) return;
    const d = { id: uid(), nome: nome.trim(), materiais: [], analise: null, criado: Date.now(), atualizado: Date.now() };
    await db.salvar('disciplinas', d); ir('disciplina', { id: d.id });
  };
  $app.querySelectorAll('[data-id]').forEach((c) => c.onclick = () => ir('disciplina', { id: c.dataset.id }));
}

async function telaDisciplina({ id }) {
  const d = await db.pegar('disciplinas', id);
  if (!d) return voltar();
  setTitulo(d.nome);
  const quizzes = (await db.todos('quizzes')).filter((q) => q.disciplinaId === id).sort((a, b) => b.criado - a.criado);
  const item = (m) => `<div class="card clicavel" data-mat="${m.id}"><div class="linha"><div class="cresce"><div class="trunc"><b>${esc(m.nome)}</b></div><div class="sub peq">${m.texto ? (m.texto.length / 1000).toFixed(1) + ' mil caracteres' : ''}${m.imagens?.length ? ' · ' + m.imagens.length + ' imagem(ns)' : ''}</div></div><span>›</span></div></div>`;
  const mats = d.materiais.filter((m) => m.tipo === 'material'), provas = d.materiais.filter((m) => m.tipo === 'prova');
  let h = `<h2>1. Materiais de estudo</h2>
  <p class="sub peq">Resumos, apostilas, slides, artigos, fotos do caderno. PDF, Word, PowerPoint, TXT ou imagem.</p>
  ${mats.map(item).join('') || '<p class="sub">Nenhum material ainda.</p>'}
  <div class="grade2"><button class="btn sec" data-add="material">📎 Enviar arquivo</button><button class="btn sec" data-colar="material">✍️ Colar texto</button></div>

  <h2>2. Provas antigas <span class="tag prova">opcional</span></h2>
  <p class="sub peq">Se tiver provas anteriores do professor, envie aqui. Assim o app gera questões no mesmo estilo.</p>
  ${provas.map(item).join('') || ''}
  <div class="grade2"><button class="btn sec" data-add="prova">📎 Enviar prova</button><button class="btn sec" data-colar="prova">✍️ Colar texto</button></div>

  <h2>3. Análise do conteúdo</h2>
  ${d.analise ? `<div class="card clicavel" id="verAnalise"><b>Ver análise</b><div class="sub peq">${esc((d.analise.resumo || '').slice(0, 140))}…</div></div>` : ''}
  <button class="btn ${d.analise ? 'sec' : ''} bloco" id="analisar" ${mats.length ? '' : 'disabled'}>🔎 ${d.analise ? 'Refazer análise' : 'Analisar materiais'}</button>

  <h2>4. Questionários</h2>
  <button class="btn bloco" id="gerar" ${mats.length ? '' : 'disabled'}>✨ Gerar questionário</button>
  <div style="height:10px"></div>
  ${quizzes.map((q) => { const ult = q.tentativas?.[q.tentativas.length - 1]; return `<div class="card clicavel" data-quiz="${q.id}"><div class="linha"><div class="cresce"><b class="trunc">${esc(q.titulo)}</b><div class="sub peq">${{ prova: 'Prova', apresentacao: 'Apresentação', revisao: 'Revisão rápida' }[q.objetivo] || ''} · ${q.questoes.length} questões${ult ? ` · última nota: ${Math.round(100 * ult.acertos / ult.total)}%` : ' · não feito'}</div></div><span>›</span></div></div>`; }).join('')}
  <div style="height:24px"></div>
  <button class="btn perigo mini" id="apagarDisc">Apagar disciplina</button>
  <input type="file" id="arquivo" multiple hidden accept=".pdf,.docx,.pptx,.txt,.md,.html,image/*,application/pdf">`;
  $app.innerHTML = h;

  let tipoAdd = 'material';
  const inp = document.getElementById('arquivo');
  $app.querySelectorAll('[data-add]').forEach((b) => b.onclick = () => { tipoAdd = b.dataset.add; inp.click(); });
  inp.onchange = async () => {
    const arqs = [...inp.files]; inp.value = '';
    for (const f of arqs) {
      try {
        carregando(`Lendo “${f.name}”…`);
        const { texto, imagens } = await extrairArquivo(f);
        if (!texto && !imagens.length) throw new Error('Não encontrei texto em ' + f.name);
        d.materiais.push({ id: uid(), nome: f.name, tipo: tipoAdd, texto, imagens, criado: Date.now() });
        if (imagens.length && !temIA()) toast('Imagens e PDFs escaneados só são lidos com a IA ativada (Ajustes).', 4500);
      } catch (e) { carregando(false); await aviso(e.message); }
    }
    carregando(false);
    d.atualizado = Date.now(); await db.salvar('disciplinas', d); render();
  };
  $app.querySelectorAll('[data-colar]').forEach((b) => b.onclick = () => ir('material', { id, novo: b.dataset.colar }));
  $app.querySelectorAll('[data-mat]').forEach((c) => c.onclick = () => ir('material', { id, mat: c.dataset.mat }));
  $app.querySelectorAll('[data-quiz]').forEach((c) => c.onclick = () => ir('quiz', { qid: c.dataset.quiz }));
  document.getElementById('verAnalise')?.addEventListener('click', () => ir('analise', { id }));
  document.getElementById('gerar').onclick = () => ir('gerar', { id });
  document.getElementById('analisar').onclick = async () => {
    try {
      carregando(temIA() ? 'Analisando seus materiais com IA…\nisso pode levar até 1 minuto' : 'Analisando (modo offline)…');
      if (temIA()) {
        const c = montarConteudo(d);
        d.analise = await chamarIA(PROMPT_ANALISE(c.texto), c.imagens);
        if (c.cortado) toast('Material muito grande: parte dele ficou de fora da análise.', 4000);
      } else d.analise = analiseOffline(d);
      d.atualizado = Date.now(); await db.salvar('disciplinas', d);
      carregando(false); ir('analise', { id });
    } catch (e) { carregando(false); await aviso('Erro na análise: ' + e.message); }
  };
  document.getElementById('apagarDisc').onclick = async () => {
    if (!await confirmar(`Apagar “${d.nome}” e todos os seus materiais e questionários?`)) return;
    for (const q of quizzes) await db.apagar('quizzes', q.id);
    await db.apagar('disciplinas', id); voltar();
  };
}

async function telaMaterial({ id, mat, novo }) {
  const d = await db.pegar('disciplinas', id);
  const m = mat ? d.materiais.find((x) => x.id === mat) : { id: uid(), nome: '', tipo: novo, texto: '', imagens: [], criado: Date.now() };
  setTitulo(mat ? 'Material' : (novo === 'prova' ? 'Colar prova antiga' : 'Colar texto'));
  $app.innerHTML = `
    <label class="campo">Nome</label><input type="text" id="mNome" value="${esc(m.nome)}" placeholder="Ex.: Resumo capítulo 3">
    <label class="campo">Conteúdo ${m.imagens?.length ? `<span class="sub">(+ ${m.imagens.length} imagem(ns) anexada(s))</span>` : ''}</label>
    <textarea id="mTexto" style="min-height:45vh" placeholder="Cole aqui o texto do material…">${esc(m.texto)}</textarea>
    ${m.imagens?.length ? `<div style="display:flex;gap:6px;overflow-x:auto;margin-top:8px">${m.imagens.map((s) => `<img src="${s}" style="height:90px;border-radius:8px;border:1px solid var(--borda)">`).join('')}</div>` : ''}
    <div style="height:14px"></div>
    <button class="btn bloco" id="mSalvar">Salvar</button>
    ${mat ? '<div style="height:10px"></div><button class="btn perigo bloco" id="mApagar">Remover material</button>' : ''}`;
  document.getElementById('mSalvar').onclick = async () => {
    m.nome = document.getElementById('mNome').value.trim() || 'Texto sem título';
    m.texto = limparTexto(document.getElementById('mTexto').value);
    if (!m.texto && !m.imagens?.length) return toast('O conteúdo está vazio.');
    if (!mat) d.materiais.push(m);
    d.atualizado = Date.now(); await db.salvar('disciplinas', d); toast('Salvo'); voltar();
  };
  document.getElementById('mApagar')?.addEventListener('click', async () => {
    if (!await confirmar('Remover este material?')) return;
    d.materiais = d.materiais.filter((x) => x.id !== mat); await db.salvar('disciplinas', d); voltar();
  });
}

async function telaAnalise({ id }) {
  const d = await db.pegar('disciplinas', id); const a = d.analise || {};
  setTitulo('Análise');
  const cor = { alta: 'prova', media: '', baixa: '' };
  $app.innerHTML = `
    ${a.offline ? '<div class="aviso">Análise simplificada (modo offline). Ative a IA em Ajustes para uma análise completa.</div>' : ''}
    ${a.area && a.area !== '—' ? `<p><span class="tag">${esc(a.area)}</span><span class="tag">${esc(a.nivel)}</span></p>` : ''}
    <h2>Resumo</h2><div class="card" style="white-space:pre-wrap">${esc(a.resumo)}</div>
    <h2>Tópicos principais</h2>
    ${(a.topicos || []).map((t) => `<details><summary>${esc(t.titulo)} ${t.importancia ? `<span class="tag ${cor[t.importancia] || ''}">${t.importancia === 'alta' ? 'importância alta' : t.importancia === 'baixa' ? 'importância baixa' : 'importância média'}</span>` : ''}</summary><p>${esc(t.resumo)}</p>${t.pontos_chave?.length ? `<ul class="lista">${t.pontos_chave.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>` : ''}</details>`).join('')}
    ${a.termos?.length ? `<h2>Termos e conceitos</h2>${a.termos.map((t) => `<details><summary>${esc(t.termo)}</summary><p>${esc(t.definicao)}</p></details>`).join('')}` : ''}
    ${a.estilo_provas ? `<h2>Como são as provas</h2><div class="card" style="white-space:pre-wrap">${esc(a.estilo_provas)}</div>` : ''}
    ${a.dicas_estudo?.length ? `<h2>Dicas de estudo</h2><div class="card"><ul class="lista">${a.dicas_estudo.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}
    <button class="btn bloco" id="irGerar">✨ Gerar questionário com base nisto</button>`;
  document.getElementById('irGerar').onclick = () => ir('gerar', { id });
}

async function telaGerar({ id }) {
  const d = await db.pegar('disciplinas', id);
  setTitulo('Novo questionário');
  const temProvas = d.materiais.some((m) => m.tipo === 'prova');
  const topicos = d.analise?.topicos?.map((t) => t.titulo) || [];
  $app.innerHTML = `
    <label class="campo">Para que você está se preparando?</label>
    <div class="opcoes" id="objetivo">
      <label><input type="radio" name="obj" value="prova" checked> 📝 Prova</label>
      <label><input type="radio" name="obj" value="apresentacao"> 🎤 Apresentação de trabalho</label>
      <label><input type="radio" name="obj" value="revisao"> ⚡ Revisão rápida (flashcards)</label>
    </div>
    <label class="campo">Tipos de questão</label>
    <div class="opcoes" id="tipos">
      <label><input type="checkbox" value="multipla" checked> Múltipla escolha</label>
      <label><input type="checkbox" value="vf" checked> Verdadeiro ou falso</label>
      <label><input type="checkbox" value="aberta" ${temIA() ? '' : 'disabled'}> Dissertativa${temIA() ? '' : ' (requer IA)'}</label>
    </div>
    <div class="grade2">
      <div><label class="campo">Quantidade</label><select id="qtd">${[5, 10, 15, 20, 30].map((n) => `<option ${n === 10 ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
      <div><label class="campo">Dificuldade</label><select id="dif"><option value="fácil">Fácil</option><option value="média" selected>Média</option><option value="difícil">Difícil</option><option value="misturada (fácil, média e difícil)">Misturada</option></select></div>
    </div>
    <label class="campo">Usar o estilo das provas antigas?</label>
    <div class="opcoes"><label><input type="checkbox" id="estilo" ${temProvas && temIA() ? 'checked' : 'disabled'}> ${temProvas ? (temIA() ? 'Sim, imitar o estilo do professor' : 'Requer IA') : 'Nenhuma prova antiga enviada'}</label></div>
    ${temIA() ? `<label class="campo">Focar em algum assunto? <span class="sub">(opcional)</span></label>
    <input type="text" id="foco" placeholder="Ex.: ciclo de Krebs, capítulo 4…">
    ${topicos.length ? `<div class="opcoes" style="margin-top:8px">${topicos.slice(0, 10).map((t) => `<button class="btn sec mini" data-top="${esc(t)}">${esc(t)}</button>`).join('')}</div>` : ''}` : ''}
    <div style="height:18px"></div>
    <button class="btn bloco" id="btnGerar">✨ Gerar</button>`;
  $app.querySelectorAll('[data-top]').forEach((b) => b.onclick = () => { const f = document.getElementById('foco'); f.value = f.value ? f.value + ', ' + b.dataset.top : b.dataset.top; });
  $app.querySelectorAll('input[name=obj]').forEach((r) => r.onchange = () => {
    if (r.value === 'apresentacao' && temIA()) { $app.querySelector('#tipos input[value=aberta]').checked = true; }
  });
  document.getElementById('btnGerar').onclick = async () => {
    const op = {
      objetivo: $app.querySelector('input[name=obj]:checked').value,
      tipos: [...$app.querySelectorAll('#tipos input:checked')].map((i) => i.value),
      qtd: +document.getElementById('qtd').value,
      dificuldade: document.getElementById('dif').value,
      estiloProvas: document.getElementById('estilo').checked,
      foco: document.getElementById('foco')?.value.trim() || '',
    };
    if (op.objetivo === 'revisao') op.tipos = temIA() ? ['aberta'] : ['multipla'];
    if (!op.tipos.length) return toast('Escolha pelo menos um tipo de questão.');
    try {
      let r;
      if (temIA()) {
        carregando(`Criando ${op.qtd} questões…\nisso pode levar até 1 minuto`);
        const c = montarConteudo(d, op.estiloProvas);
        r = await chamarIA(promptQuiz(c.texto, op, d), c.imagens);
      } else { carregando('Gerando (modo offline)…'); r = quizOffline(d, op); }
      const questoes = (r.questoes || []).filter((q) => q.enunciado && (q.tipo !== 'multipla' || (Array.isArray(q.alternativas) && q.alternativas.length >= 2)));
      if (!questoes.length) throw new Error('Nenhuma questão foi gerada. Tente novamente.');
      questoes.forEach((q) => { if (q.tipo === 'multipla') q.correta = Math.max(0, Math.min(q.alternativas.length - 1, +q.correta || 0)); if (q.tipo === 'vf') q.correta = q.correta === true || q.correta === 'true' || q.correta === 'verdadeiro'; });
      const quiz = { id: uid(), disciplinaId: id, titulo: r.titulo || 'Questionário', objetivo: op.objetivo, opcoes: op, questoes, criado: Date.now(), tentativas: [] };
      await db.salvar('quizzes', quiz);
      carregando(false);
      ir('quiz', { qid: quiz.id }, true);
    } catch (e) { carregando(false); await aviso('Erro ao gerar: ' + e.message); }
  };
}

/* ---------- Jogador do questionário ---------- */
let sessao = null; // { quiz, ordem[], i, respostas[] }
async function telaQuiz({ qid, somenteErradas }) {
  const quiz = await db.pegar('quizzes', qid);
  if (!quiz) return voltar();
  if (!sessao || sessao.quiz.id !== qid || sessao.terminado) {
    let ordem = quiz.questoes.map((_, i) => i);
    if (somenteErradas) { const ult = quiz.tentativas[quiz.tentativas.length - 1]; ordem = ult.respostas.filter((r) => !r.acertou).map((r) => r.q); }
    sessao = { quiz, ordem, i: 0, respostas: [], terminado: false };
  }
  desenharQuestao();
}
function desenharQuestao() {
  const s = sessao, q = s.quiz.questoes[s.ordem[s.i]];
  setTitulo(`Questão ${s.i + 1} de ${s.ordem.length}`);
  const flash = s.quiz.objetivo === 'revisao';
  const prog = `<div class="barra"><i style="width:${(100 * s.i) / s.ordem.length}%"></i></div><p class="sub peq">${esc(q.topico || '')}</p>`;
  let corpo = '';
  if (q.tipo === 'multipla') corpo = q.alternativas.map((a, k) => `<button class="alt" data-k="${k}"><b>${'ABCDEFGH'[k]})</b><span>${esc(a)}</span></button>`).join('');
  else if (q.tipo === 'vf') corpo = `<div class="grade2"><button class="alt" data-k="true" style="justify-content:center"><b>Verdadeiro</b></button><button class="alt" data-k="false" style="justify-content:center"><b>Falso</b></button></div>`;
  else if (flash) corpo = `<div class="card flash" id="cartao">Toque para ver a resposta</div>`;
  else corpo = `<textarea id="resp" placeholder="${s.quiz.objetivo === 'apresentacao' ? 'Escreva como você responderia (ou responda em voz alta e depois veja a resposta modelo)…' : 'Escreva sua resposta…'}"></textarea>
    <div style="height:10px"></div>
    <div class="grade2"><button class="btn" id="corrigirIA" ${temIA() ? '' : 'disabled'}>Corrigir com IA</button><button class="btn sec" id="verModelo">Ver resposta modelo</button></div>`;
  $app.innerHTML = `${prog}<div class="enunciado">${q.tipo === 'vf' ? '<span class="tag">Verdadeiro ou falso?</span>\n' : ''}${esc(q.enunciado)}</div>${corpo}<div id="fb"></div><div id="prox"></div>`;

  const responder = (acertou, extra = {}) => {
    s.respostas.push({ q: s.ordem[s.i], acertou, ...extra });
    $app.querySelectorAll('.alt').forEach((b) => b.disabled = true);
    document.getElementById('prox').innerHTML = `<button class="btn bloco" id="btnProx">${s.i + 1 < s.ordem.length ? 'Próxima →' : 'Ver resultado'}</button>`;
    document.getElementById('btnProx').onclick = proxima;
    document.getElementById('btnProx').scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  if (q.tipo === 'multipla' || q.tipo === 'vf') {
    $app.querySelectorAll('.alt').forEach((b) => b.onclick = () => {
      const escolhida = q.tipo === 'vf' ? b.dataset.k === 'true' : +b.dataset.k;
      const ok = escolhida === q.correta;
      $app.querySelectorAll('.alt').forEach((x) => { const v = q.tipo === 'vf' ? x.dataset.k === 'true' : +x.dataset.k; if (v === q.correta) x.classList.add('certa'); });
      if (!ok) b.classList.add('errada');
      document.getElementById('fb').innerHTML = `<div class="feedback ${ok ? 'ok' : 'nok'}"><b>${ok ? '✅ Correto!' : '❌ Incorreto.'}</b>\n${esc(q.explicacao || '')}</div>`;
      responder(ok, { escolhida });
    });
  } else {
    const mostrarModelo = () => `<div class="feedback neutro"><b>Resposta modelo:</b>\n${esc(q.resposta_modelo || '')}${q.pontos_chave?.length ? '\n\n<b>Pontos-chave:</b>\n• ' + q.pontos_chave.map(esc).join('\n• ') : ''}</div>`;
    const autoAvaliar = () => {
      document.getElementById('prox').innerHTML = `<p class="sub peq" style="text-align:center">Como você foi?</p><div class="grade2"><button class="btn sec" id="aErrei">Errei / incompleto</button><button class="btn" id="aAcertei">Acertei</button></div>`;
      document.getElementById('aErrei').onclick = () => responder(false);
      document.getElementById('aAcertei').onclick = () => responder(true);
    };
    if (flash) {
      document.getElementById('cartao').onclick = (e) => { e.currentTarget.innerHTML = esc(q.resposta_modelo || q.explicacao || ''); e.currentTarget.onclick = null; autoAvaliar(); };
    } else {
      document.getElementById('verModelo').onclick = () => { document.getElementById('fb').innerHTML = mostrarModelo(); autoAvaliar(); };
      document.getElementById('corrigirIA').onclick = async () => {
        const resp = document.getElementById('resp').value.trim();
        if (!resp) return toast('Escreva sua resposta primeiro.');
        try {
          carregando('Corrigindo sua resposta…');
          const c = await chamarIA(promptCorrecao(q, resp));
          carregando(false);
          const ok = c.acertou ?? (+c.nota >= 6);
          document.getElementById('fb').innerHTML = `<div class="feedback ${ok ? 'ok' : 'nok'}"><b>Nota: ${esc(c.nota)}/10</b>\n${esc(c.comentario)}</div>${mostrarModelo()}`;
          document.getElementById('corrigirIA').disabled = true; document.getElementById('verModelo').disabled = true;
          responder(ok, { texto: resp, nota: c.nota });
        } catch (e) { carregando(false); await aviso(e.message); }
      };
    }
  }
}
async function proxima() {
  const s = sessao;
  if (s.i + 1 < s.ordem.length) { s.i++; desenharQuestao(); window.scrollTo(0, 0); return; }
  s.terminado = true;
  const acertos = s.respostas.filter((r) => r.acertou).length;
  s.quiz.tentativas.push({ data: Date.now(), acertos, total: s.respostas.length, respostas: s.respostas });
  await db.salvar('quizzes', s.quiz);
  ir('resultado', { qid: s.quiz.id }, true);
}

async function telaResultado({ qid }) {
  const quiz = await db.pegar('quizzes', qid);
  const t = quiz.tentativas[quiz.tentativas.length - 1];
  const pct = Math.round((100 * t.acertos) / t.total);
  setTitulo('Resultado');
  const porTopico = {};
  for (const r of t.respostas) { const tp = quiz.questoes[r.q].topico || 'Geral'; porTopico[tp] ??= [0, 0]; porTopico[tp][1]++; if (r.acertou) porTopico[tp][0]++; }
  const fracos = Object.entries(porTopico).filter(([, [a, n]]) => a / n < 0.6).map(([k]) => k);
  const msg = pct >= 85 ? 'Excelente! Você está bem preparado(a). 🎉' : pct >= 60 ? 'Bom resultado! Revise os pontos que errou. 💪' : 'Continue estudando. Revise os tópicos abaixo e refaça. 📖';
  $app.innerHTML = `
    <div class="card" style="text-align:center"><div class="placar">${pct}%</div><p>${t.acertos} de ${t.total} acertos</p><p class="sub">${msg}</p></div>
    ${fracos.length ? `<h2>Revise estes tópicos</h2><div class="card">${fracos.map((f) => `<span class="tag prova">${esc(f)}</span>`).join('')}</div>` : ''}
    <h2>Correção</h2>
    ${t.respostas.map((r, n) => { const q = quiz.questoes[r.q]; const certaTxt = q.tipo === 'multipla' ? q.alternativas[q.correta] : q.tipo === 'vf' ? (q.correta ? 'Verdadeiro' : 'Falso') : q.resposta_modelo; return `<details><summary>${r.acertou ? '✅' : '❌'} Questão ${n + 1}</summary><p style="white-space:pre-wrap">${esc(q.enunciado)}</p>${r.escolhida !== undefined && !r.acertou ? `<p class="sub">Sua resposta: ${esc(q.tipo === 'multipla' ? q.alternativas[r.escolhida] : r.escolhida ? 'Verdadeiro' : 'Falso')}</p>` : ''}${r.texto ? `<p class="sub">Sua resposta: ${esc(r.texto)}</p>` : ''}<p><b>Correta:</b> ${esc(certaTxt)}</p>${q.explicacao ? `<p class="sub">${esc(q.explicacao)}</p>` : ''}</details>`; }).join('')}
    <div style="height:12px"></div>
    ${t.acertos < t.total ? '<button class="btn bloco" id="refazerErradas">🔁 Refazer só as que errei</button><div style="height:10px"></div>' : ''}
    <button class="btn sec bloco" id="refazer">Refazer tudo</button><div style="height:10px"></div>
    <button class="btn sec bloco" id="maisQuestoes">✨ Gerar novas questões</button>`;
  document.getElementById('refazerErradas')?.addEventListener('click', () => { sessao = null; ir('quiz', { qid, somenteErradas: true }, true); });
  document.getElementById('refazer').onclick = () => { sessao = null; ir('quiz', { qid }, true); };
  document.getElementById('maisQuestoes').onclick = () => ir('gerar', { id: quiz.disciplinaId }, true);
}

async function telaHistorico() {
  setTitulo('Desempenho');
  const quizzes = await db.todos('quizzes'); const discs = await db.todos('disciplinas');
  const nomeD = Object.fromEntries(discs.map((d) => [d.id, d.nome]));
  const tent = quizzes.flatMap((q) => (q.tentativas || []).map((t) => ({ ...t, q }))).sort((a, b) => b.data - a.data);
  if (!tent.length) { $app.innerHTML = `<div class="vazio"><div class="grande">📊</div><p>Faça um questionário para acompanhar sua evolução aqui.</p></div>`; return; }
  const media = Math.round(tent.reduce((s, t) => s + t.acertos / t.total, 0) / tent.length * 100);
  const porDisc = {};
  for (const t of tent) { const k = t.q.disciplinaId; porDisc[k] ??= []; porDisc[k].push(t.acertos / t.total); }
  $app.innerHTML = `
    <div class="grade2"><div class="card" style="text-align:center"><div class="placar" style="font-size:34px">${tent.length}</div><div class="sub peq">questionários feitos</div></div><div class="card" style="text-align:center"><div class="placar" style="font-size:34px">${media}%</div><div class="sub peq">média de acertos</div></div></div>
    <h2>Por disciplina</h2>
    ${Object.entries(porDisc).map(([k, v]) => { const m = Math.round(v.reduce((a, b) => a + b, 0) / v.length * 100); return `<div class="card"><div class="linha"><b class="cresce trunc">${esc(nomeD[k] || 'Disciplina apagada')}</b><span>${m}%</span></div><div class="barra" style="margin-top:6px"><i style="width:${m}%"></i></div></div>`; }).join('')}
    <h2>Últimas tentativas</h2>
    ${tent.slice(0, 30).map((t) => `<div class="card clicavel" data-q="${t.q.id}"><div class="linha"><div class="cresce"><b class="trunc">${esc(t.q.titulo)}</b><div class="sub peq">${esc(nomeD[t.q.disciplinaId] || '')} · ${dataBR(t.data)}</div></div><b>${Math.round(100 * t.acertos / t.total)}%</b></div></div>`).join('')}`;
  $app.querySelectorAll('[data-q]').forEach((c) => c.onclick = () => { sessao = null; ir('quiz', { qid: c.dataset.q }); });
}

async function telaAjustes() {
  setTitulo('Ajustes');
  $app.innerHTML = `
    <h2>Inteligência artificial</h2>
    ${NA_WEB ? '<div class="aviso">Você está na <b>versão web</b>. Aqui o navegador bloqueia chaves de API (Gemini ou Claude). Use <b>“Claude (sem chave)”</b>, que já funciona. Sua chave do Gemini vai funcionar no <b>app Android (APK)</b>.</div>' : ''}
    <p class="sub peq">A IA lê seus materiais (inclusive fotos e PDFs escaneados), faz a análise, cria questões inteligentes e corrige respostas dissertativas. Sem IA, o app funciona em modo offline com questões simples de completar frases e de verdadeiro ou falso.</p>
    <div class="opcoes" id="prov">
      ${claudeWeb ? `<label><input type="radio" name="prov" value="claudeweb" ${cfg.provedor === 'claudeweb' ? 'checked' : ''}> Claude (sem chave, nesta versão web)</label>` : ''}
      <label><input type="radio" name="prov" value="gemini" ${cfg.provedor === 'gemini' ? 'checked' : ''}> Google Gemini (grátis)</label>
      <label><input type="radio" name="prov" value="claude" ${cfg.provedor === 'claude' ? 'checked' : ''}> Claude (Anthropic)</label>
      <label><input type="radio" name="prov" value="offline" ${cfg.provedor === 'offline' ? 'checked' : ''}> Offline</label>
    </div>
    <div id="cfgGemini" class="card" style="margin-top:12px">
      <b>Google Gemini</b>
      <p class="sub peq">Crie uma chave gratuita em <b>aistudio.google.com</b>, em “Get API key”, e cole abaixo. Se o modelo não estiver disponível para sua conta, o app escolhe outro sozinho.</p>
      <label class="campo">Chave da API</label><input type="password" id="kG" value="${esc(cfg.chaveGemini)}" placeholder="AIza…">
      <label class="campo">Modelo</label><input type="text" id="mG" value="${esc(cfg.modeloGemini)}">
    </div>
    <div id="cfgClaude" class="card">
      <b>Claude</b>
      <p class="sub peq">Crie uma chave em <b>console.anthropic.com</b>. Esse serviço é pago por uso.</p>
      <label class="campo">Chave da API</label><input type="password" id="kC" value="${esc(cfg.chaveClaude)}" placeholder="sk-ant-…">
      <label class="campo">Modelo</label><input type="text" id="mC" value="${esc(cfg.modeloClaude)}">
    </div>
    <div class="grade2"><button class="btn" id="salvarCfg">Salvar</button><button class="btn sec" id="testar">Testar conexão</button></div>
    <p class="sub peq" style="margin-top:14px">🔒 Sua chave e seus materiais ficam salvos só neste aparelho. O conteúdo é enviado apenas ao provedor de IA escolhido, na hora de analisar ou gerar questões.</p>
    <h2>Dados</h2>
    <div class="grade2"><button class="btn sec" id="exportar">Exportar backup</button><button class="btn sec" id="importar">Importar backup</button></div>
    <input type="file" id="arqBackup" accept=".json,application/json" hidden>
    <p class="sub peq" style="margin-top:24px;text-align:center">EstudaAí · v1.0</p>`;
  const ler = () => ({ ...cfg, provedor: $app.querySelector('input[name=prov]:checked').value, chaveGemini: document.getElementById('kG').value.trim(), modeloGemini: document.getElementById('mG').value.trim() || CFG_PADRAO.modeloGemini, chaveClaude: document.getElementById('kC').value.trim(), modeloClaude: document.getElementById('mC').value.trim() || CFG_PADRAO.modeloClaude });
  const vis = () => { const p = $app.querySelector('input[name=prov]:checked').value; document.getElementById('cfgGemini').hidden = p !== 'gemini'; document.getElementById('cfgClaude').hidden = p !== 'claude'; };
  $app.querySelectorAll('input[name=prov]').forEach((r) => r.onchange = vis); vis();
  document.getElementById('salvarCfg').onclick = () => { cfg = ler(); salvarCfg(cfg); atualizarChipIA(); toast(temIA() || cfg.provedor === 'offline' ? 'Ajustes salvos' : 'Salvo, mas falta a chave da API'); };
  document.getElementById('testar').onclick = async () => {
    cfg = ler(); salvarCfg(cfg); atualizarChipIA();
    if (!temIA()) return toast('Escolha Gemini ou Claude e informe a chave.');
    try { carregando('Testando…'); const r = await chamarIA('Responda em JSON: {"ok": true, "mensagem": "uma saudação curta para um estudante"}'); carregando(false); await aviso('✅ Funcionando!\n' + (r.mensagem || '')); }
    catch (e) { carregando(false); await aviso('❌ ' + e.message); }
  };
  document.getElementById('exportar').onclick = async () => {
    const dados = { app: 'estudaai', versao: 1, disciplinas: await db.todos('disciplinas'), quizzes: await db.todos('quizzes') };
    const blob = new Blob([JSON.stringify(dados)], { type: 'application/json' });
    const nome = `estudaai-backup-${new Date().toISOString().slice(0, 10)}.json`;
    const P = window.Capacitor?.Plugins;
    if (P?.Filesystem && P?.Share) {
      try {
        const w = await P.Filesystem.writeFile({ path: nome, data: JSON.stringify(dados), directory: 'CACHE', encoding: 'utf8' });
        await P.Share.share({ title: 'Backup EstudaAí', url: w.uri, dialogTitle: 'Salvar ou enviar backup' });
        return;
      } catch (e) { if (!/cancel/i.test(e.message || '')) await aviso('Não foi possível exportar: ' + e.message); return; }
    }
    try {
      const f = new File([blob], nome, { type: 'application/json' });
      if (navigator.canShare?.({ files: [f] })) { await navigator.share({ files: [f], title: 'Backup EstudaAí' }); return; }
    } catch {}
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nome; a.click();
  };
  const inpB = document.getElementById('arqBackup');
  document.getElementById('importar').onclick = () => inpB.click();
  inpB.onchange = async () => {
    try {
      const j = JSON.parse(await inpB.files[0].text());
      if (j.app !== 'estudaai') throw new Error('Arquivo não é um backup do EstudaAí');
      for (const d of j.disciplinas) await db.salvar('disciplinas', d);
      for (const q of j.quizzes) await db.salvar('quizzes', q);
      toast(`Importado: ${j.disciplinas.length} disciplina(s)`);
    } catch (e) { await aviso(e.message); }
    inpB.value = '';
  };
}

/* ================== Início ================== */
ir('inicio');
