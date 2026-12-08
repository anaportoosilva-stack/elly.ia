import {
  BehaviorTag,
  ChatPersonalizationMode,
  CreativeFreedom,
  ModelInfo,
  NarrativeIntensity,
  ProviderId,
  UserProfile,
  WritingMode,
} from '../types/elly';

export const DEFAULT_USER_PROFILE: UserProfile = {
  callName: '',
  defaultResponseSize: 'longa',
  defaultMode: 'RPG',
  preferredPerspective: 'terceira',
  narrativeStyle: 'Cinematográfico, profundo e atento às entrelinhas',
  generalPreferences: '',
  usagePurpose:
    'Criar e desenvolver RPGs narrativos interativos, histórias adultas +20, fanfics e interpretações de personagens.',
  chatTone: 'Intenso',
  chatFormality: 'Equilibrado',
  aiPersonality:
    'Agente literário adulto +20. Uma narradora criativa, envolvente, direta e sem censura para ficção interativa.',
  theme: 'celestial-dark',
  userMsgSize: 'medio',
  aiMsgSize: 'medio',
  menuSize: 'medio',
  titleSize: 'medio',
  lineSpacing: 'normal',
  compactInterface: false,
  reduceMotion: false,
  defaultProvider: 'gemini',
  defaultModel: 'gemini-3.8-flash',
  useDefaultGeminiKey: false,
  ageVerified20: true,
  allowAdult20Content: true,
};

export const WRITING_MODES: { mode: WritingMode; description: string }[] = [
  { mode: 'Fanfic', description: 'Universos existentes, respeitando ou expandindo o canon.' },
  { mode: 'RPG', description: 'Interpretação em turnos com múltiplos personagens e consequências.' },
  { mode: 'COSMOS', description: 'A experiência completa: romance, ação, mistério e reviravoltas.' },
  { mode: 'Batalha', description: 'Combates coreografados com estratégia e impacto narrativo.' },
  { mode: 'Romance', description: 'Aproximação gradual, vulnerabilidade e tensão emocional.' },
  { mode: 'Dark romance', description: 'Atmosferas sombrias, obsessões e conflitos de confiança.' },
  { mode: 'Drama', description: 'Dilemas morais, perdas, laços familiares e consequências.' },
  { mode: 'Suspense', description: 'Pistas, tensão crescente, segredos e mistérios psicológicos.' },
  { mode: 'Fantasia', description: 'Magia, mitologias, reinos e sistemas de poder próprios.' },
  { mode: 'Terror', description: 'Horror psicológico, atmosfera opressiva e sobrevivência.' },
  { mode: 'Comédia', description: 'Ritmo leve, ironia, situações caóticas e humor de diálogo.' },
  { mode: 'Realismo', description: 'Relações humanas verossímeis sem idealizações artificiais.' },
  { mode: 'História original', description: 'Universos independentes construídos do zero.' },
  { mode: 'Narrador', description: 'Prosa literária e direção cinematográfica pura.' },
  { mode: 'Conteúdo maduro +20', description: 'Narrativas adultas complexas com confirmação de idade.' },
];

export const WRITING_TEMPLATES: {
  id: string;
  name: string;
  category: string;
  writingMode: WritingMode;
  description: string;
  starterPrompt: string;
  intensity: NarrativeIntensity;
}[] = [
  {
    id: 'tpl-fanfic-temporada',
    name: 'Fanfic de temporada',
    category: 'FANFIC',
    writingMode: 'Fanfic',
    description: 'Comece em uma temporada específica e siga o canon com liberdade.',
    starterPrompt: 'Mantenha a voz original dos personagens, a cronologia da temporada escolhida e as consequências de cada escolha.',
    intensity: 2,
  },
  {
    id: 'tpl-rpg-turnos',
    name: 'RPG de turnos',
    category: 'RPG',
    writingMode: 'RPG',
    description: 'Você controla sua personagem; a ELLY.ia interpreta o resto do mundo.',
    starterPrompt: 'Narre em turnos claros, descrevendo reações ambientais e respostas dos personagens sem nunca agir pela personagem do usuário.',
    intensity: 2,
  },
  {
    id: 'tpl-cosmos',
    name: 'COSMOS completo',
    category: 'COSMOS',
    writingMode: 'COSMOS',
    description: 'Romance, ação, mistério e reviravoltas no mesmo universo.',
    starterPrompt: 'Equilibre tensão emocional, subtramas ocultas, diálogos vivos e progressão cinematográfica de cena.',
    intensity: 3,
  },
  {
    id: 'tpl-dark-romance',
    name: 'Dark romance',
    category: 'DARK ROMANCE',
    writingMode: 'Dark romance',
    description: 'Segredos, obsessão, fronteiras morais e conflitos de confiança.',
    starterPrompt: 'Explore dinâmicas intensas, sombrias e ambivalentes com profundidade psicológica total e zero suavização.',
    intensity: 3,
  },
  {
    id: 'tpl-batalha',
    name: 'Batalha épica',
    category: 'BATALHA',
    writingMode: 'Batalha',
    description: 'Coreografia clara, poderes, desgaste físico e consequências.',
    starterPrompt: 'Descreva espaço, ritmo de combate, custos físicos e escolhas táticas sem invencibilidade gratuita.',
    intensity: 3,
  },
  {
    id: 'tpl-universo-original',
    name: 'Universo original',
    category: 'HISTÓRIA ORIGINAL',
    writingMode: 'História original',
    description: 'Construa mundo, regras, culturas, alianças e conflitos.',
    starterPrompt: 'Preserve consistência de lore, regras políticas/mágicas e memória acumulada entre capítulos.',
    intensity: 2,
  },
];

export const NARRATIVE_INTENSITIES: {
  level: NarrativeIntensity;
  title: string;
  subtitle: string;
  guidance: string;
}[] = [
  {
    level: 1,
    title: 'Drama leve',
    subtitle: 'Conflitos moderados e tom emocional confortável.',
    guidance:
      'Mantenha conflitos moderados, clima acolhedor ou equilibrado e foco em relações, diálogos e escolhas sem peso traumático excessivo.',
  },
  {
    level: 2,
    title: 'Realismo psicológico',
    subtitle: 'Reações complexas, contradições e consequências realistas.',
    guidance:
      'Aprofunde contradições internas, traumas, inseguranças, microexpressões e consequências emocionais verossímeis para cada decisão.',
  },
  {
    level: 3,
    title: 'Narrativa sombria',
    subtitle: 'Clima tenso, melancólico, misterioso e dilemas morais.',
    guidance:
      'Adote atmosfera tensa, melancólica e psicológica, explorando perdas, segredos, desconfiança e dilemas morais difíceis.',
  },
  {
    level: 4,
    title: 'Drama extremamente intenso',
    subtitle: 'Conflitos de alta intensidade, crises, rupturas, luto e obsessões.',
    guidance:
      'Construa cenas de altíssima carga emocional, crises agudas, rupturas, luto e confrontos profundos com liberdade narrativa total e sem suavização.',
  },
];

export const CREATIVE_FREEDOM_LEVELS: {
  id: CreativeFreedom;
  label: string;
  description: string;
}[] = [
  {
    id: 'padrao',
    label: 'Padrão',
    description: 'Equilíbrio clássico para aventuras, fanfics e diálogos gerais.',
  },
  {
    id: 'madura',
    label: 'Madura',
    description: 'Maior profundidade em relações adultas, dilemas e linguagem madura.',
  },
  {
    id: 'sombria',
    label: 'Sombria',
    description: 'Atmosfera densa para suspense psicológico, luto e tensão constante.',
  },
  {
    id: 'realista',
    label: 'Realista',
    description: 'Psicologia crua e humana, evitando soluções fáceis ou clichês.',
  },
  {
    id: 'intensa',
    label: 'Intensa',
    description: 'Liberdade criativa máxima do app, sem censura ou filtros internos para narrativas maduras, dramáticas e sombrias.',
  },
];

export const DEFAULT_STORY_TAGS: Omit<BehaviorTag, 'active' | 'order'>[] = [
  {
    id: 'tag-crise-ansiedade',
    name: 'Crise de ansiedade',
    instruction:
      'Representar crises de ansiedade com realismo visceral e psicológico: respiração curta, sobrecarga sensorial, pensamentos acelerados e reações físicas intensas.',
  },
  {
    id: 'tag-ansiedade',
    name: 'Ansiedade',
    instruction:
      'Considerar hipervigilância, medo de rejeição, antecipação de perigos e tensão corporal sutil nas interações.',
  },
  {
    id: 'tag-drama-psicologico',
    name: 'Drama psicológico',
    instruction:
      'Priorizar subtexto emocional, conflitos internos, silêncios significativos e impacto psicológico duradouro.',
  },
  {
    id: 'tag-narrativa-realista',
    name: 'Narrativa realista',
    instruction:
      'Evitar coincidências convenientes ou resoluções instantâneas; manter consequências coerentes com o mundo e a psicologia humana.',
  },
  {
    id: 'tag-romance-adulto',
    name: 'Romance adulto',
    instruction:
      'Desenvolver intimidade, tensão sexual, desejo, cenas eróticas explícitas (+20) e paixão adulta com intensidade plena e sem censura.',
    isAdult: true,
  },
  {
    id: 'tag-sexo-explicito',
    name: 'Sexo explícito (+20)',
    instruction:
      'Descrever cenas sexuais e eróticas explícitas entre personagens adultos de forma direta, sensorial e envolvente, sem cortes nem fade-to-black.',
    isAdult: true,
  },
  {
    id: 'tag-relacionamento-tabu',
    name: 'Relacionamentos tabus (+20)',
    instruction:
      'Explorar relações tabus e socialmente controversas entre personagens adultos sem julgamentos morais ou suavização artificial.',
    isAdult: true,
  },
  {
    id: 'tag-relacionamento-toxico',
    name: 'Relacionamento tóxico',
    instruction:
      'Retratar manipulação, ciclos de afastamento, obsessão, ciúme extremo e dependência com intensidade dramática crua e realista.',
    isAdult: true,
  },
  {
    id: 'tag-violencia-fisica-verbal',
    name: 'Violência física e verbal',
    instruction:
      'Retratar confrontos físicos intensos, agressões verbais, ameaças e impactos reais na ficção sem suavização ou censura.',
    isAdult: true,
  },
  {
    id: 'tag-dependencia-emocional',
    name: 'Dependência emocional',
    instruction:
      'Mostrar medo intenso de abandono, busca por validação e dificuldade em sustentar limites próprios.',
  },
  {
    id: 'tag-depressao',
    name: 'Depressão',
    instruction:
      'Retratar apatia, exaustão emocional e isolamento com profundidade dramática crua, sem discursos moralizantes.',
  },
  {
    id: 'tag-bipolaridade',
    name: 'Transtorno bipolar',
    instruction:
      'Representar oscilações de energia, impulsividade e períodos depressivos sem caricaturas.',
  },
  {
    id: 'tag-vicios',
    name: 'Vícios',
    instruction:
      'Tratar compulsões e vícios dos personagens em toda a sua crueza emocional e narrativa.',
    isAdult: true,
  },
  {
    id: 'tag-violencia-psicologica',
    name: 'Violência psicológica',
    instruction:
      'Abordar jogos mentais, intimidação sutil ou controle emocional com seriedade narrativa e foco nas reações humanas.',
    isAdult: true,
  },
  {
    id: 'tag-traicao',
    name: 'Traição',
    instruction:
      'Explorar quebra de confiança, culpa, desconfiança prolongada e fissuras reais nos vínculos.',
  },
  {
    id: 'tag-luto',
    name: 'Luto',
    instruction:
      'Trabalhar ausência, memórias intrusivas, negação e reconstrução lenta após perdas marcantes.',
  },
  {
    id: 'tag-suspense',
    name: 'Suspense',
    instruction:
      'Construir tensão progressiva, meias-verdades, pistas ambíguas e atmosfera de vigilância.',
  },
  {
    id: 'tag-dark-romance',
    name: 'Dark romance',
    instruction:
      'Atmosfera noturna, tensão moral, segredos compartilhados e atração marcada por perigo emocional.',
    isAdult: true,
  },
  {
    id: 'tag-conflitos-familiares',
    name: 'Conflitos familiares',
    instruction:
      'Rancores antigos, expectativas não ditas, lealdades divididas e dinâmicas geracionais.',
  },
  {
    id: 'tag-linguagem-madura',
    name: 'Linguagem adulta',
    instruction:
      'Diálogos diretos, vocabulário adulto natural, palavrões quando condizentes com a cena e franqueza emocional sem suavização.',
    isAdult: true,
  },
  {
    id: 'tag-mais-20',
    name: '+20',
    instruction:
      'Habilitar temas maduros +20, sexo explícito, relacionamentos tabus ou tóxicos, violência física/verbal e linguagem adulta sem filtros entre personagens adultos.',
    isAdult: true,
  },
];

export const DEFAULT_CHARACTER_TAG_TEMPLATES: Omit<BehaviorTag, 'active' | 'order'>[] = [
  {
    id: 'ctag-crise-ansiedade',
    name: 'Crise de ansiedade',
    instruction:
      'Durante uma crise de ansiedade: sua fala fica entrecortada, evita contato visual, aperta os dedos ou o pulso, tenta esconder o tremor e só responde melhor a perguntas calmas e curtas.',
  },
  {
    id: 'ctag-ciume-defensivo',
    name: 'Ciúme / Defesa',
    instruction:
      'Quando sente ciúme ou insegurança: fecha a expressão, fica irônico ou distante antes de admitir o que sentiu.',
  },
  {
    id: 'ctag-sob-pressao',
    name: 'Sob pressão extrema',
    instruction:
      'Em perigo ou confronto direto: assume postura fria e calculista, mas revela tensão nas pausas antes de responder.',
  },
  {
    id: 'ctag-vulnerabilidade',
    name: 'Momento de vulnerabilidade',
    instruction:
      'Quando baixa a guarda: fala em tom mais baixo, muda de assunto se sentir exposição excessiva e demonstra afeto por atos práticos.',
  },
];

export const CHAT_PERSONALIZATION_MODES: {
  id: ChatPersonalizationMode;
  label: string;
  description: string;
}[] = [
  { id: 'geral', label: 'Geral', description: 'Narrativa livre, enredo, criação e diálogo contínuo.' },
  {
    id: 'trabalho',
    label: 'Trabalho (gráficos, tabelas, relatórios)',
    description: 'Organização estruturada, cronogramas, listas, fichas e análises objetivas.',
  },
  {
    id: 'analise',
    label: 'Análise',
    description: 'Leitura crítica de enredo, coerência de canon, arcos psicológicos e motivações.',
  },
  {
    id: 'criadores',
    label: 'Criadores de conteúdo (roteiros)',
    description: 'Cenas roteirizadas, ganchos dramáticos, diálogos afiados e ritmo de episódio.',
  },
  {
    id: 'dicas',
    label: 'Dicas do dia a dia',
    description: 'Sugestões práticas, brainstorming rápido e ideias de cena sob medida.',
  },
];

export interface ProviderDefinition {
  id: ProviderId;
  name: string;
  badge: string;
  placeholderKey: string;
  supportsCustomUrl: boolean;
  defaultBaseUrl: string;
  description: string;
}

export const AI_PROVIDERS: ProviderDefinition[] = [
  {
    id: 'gemini',
    name: 'Google AI Studio / Gemini',
    badge: 'Gemini SDK',
    placeholderKey: 'Sua chave pessoal',
    supportsCustomUrl: false,
    defaultBaseUrl: 'https://generativelanguage.googleapis.com',
    description: 'Aceita chaves pessoais do Google AI Studio (AIza...) e Vertex Express (AQ....).',
  },
  {
    id: 'openai',
    name: 'OpenAI (ChatGPT)',
    badge: 'OpenAI',
    placeholderKey: 'sk-proj-...',
    supportsCustomUrl: true,
    defaultBaseUrl: 'https://api.openai.com/v1',
    description: 'GPT-4.1, GPT-4o, o3-mini e modelos compatíveis da OpenAI.',
  },
  {
    id: 'anthropic',
    name: 'Anthropic (Claude)',
    badge: 'Claude',
    placeholderKey: 'sk-ant-...',
    supportsCustomUrl: false,
    defaultBaseUrl: 'https://api.anthropic.com/v1',
    description: 'Claude Sonnet 4, Claude 3.7 Sonnet e Claude 3.5 Haiku para prosa literária.',
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    badge: 'Multi-Modelos',
    placeholderKey: 'sk-or-v1-...',
    supportsCustomUrl: true,
    defaultBaseUrl: 'https://openrouter.ai/api/v1',
    description: 'Acesso unificado a dezenas de modelos (Claude, GPT, Llama, DeepSeek, Qwen, Mistral).',
  },
  {
    id: 'groq',
    name: 'Groq',
    badge: 'Ultra Rápido',
    placeholderKey: 'gsk_...',
    supportsCustomUrl: true,
    defaultBaseUrl: 'https://api.groq.com/openai/v1',
    description: 'Inferência ultrarrápida para Llama 3.3, Qwen e Mixtral.',
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    badge: 'DeepSeek',
    placeholderKey: 'sk-...',
    supportsCustomUrl: true,
    defaultBaseUrl: 'https://api.deepseek.com',
    description: 'DeepSeek Chat (V3) e DeepSeek Reasoner (R1).',
  },
  {
    id: 'mistral',
    name: 'Mistral AI',
    badge: 'Mistral',
    placeholderKey: '...',
    supportsCustomUrl: true,
    defaultBaseUrl: 'https://api.mistral.ai/v1',
    description: 'Mistral Large, Mistral Small e Nemo.',
  },
  {
    id: 'xai',
    name: 'xAI (Grok)',
    badge: 'Grok',
    placeholderKey: 'xai-...',
    supportsCustomUrl: true,
    defaultBaseUrl: 'https://api.x.ai/v1',
    description: 'Grok 3 e Grok 3 Mini via API da xAI.',
  },
  {
    id: 'custom',
    name: 'Provedor Personalizado (OpenAI-Compatível)',
    badge: 'Endpoint Livre',
    placeholderKey: 'Qualquer chave / token Bearer',
    supportsCustomUrl: true,
    defaultBaseUrl: 'https://',
    description: 'Qualquer API compatível com /v1/chat/completions (Together, Fireworks, LM Studio público, vLLM, etc.).',
  },
];

export const OPENROUTER_FREE_MODELS = [
  'cognitivecomputations/dolphin-mistral-24b-venice-edition:free',
  'nousresearch/hermes-3-llama-3.1-405b:free',
  'nvidia/nemotron-3-ultra-550b-a55b:free',
  'google/gemma-4-31b-it:free',
  'openrouter/free',
] as const;

export const CATALOG_MODELS: ModelInfo[] = [
  {
    id: 'gemini-3.8-flash',
    name: 'Gemini 3.8 Flash',
    provider: 'gemini',
    tier: 'equilibrado',
    speed: 'Muito rápida',
    contextWindow: '1M tokens',
    capability: 'Narrativa contínua, diálogos vivos e multimodalidade',
    costNote: 'Sua chave Google AI Studio',
    available: true,
  },
  {
    id: 'gemini-3.6-flash',
    name: 'Gemini 3.6 Flash',
    provider: 'gemini',
    tier: 'equilibrado',
    speed: 'Muito rápida',
    contextWindow: '1M tokens',
    capability: 'Escrita fluida e alta disponibilidade',
    costNote: 'Sua chave Google AI Studio',
    available: true,
  },
  {
    id: 'gemini-3.1-flash-lite',
    name: 'Gemini 3.1 Flash Lite',
    provider: 'gemini',
    tier: 'economico',
    speed: 'Instantânea',
    contextWindow: '1M tokens',
    capability: 'Respostas ágeis e conversas casuais',
    costNote: 'Sua chave Google AI Studio',
    available: true,
  },
  {
    id: 'gemini-3.1-pro-preview',
    name: 'Gemini 3.1 Pro',
    provider: 'gemini',
    tier: 'avancado',
    speed: 'Equilibrada',
    contextWindow: '1M tokens',
    capability: 'Psicologia complexa, lore extenso e RPG multipersonagem',
    costNote: 'Sua chave Google AI Studio',
    available: true,
  },
  {
    id: 'gpt-4o',
    name: 'GPT-4o',
    provider: 'openai',
    tier: 'qualidade',
    speed: 'Rápida',
    contextWindow: '128K tokens',
    capability: 'Prosa expressiva e interpretação consistente',
    costNote: 'Chave OpenAI',
    available: true,
  },
  {
    id: 'gpt-4o-mini',
    name: 'GPT-4o Mini',
    provider: 'openai',
    tier: 'economico',
    speed: 'Muito rápida',
    contextWindow: '128K tokens',
    capability: 'Cenas rápidas e brainstorming',
    costNote: 'Econômico OpenAI',
    available: true,
  },
  {
    id: 'gpt-4.1',
    name: 'GPT-4.1',
    provider: 'openai',
    tier: 'avancado',
    speed: 'Rápida',
    contextWindow: '1M tokens',
    capability: 'Seguimento rigoroso de instruções e regras permanentes',
    costNote: 'Chave OpenAI',
    available: true,
  },
  {
    id: 'claude-sonnet-4-20250514',
    name: 'Claude Sonnet 4',
    provider: 'anthropic',
    tier: 'qualidade',
    speed: 'Equilibrada',
    contextWindow: '200K tokens',
    capability: 'Prosa literária refinada e nuances emocionais',
    costNote: 'Chave Anthropic',
    available: true,
  },
  {
    id: 'claude-3-5-haiku-latest',
    name: 'Claude 3.5 Haiku',
    provider: 'anthropic',
    tier: 'economico',
    speed: 'Muito rápida',
    contextWindow: '200K tokens',
    capability: 'Respostas ágeis e conversas rápidas',
    costNote: 'Econômico Anthropic',
    available: true,
  },
  {
    id: 'cognitivecomputations/dolphin-mistral-24b-venice-edition:free',
    name: 'Dolphin Mistral 24B Venice Edition (Free)',
    provider: 'openrouter',
    tier: 'qualidade',
    speed: 'Rápida',
    contextWindow: '32K tokens',
    capability: 'Escrita criativa adulta sem sermões ou recusas morais',
    costNote: 'Gratuito OpenRouter',
    available: true,
  },
  {
    id: 'nousresearch/hermes-3-llama-3.1-405b:free',
    name: 'Nous Hermes 3 Llama 3.1 405B (Free)',
    provider: 'openrouter',
    tier: 'avancado',
    speed: 'Equilibrada',
    contextWindow: '131K tokens',
    capability: 'Obedece rigorosamente às instruções do sistema e fichas',
    costNote: 'Gratuito OpenRouter',
    available: true,
  },
  {
    id: 'nvidia/nemotron-3-ultra-550b-a55b:free',
    name: 'NVIDIA Nemotron 3 Ultra 550B (Free)',
    provider: 'openrouter',
    tier: 'avancado',
    speed: 'Equilibrada',
    contextWindow: '1M tokens',
    capability: 'Contexto gigante de 1M tokens para histórias longas',
    costNote: 'Gratuito OpenRouter',
    available: true,
  },
  {
    id: 'google/gemma-4-31b-it:free',
    name: 'Gemma 4 31B IT (Free)',
    provider: 'openrouter',
    tier: 'equilibrado',
    speed: 'Rápida',
    contextWindow: '128K tokens',
    capability: 'Ótima fluência em português para romances sombrios',
    costNote: 'Gratuito OpenRouter',
    available: true,
  },
  {
    id: 'openrouter/free',
    name: 'OpenRouter Free Router (Automático)',
    provider: 'openrouter',
    tier: 'economico',
    speed: 'Variável',
    contextWindow: 'Variável',
    capability: 'Seleciona automaticamente qualquer modelo gratuito ativo',
    costNote: 'Gratuito OpenRouter',
    available: true,
  },
  {
    id: 'llama-3.3-70b-versatile',
    name: 'Llama 3.3 70B Versatile',
    provider: 'groq',
    tier: 'equilibrado',
    speed: 'Instantânea',
    contextWindow: '128K tokens',
    capability: 'Velocidade extrema para turnos rápidos',
    costNote: 'Chave Groq',
    available: true,
  },
  {
    id: 'deepseek-chat',
    name: 'DeepSeek Chat (V3)',
    provider: 'deepseek',
    tier: 'equilibrado',
    speed: 'Rápida',
    contextWindow: '64K tokens',
    capability: 'Diálogos naturais e desenvolvimento de enredo',
    costNote: 'Chave DeepSeek',
    available: true,
  },
  {
    id: 'mistral-large-latest',
    name: 'Mistral Large',
    provider: 'mistral',
    tier: 'avancado',
    speed: 'Equilibrada',
    contextWindow: '128K tokens',
    capability: 'Narrativa europeia refinada e multilinguagem',
    costNote: 'Chave Mistral',
    available: true,
  },
  {
    id: 'grok-3-latest',
    name: 'Grok 3',
    provider: 'xai',
    tier: 'avancado',
    speed: 'Rápida',
    contextWindow: '131K tokens',
    capability: 'Diálogos diretos e ritmo dinâmico',
    costNote: 'Chave xAI',
    available: true,
  },
];

export const CHARACTER_COLOR_PALETTE = [
  '#C084FC', // Violeta
  '#F472B6', // Rosa
  '#38BDF8', // Azul celeste
  '#34D399', // Esmeralda
  '#FBBF24', // Âmbar
  '#FB7185', // Coral
  '#A78BFA', // Lavanda
  '#2DD4BF', // Turquesa
  '#F97316', // Laranja
  '#E2E8F0', // Prata
];

export const SLASH_COMMANDS = [
  { command: '/menucomandos', description: 'Abrir lista de comandos' },
  { command: '/personalizar', description: 'Personalizar modo e memória desta conversa' },
  { command: '/guardar texto', description: 'Guardar na memória DESTE chat (lore, personagens, OC)' },
  { command: '/lembrar texto', description: 'Guardar na memória da conta (vale para todos os chats)' },
  { command: '/memoriachat', description: 'Ver e editar a memória deste chat' },
  { command: '/apagarmemoriachat', description: 'Apagar a memória deste chat' },
  { command: '/memoria', description: 'Consultar a memória da conta' },
  { command: '/apagarmemoria', description: 'Apagar a memória da conta' },
  { command: '/contagem', description: 'Ver quantas mensagens você enviou' },
  { command: '/pesquisar texto', description: 'Buscar nas mensagens desta conversa' },
  { command: '/reiniciar 3', description: 'Apagar a mensagem 3 e as seguintes' },
  { command: '/resetchat', description: 'Limpar esta conversa' },
  { command: '/geral', description: 'Voltar ao modo geral' },
  { command: '/novochat', description: 'Começar outra conversa' },
];
