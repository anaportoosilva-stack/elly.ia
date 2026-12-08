export type ProviderId =
  | 'gemini'
  | 'openai'
  | 'anthropic'
  | 'openrouter'
  | 'groq'
  | 'deepseek'
  | 'mistral'
  | 'xai'
  | 'custom';

export type StoryKind =
  | 'story'
  | 'rpg'
  | 'cinema'
  | 'conversa'
  | 'direta'
  | 'fale_comigo'
  | 'simplificada';

export type WritingMode =
  | 'Fanfic'
  | 'RPG'
  | 'COSMOS'
  | 'Batalha'
  | 'Comédia'
  | 'Realismo'
  | 'Romance'
  | 'Dark romance'
  | 'Drama'
  | 'Suspense'
  | 'Fantasia'
  | 'Terror'
  | 'História original'
  | 'Narrador'
  | 'Conteúdo maduro +20';

export type ResponseSize = 'curta' | 'media' | 'longa' | 'extensa';
export type Perspective = 'primeira' | 'terceira';
export type NarrativeIntensity = 1 | 2 | 3 | 4;
export type CreativeFreedom = 'padrao' | 'madura' | 'sombria' | 'realista' | 'intensa';
export type ChatPersonalizationMode =
  | 'geral'
  | 'trabalho'
  | 'analise'
  | 'criadores'
  | 'dicas';

export interface BehaviorTag {
  id: string;
  name: string;
  instruction: string;
  active: boolean;
  order: number;
  isAdult?: boolean;
}

export interface AttachmentItem {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  textContent?: string;
  dataUrl?: string;
}

export interface GeneralFileItem extends AttachmentItem {
  note?: string;
  defaultActive?: boolean;
  createdAt: number;
}

export type ReferenceUsageMode =
  | 'fictional_inspired'
  | 'professional_only'
  | 'alt_universe'
  | 'original_reference'
  | 'fictional_celebrity_no_real_name';

export interface PublicFigureSource {
  title: string;
  url: string;
  publisher: string;
}

export interface PublicFigureCandidate {
  id: string;
  title: string;
  description: string;
  extract: string;
  lang: 'pt' | 'en';
  url: string;
  thumbnail?: string;
  qid?: string;
}

export type PublicFactClassification =
  | 'fato confirmado'
  | 'estimativa pública'
  | 'declaração da própria pessoa'
  | 'informação não confirmada';

export interface RelatedPersonCandidate {
  name: string;
  relation: string;
  isPublicFigure: boolean;
  qid?: string;
  publicSummary?: string;
  category?: 'familia' | 'circulo_social' | 'trabalho';
  confirmed?: boolean;
  sourceTitle?: string;
  sourceUrl?: string;
  context?: string;
}

export interface PublicFigureProfile {
  query: string;
  qid?: string;
  fullName: string;
  stageName: string;
  birthData: string;
  originCountryCity: string;
  nationality?: string;
  profession: string;
  field: string;
  career: string;
  knownWorks: string[];
  groupOrOrganization: string;
  languages: string[];
  careerTraits: string;
  artisticStyle: string;
  awards: string[];
  curiosities: string[];
  imageUrl?: string;
  summary: string;
  sources: PublicFigureSource[];
  consultedAt: string;
  verificationStatus: 'verified' | 'partial' | 'unconfirmed';
  unconfirmedNotes: string[];
  // Expanded sections 2.1 - 2.17 (all optional for full backward compatibility)
  ageWithDate?: string;
  zodiacSign?: string;
  height?: string;
  weight?: string;
  bodyType?: string;
  appearanceDetails?: string;
  publicBehavior?: string;
  businesses?: string[];
  financialInfo?: string;
  family?: string[];
  socialCircle?: string[];
  relationshipsPublic?: string[];
  exPartners?: string[];
  controversies?: string[];
  difficultiesAndTraumas?: string[];
  addictionsAndRisks?: string[];
  sexualityPublic?: string;
  behavioralSummary?: string;
  unconfirmedRumors?: string[];
  relatedPeople?: RelatedPersonCandidate[];
}

export interface CharacterDeveloperFictionalInput {
  name: string;
  nickname: string;
  fictionalAge: string;
  pronouns: string;
  appearance: string;
  personality: string;
  lifeStory: string;
  past: string;
  fictionalFamily: string;
  relationships: string;
  goals: string;
  fears: string;
  secrets: string;
  abilities: string;
  weaknesses: string;
  likes: string;
  dislikes: string;
  quirks: string;
  speechStyle: string;
  behaviors: string;
  fictionalProfession: string;
  workAndCareer?: string;
  wealthAndAssets?: string;
  storyUniverse: string;
  narrativeRole: string;
  relationToUser: string;
  psychologicalConditions: string;
  romanceDramaConflictLevel: string;
  narrativeIntensity: string;
  storyTags: string;
  interpretationRules: string;
  exclusiveInstructions: string;
}

export type DossierOriginTag =
  | 'referência pública'
  | 'elemento fictício'
  | 'elemento narrativo'
  | 'não definido';

export interface DossierFieldEntry {
  key: string;
  label: string;
  value: string;
  origin: DossierOriginTag;
}

export type DossierSectionKey =
  | 'identidade'
  | 'aparencia'
  | 'personalidade'
  | 'historiaPassado'
  | 'comportamento'
  | 'comunicacao'
  | 'relacoes'
  | 'funcaoNarrativa'
  | 'regrasInterpretacao';

export type CharacterDossierSections = Record<DossierSectionKey, DossierFieldEntry[]>;

export interface CharacterReferenceMeta {
  usesRealName: boolean;
  usageMode: ReferenceUsageMode;
  publicProfile?: PublicFigureProfile;
  fictionalDraft?: CharacterDeveloperFictionalInput;
  dossier?: CharacterDossierSections;
  answeredQuestions?: Record<string, string>;
  createdAt: number;
}

export type CharacterNarrationMode = 'first_person' | 'third_person' | 'participant' | 'automatic';

export interface Character {
  id: string;
  name: string;
  avatar?: string;
  age: string;
  universe: string;
  category: 'OC' | 'Fandom';
  favorite: boolean;
  nickname: string;
  characteristics: string;
  personality: string;
  physicalDescription: string;
  behaviors: string;
  /** Diretrizes comportamentais detalhadas, preservadas por história/personagem. */
  modeOfActing?: string;
  /** Diretrizes de vestuário e continuidade visual do personagem. */
  modeOfDressing?: string;
  /** Rotina, compromissos e hábitos usados para continuidade temporal. */
  routineAndHabits?: string;
  history: string;
  abilities: string;
  limits: string;
  relationships: string;
  secrets: string;
  speechStyle: string;
  likes: string;
  dislikes: string;
  additionalInfo: string;
  relevantConditions: string;
  vicesAndHabits: string;
  objectivesAndMotivations: string;
  workAndCareer?: string;
  wealthAndAssets?: string;
  customPrompt: string;
  exclusiveInstructions: string;
  color: string;
  tags: BehaviorTag[];
  attachments: AttachmentItem[];
  controlMode?: 'ai' | 'user';
  narrativeRole?: 'user' | 'main' | 'secondary';
  narratorPriority?: number;
  narrationMode?: CharacterNarrationMode;
  narrationGuidelines?: string;
  knownInformation?: string;
  unknownInformation?: string;
  undiscoveredInformation?: string;
  unknownSecrets?: string;
  communicationRestrictions?: string;
  referenceMeta?: CharacterReferenceMeta;
  // Secondary story-only character fields
  isSecondary?: boolean;
  storyRole?: string;
  relationToMains?: string;
  archived?: boolean;
  savedInGlobalLibrary?: boolean;
  version?: number;
  updatedAt: number;
}

export interface MessageEditRevision {
  content: string;
  editedAt: number;
}

export interface Message {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  variations?: string[];
  activeVariationIndex?: number;
  editHistory?: MessageEditRevision[];
  pinned?: boolean;
  attachments?: AttachmentItem[];
  mentionedCharacterIds?: string[];
  modeTag?: string;
  createdAt: number;
  updatedAt?: number;
}

export type GoldenRuleClassification =
  | 'obrigatoria'
  | 'prioritaria'
  | 'flexivel'
  | 'temporaria'
  | 'desativada';

export interface GoldenRuleVersion {
  text: string;
  classification: GoldenRuleClassification;
  editedAt: number;
}

export interface GoldenRuleItem {
  id: string;
  scope: 'chat' | 'story';
  text: string;
  classification: GoldenRuleClassification;
  active: boolean;
  order: number;
  exampleTag?: string;
  characterIds?: string[];
  history?: GoldenRuleVersion[];
  createdAt: number;
  updatedAt: number;
}

export interface MemoryItem {
  id: string;
  category:
    | 'acontecimento'
    | 'relacao'
    | 'segredo'
    | 'conflito'
    | 'promessa'
    | 'emocional'
    | 'decisao'
    | 'geral';
  content: string;
  createdAt: number;
}

export type LocationCategory =
  | 'residencia'
  | 'ambiente_interno'
  | 'empresa'
  | 'boate'
  | 'restaurante_bar'
  | 'hotel_resort'
  | 'hospital_clinica'
  | 'estudio_trabalho'
  | 'escola_universidade'
  | 'cidade_regiao'
  | 'outro';

export type LocationLinkRelation =
  | 'morador'
  | 'funcionario'
  | 'frequentador'
  | 'visitante'
  | 'proprietario'
  | 'seguranca'
  | 'personalizado';

export type LocationLinkPermanence = 'permanente' | 'temporario' | 'ocasional';

export interface LocationCharacterLink {
  id: string;
  characterId: string;
  relationType: LocationLinkRelation;
  relationLabel?: string;
  permanence: LocationLinkPermanence;
  period?: string;
  accessibleEnvironmentIds: string[];
  notes: string;
  restrictions: string;
}

export interface LocationCharacterKnowledge {
  id: string;
  characterId: string;
  knowsExists: boolean;
  hasVisited: boolean;
  knownEnvironmentIds: string[];
  knowsAccessPaths: boolean;
  hasAuthorization: boolean;
  livesOrWorksThere: boolean;
  knownSecretIds: string[];
  neverHeardOf: boolean;
  notes: string;
}

export interface StoryLocation {
  id: string;
  parentLocationId?: string;
  name: string;
  category: LocationCategory;
  address?: string;
  description: string;
  architecture?: string;
  dimensions?: string;
  decoration?: string;
  lighting?: string;
  temperature?: string;
  sounds?: string;
  smells?: string;
  entries?: string;
  exits?: string;
  connectedLocationIds: string[];
  links: LocationCharacterLink[];
  knowledge: LocationCharacterKnowledge[];
  history?: string;
  importantEvents?: string[];
  secrets?: string;
  additionalNotes?: string;
  referenceImages?: AttachmentItem[];
  archived: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface SceneCharacterLocation {
  characterId: string;
  locationId?: string;
  environmentId?: string;
  presence: 'presente' | 'ausente' | 'incerto';
  canHearCharacterIds?: string[];
  canSeeCharacterIds?: string[];
  note?: string;
  updatedAt: number;
}

export interface LocationSuggestion {
  id: string;
  name: string;
  category?: LocationCategory;
  extractedDescription: string;
  sourceMessageId?: string;
  status: 'pendente' | 'aceita' | 'rejeitada';
  createdAt: number;
}

export interface Story {
  id: string;
  kind: StoryKind;
  title: string;
  universe: string;
  folder: string;
  synopsis: string;
  writingMode: WritingMode;
  /** Modos combinados; writingMode permanece como modo principal para compatibilidade. */
  writingModes?: WritingMode[];
  canonSystem: string;
  startingPoint: string;
  generalStoryConnections?: string;
  userCharacter: string;
  permanentInstructions: string;
  essentialRules: string;
  responseSize: ResponseSize;
  perspective: Perspective;
  narrativeStyle: string;
  intensity: NarrativeIntensity;
  creativeFreedom: CreativeFreedom;
  isAdult20: boolean;
  contentWarnings: string;
  provider: ProviderId;
  model: string;
  useDefaultKey: boolean;
  creativity: number;
  maxTokensLimit?: number;
  detailLevel: 'conciso' | 'equilibrado' | 'profundo';
  narratorColor: string;
  thoughtColor?: string;
  tags: BehaviorTag[];
  characters: Character[];
  memories: MemoryItem[];
  generalFiles?: AttachmentItem[];
  chatGoldenRules?: GoldenRuleItem[];
  storyGoldenRules?: GoldenRuleItem[];
  /** IDs removidos explicitamente para que um snapshot antigo não os ressuscite. */
  deletedChatGoldenRuleIds?: string[];
  deletedStoryGoldenRuleIds?: string[];
  branchedFromStoryId?: string;
  messages: Message[];
  chatMode: ChatPersonalizationMode;
  chatCustomInstruction: string;
  chatAmigo: boolean;
  cinemaContent?: string;
  cinemaChunkSize?: 'curto' | 'medio' | 'longo';
  conversaStyle?: 'casual' | 'rpg_turnos';
  simplifiedConfig?: SimplifiedStoryConfig;
  archived: boolean;
  favorite: boolean;
  version?: number;
  narrativeCustomization?: NarrativeCustomization;
  locations?: StoryLocation[];
  locationSuggestions?: LocationSuggestion[];
  scenePanel?: ScenePanelState;
  sceneSuggestion?: SceneSuggestion;
  createdAt: number;
  updatedAt: number;
}

export interface SceneSuggestion {
  text: string;
  characterIds: string[];
  createdAt: number;
  usedAt?: number;
}

export type NarrativeMemoryDimension = 'geral' | 'personagem' | 'conhecimento' | 'emocional';
export type NarrativeMemoryImportance = 'baixa' | 'media' | 'alta' | 'critica';
export type NarrativeFactStatus = 'confirmada' | 'inferida' | 'pendente';

export type KnowledgePolarity = 'sabe' | 'nao_sabe' | 'segredo';

export type NarrativeMemoryCategory =
  | 'permanente'
  | 'acontecimento_importante'
  | 'emocional'
  | 'segredo_conhecimento'
  | 'promessa'
  | 'conflito_trauma'
  | 'mudanca_relacao'
  | 'recente'
  | 'temporaria_cena';

export type EpistemicKnowledgeState =
  | 'presenciou'
  | 'ouviu'
  | 'descobriu'
  | 'suspeita'
  | 'acredita_incorretamente'
  | 'desconhece';

export interface NarrativeMemoryItem {
  id: string;
  storyId: string;
  branchId?: string;
  dimension: NarrativeMemoryDimension;
  memoryCategory?: NarrativeMemoryCategory;
  characterName?: string;
  characterId?: string;
  characterIds?: string[];
  targetCharacterName?: string;
  targetCharacterId?: string;
  witnesses?: string[];
  witnessCharacterIds?: string[];
  excludedCharacters?: string[];
  excludedCharacterIds?: string[];
  knowledgePolarity?: KnowledgePolarity;
  knowledgeState?: EpistemicKnowledgeState;
  unresolved?: boolean;
  emotionalImpact?: number;
  importance: NarrativeMemoryImportance;
  status: NarrativeFactStatus;
  pinned: boolean;
  inStoryDate?: string;
  sourceMessageId?: string;
  content: string;
  tags?: string[];
  contradictions?: string[];
  version?: number;
  createdAt: number;
  updatedAt: number;
}

export interface NarrativeMemoryVersion {
  id: string;
  memoryId: string;
  version: number;
  content: string;
  dimension: NarrativeMemoryDimension;
  status: NarrativeFactStatus;
  createdAt: number;
}

export type CharacterEvolutionDimension =
  | 'confianca'
  | 'ciume'
  | 'desejo'
  | 'raiva'
  | 'afeto'
  | 'medo'
  | 'postura'
  | 'vinculo_emocional'
  | 'relacao'
  | 'segredo'
  | 'emocional'
  | 'comportamento'
  | 'conhecimento';

export type CharacterEvolutionChangeSource =
  | 'manual'
  | 'ai'
  | 'manual_correction'
  | 'migration';

export interface CharacterEvolutionHistoryEntry {
  id: string;
  evolutionId: string;
  previousValue?: number;
  newValue?: number;
  previousState?: string;
  newState: string;
  triggerReason?: string;
  triggerEvent?: string;
  sceneReference?: string;
  inStoryDate?: string;
  messageId?: string;
  source: CharacterEvolutionChangeSource;
  status: NarrativeFactStatus;
  createdAt: number;
}

export interface CharacterEvolutionEntry {
  id: string;
  storyId: string;
  branchId?: string;
  characterId?: string;
  characterName: string;
  targetCharacterName?: string;
  messageId?: string;
  dimension: CharacterEvolutionDimension;
  aspectLabel?: string;
  previousState?: string;
  newState: string;
  triggerReason?: string;
  triggerEvent?: string;
  sceneReference?: string;
  trustScore?: number;
  status: NarrativeFactStatus;
  inStoryDate?: string;
  createdAt: number;
  updatedAt?: number;
  history?: CharacterEvolutionHistoryEntry[];
}

export interface ErrorRecoveryEntry {
  id: string;
  storyId?: string;
  scope: string;
  errorMessage: string;
  status: 'open' | 'resolved';
  retryCount: number;
  createdAt: number;
  resolvedAt?: number;
}

export interface SceneCharacterStatus {
  name: string;
  role?: string;
  present: boolean;
  location?: string;
  lastAction?: string;
  emotionalState?: string;
  statusTag?: NarrativeFactStatus;
}

export interface ScenePanelState {
  location: string;
  locationId?: string;
  environmentId?: string;
  inStoryDate?: string;
  inStoryTime?: string;
  climate?: string;
  currentSceneSummary: string;
  previousScenes: string[];
  presentCharacters: string[];
  absentCharacters: string[];
  characterStatuses: SceneCharacterStatus[];
  characterLocations?: SceneCharacterLocation[];
  movementHistory?: Array<{
    characterId: string;
    fromLocationId?: string;
    toLocationId?: string;
    reason: string;
    createdAt: number;
  }>;
  activeRelationships: string[];
  pendingEvents: string[];
  confirmedFields: Record<string, NarrativeFactStatus>;
  narratorMode?: 'auto' | 'manual';
  manualNarratorName?: string;
  lockNarratorForScene?: boolean;
  activeNarratorName?: string;
  activeInterlocutorName?: string;
  sceneMode?: 'starting_point' | 'evolving';
  appliedAtMessageCount?: number;
  isPinned?: boolean;
  updatedAt: number;
}

export interface NarrativeCustomization {
  dialogueRatio: 'baixo' | 'equilibrado' | 'alto';
  environmentDetail: 'objetivo' | 'equilibrado' | 'imersivo';
  psychologicalDepth: 'leve' | 'media' | 'profunda';
  narrativePace: 'lento' | 'equilibrado' | 'dinamico';
  narratorParticipation: 'minima' | 'equilibrada' | 'presente';
  activeCharacterLimit: number;
  emotionalIntensity: 1 | 2 | 3 | 4;
  rpgMode?: boolean;
  hierarchicalViewpoints?: boolean;
  speakerFormatting?: boolean;
}

export interface StoryVersionEntry {
  id: string;
  storyId: string;
  version: number;
  label: string;
  title: string;
  messageCount: number;
  createdAt: number;
}

export interface CharacterVersionEntry {
  id: string;
  characterId: string;
  version: number;
  label: string;
  name: string;
  createdAt: number;
}

export interface DeletedMessageEntry {
  id: string;
  storyId: string;
  storyTitle: string;
  messageId: string;
  messageIndex: number;
  role: 'user' | 'assistant' | 'system';
  content: string;
  deletedAt: number;
}

export type TrashItemKind =
  | 'story'
  | 'character'
  | 'message'
  | 'narrative_memory'
  | 'global_memory'
  | 'general_file';

export interface TrashBundle {
  stories: Array<{
    id: string;
    title: string;
    kind: StoryKind;
    messageCount: number;
    deletedAt: number;
  }>;
  characters: Array<{
    id: string;
    name: string;
    universe: string;
    deletedAt: number;
  }>;
  messages: DeletedMessageEntry[];
  narrativeMemories?: Array<{
    id: string;
    storyId: string;
    storyTitle: string;
    dimension: NarrativeMemoryDimension;
    characterName?: string;
    content: string;
    deletedAt: number;
  }>;
  globalMemories?: Array<{
    id: string;
    content: string;
    deletedAt: number;
  }>;
  generalFiles?: Array<{
    id: string;
    name: string;
    mimeType?: string;
    deletedAt: number;
  }>;
}

export interface BackupEntry {
  id: string;
  kind: string;
  fileName: string;
  verified: boolean;
  sizeBytes: number;
  createdAt: number;
}

export interface BranchComparisonItem {
  id: string;
  title: string;
  branchedFromStoryId?: string;
  messageCount: number;
  activeCharacters: string[];
  memoryCount: number;
  evolutionCount: number;
  sceneSummary: string;
  sharedMessagesCount: number;
  divergentTurns: number;
  updatedAt: number;
}

export interface BranchDiffReport {
  base: BranchComparisonItem;
  target: BranchComparisonItem;
  onlyInTargetMemories: string[];
  onlyInBaseMemories: string[];
  evolutionDifferences: string[];
  sceneLocationDiff: { base: string; target: string };
}

export type SimplifiedProvenance =
  | 'Extraída do PDF'
  | 'Extraída do prompt'
  | 'Informada diretamente pelo usuário'
  | 'Inferida pela IA'
  | 'Ainda não definida';

export interface SimplifiedCharacterTagDetail {
  id: string;
  name: string;
  description: string;
  characterName: string;
  howActs: string;
  whatThinksFeels: string;
  howSpeaks: string;
  howOthersReact: string;
  whatToAvoid: string;
  whenToApply: string;
  specificAiRules: string;
  active: boolean;
  order: number;
  provenance?: SimplifiedProvenance;
}

export interface SimplifiedGeneralTag {
  id: string;
  name: string;
  instruction: string;
  active: boolean;
  order: number;
  isAdult?: boolean;
  provenance?: SimplifiedProvenance;
}

export interface SimplifiedCharacterSheet {
  id: string;
  color: string;
  controlMode: 'ai' | 'user';
  nome: string;
  apelido: string;
  idade: string;
  pronomes: string;
  aparenciaFisica: string;
  personalidade: string;
  historiaPassado: string;
  familia: string;
  profissao: string;
  trabalhoCarreira?: string;
  riquezaPatrimonio?: string;
  caracteristicasPsicologicas: string;
  habitos: string;
  manias: string;
  gostos: string;
  aversoes: string;
  medos: string;
  desejos: string;
  objetivos: string;
  segredos: string;
  habilidades: string;
  fraquezas: string;
  formaDeFalar: string;
  tomDeVoz: string;
  comportamento: string;
  relacoesComDemais: string;
  conflitos: string;
  papelNaHistoria: string;
  regrasEspecificasInterpretacao: string;
  instrucoesExclusivas: string;
  tagsIndividuais: SimplifiedCharacterTagDetail[];
  provenance?: Record<string, SimplifiedProvenance>;
}

export interface SimplifiedMomentoAtual {
  ondeCadaUmEsta: string;
  oQueCadaUmFaz: string;
  acabouDeAcontecer: string;
  aconteceuAntes: string;
  relacaoNesteMomento: string;
  conflitosAtivos: string;
  personagensPresentes: string;
  oQueCadaSabe: string;
  oQueCadaDesconhece: string;
  segredosNaoRevelados: string;
  climaEmocional: string;
  objetivosImediatos: string;
  acaoInicial: string;
}

export interface SimplifiedStoryConfig {
  version: number;
  approvedAt?: number;
  pastedPrompt: string;
  additionalPrompt: string;
  sourceFiles: AttachmentItem[];
  historiaGeral: {
    titulo: string;
    sinopse: string;
    tom: string;
    estiloNarrativo: string;
    intensidade: NarrativeIntensity;
    temasPrincipais: string;
    provenance?: SimplifiedProvenance;
  };
  universoAmbientacao: {
    universo: string;
    ambientacao: string;
    epoca: string;
    localInicial: string;
    regrasUniverso: string;
    provenance?: SimplifiedProvenance;
  };
  personagemControladaUsuario: {
    characterId: string;
    characterName: string;
    note: string;
    provenance?: SimplifiedProvenance;
  };
  personagens: SimplifiedCharacterSheet[];
  relacoesEntrePersonagens: string;
  tagsGerais: SimplifiedGeneralTag[];
  historiaAnterior: string;
  momentoAtual: SimplifiedMomentoAtual;
  memoriaInicial: {
    acontecimentosImportantes: string;
    relacoes: string;
    promessas: string;
    segredos: string;
    conflitos: string;
    regrasUniverso: string;
    caracteristicas: string;
    fatosIncontraditorios: string;
    infosOcultas: string;
  };
  regrasNarrativa: {
    regrasObrigatorias: string;
    regrasPrioritarias: string;
    regrasGerais: string;
  };
  temasSensiveis: {
    isAdult20: boolean;
    avisosConteudo: string;
    mostrarAvisos: boolean;
    intensidade: NarrativeIntensity;
    notasSeguranca: string;
  };
  arquivosUtilizados: Array<{
    id: string;
    name: string;
    type: string;
    size: number;
    extractedChars: number;
  }>;
  informacoesConfirmacao: Array<{
    id: string;
    section: string;
    question: string;
    suggestedValue?: string;
    provenance: SimplifiedProvenance;
    resolved?: boolean;
  }>;
}

export type GlobalSearchEntityType =
  | 'all'
  | 'character'
  | 'story'
  | 'message'
  | 'personality'
  | 'memory'
  | 'event'
  | 'scene';

export interface GlobalSearchResult {
  id: string;
  entityType: Exclude<GlobalSearchEntityType, 'all'>;
  title: string;
  subtitle: string;
  snippet: string;
  storyId?: string;
  storyTitle?: string;
  storyArchived?: boolean;
  messageId?: string;
  messageIndex?: number;
  characterId?: string;
  statusTag?: NarrativeFactStatus;
  charactersInvolved?: string[];
  inStoryDate?: string;
  updatedAt: number;
  score: number;
}

export interface GlobalSearchResponse {
  query: string;
  results: GlobalSearchResult[];
  total: number;
  hasMore: boolean;
}

export interface ModelInfo {
  id: string;
  name: string;
  provider: ProviderId;
  tier: 'economico' | 'equilibrado' | 'avancado' | 'qualidade';
  speed: string;
  contextWindow: string;
  capability: string;
  costNote: string;
  available: boolean;
}

export interface ProviderKeySummary {
  id: string;
  provider: ProviderId;
  label: string;
  maskedKey: string;
  baseUrl?: string;
  priority?: number;
  isActive?: boolean;
  hasKey: boolean;
  updatedAt: number;
  failureCount?: number;
  cooldownUntil?: number;
  lastError?: string;
  lastUsedAt?: number;
}

export interface UserProfile {
  callName: string;
  avatarUrl?: string;
  defaultResponseSize: ResponseSize;
  defaultMode: WritingMode;
  preferredPerspective: Perspective;
  narrativeStyle: string;
  generalPreferences: string;
  usagePurpose?: string;
  chatTone?: string;
  chatFormality?: string;
  aiPersonality?: string;
  theme: 'celestial-dark' | 'light';
  userMsgSize: 'pequeno' | 'medio' | 'grande' | 'muito-grande';
  aiMsgSize: 'pequeno' | 'medio' | 'grande' | 'muito-grande';
  menuSize: 'pequeno' | 'medio' | 'grande' | 'muito-grande';
  titleSize: 'pequeno' | 'medio' | 'grande' | 'muito-grande';
  lineSpacing: 'compacto' | 'normal' | 'amplo' | 'muito-amplo';
  compactInterface: boolean;
  reduceMotion: boolean;
  defaultProvider: ProviderId;
  defaultModel: string;
  useDefaultGeminiKey: boolean;
  ageVerified20: boolean;
  allowAdult20Content: boolean;
}

export interface UserAccount {
  id: string;
  email: string;
  name: string;
  profile: UserProfile;
}

export type AppTab = 'inicio' | 'historias' | 'personagens' | 'fale' | 'tutorial' | 'perfil';
