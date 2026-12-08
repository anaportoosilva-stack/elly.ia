import React from 'react';
import { BookOpen, Brain, Compass, Lock, MessageSquare, Sparkles, Tag, Users } from 'lucide-react';
import { AppTab } from '../types/elly';

interface TutorialViewProps {
  onNavigateTab: (tab: AppTab, storiesSubTab?: string) => void;
}

export const TutorialView: React.FC<TutorialViewProps> = ({ onNavigateTab }) => {
  const sections = [
    {
      icon: Sparkles,
      title: 'O que é a ELLY.ia',
      body: 'A ELLY.ia é sua parceira de escrita criativa e RPG narrativo multipersonagem: você traz o universo, os personagens, as tags comportamentais e as ideias; ela sustenta continuidade, memória e múltiplas vozes sem nunca tomar o controle da sua personagem.',
    },
    {
      icon: BookOpen,
      title: '1. Escolha como começar',
      body: 'Você tem cinco caminhos na aba Histórias e o estúdio Fale Comigo: Minhas histórias, Modelos de escrita, Cinema ELLY.ia, Conversas e História direta (cole um briefing completo e a primeira cena começa imediatamente).',
    },
    {
      icon: Users,
      title: '2. Crie personagens com cores e tags individuais',
      body: 'Cada personagem tem ficha psicológica completa, cor própria nos diálogos e tags editáveis exclusivas (ex: Crise de ansiedade — descreva exatamente como aquele personagem reage).',
    },
    {
      icon: Tag,
      title: '3. Tags editáveis gerais e por personagem',
      body: 'Tanto nas histórias quanto no Fale Comigo, você pode criar, editar por dentro, reordenar e pausar tags da história geral e tags individuais para cada personagem.',
    },
    {
      icon: MessageSquare,
      title: '4. Controle total em qualquer mensagem',
      body: 'Em qualquer ponto da conversa — seja a última mensagem ou uma mensagem antiga — você pode copiar, editar, reenviar, recarregar, gerar outra resposta (com troca entre variações), ouvir ou excluir.',
    },
    {
      icon: Brain,
      title: '5. Memória independente e comandos',
      body: 'Cada história possui memória isolada com acontecimentos, segredos, promessas e resumos automáticos. Use /guardar, /lembrar, /memoriachat, /personalizar e /menucomandos direto no chat.',
    },
    {
      icon: Lock,
      title: '6. Privacidade, provedores de IA e PWA',
      body: 'Todas as chaves API e provedores (Gemini, OpenAI, Anthropic, OpenRouter, Groq, DeepSeek, Mistral, xAI ou endpoints compatíveis) ficam criptografados no servidor. Instale o site na tela inicial do celular para usar sem barras do navegador.',
    },
  ];

  return (
    <div className="mx-auto max-w-4xl px-4 py-6 pb-24 lg:pb-10 space-y-6">
      <div>
        <h1 className="font-editorial text-3xl sm:text-4xl font-semibold text-[var(--elly-text)]">
          Tutorial
        </h1>
        <p className="mt-1 text-sm text-[var(--elly-muted)]">
          Um guia rápido da ELLY.ia para criação de histórias, personagens, tags editáveis, memória e privacidade.
        </p>
      </div>

      <div className="space-y-3">
        {sections.map((sec) => {
          const Icon = sec.icon;
          return (
            <div key={sec.title} className="elly-card rounded-2xl p-5 flex items-start gap-4">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-purple-600/15 text-purple-400 shrink-0">
                <Icon className="h-5 w-5" />
              </div>
              <div className="space-y-1">
                <h2 className="text-base font-semibold text-[var(--elly-text)]">{sec.title}</h2>
                <p className="text-xs sm:text-sm leading-relaxed text-[var(--elly-muted)]">
                  {sec.body}
                </p>
              </div>
            </div>
          );
        })}
      </div>

      <div className="elly-card rounded-2xl p-5 space-y-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-[var(--elly-text)]">
          <Compass className="h-4 w-4 text-purple-400" />
          Escrita livre e proteção do histórico
        </div>
        <p className="text-xs leading-relaxed text-[var(--elly-muted)]">
          Não há limite de escrita, tokens ou caracteres imposto pela ELLY.ia. Se alguma resposta falhar, sua mensagem, histórico e memória permanecem intactos para tentar novamente ou trocar de modelo.
        </p>
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <button
          type="button"
          onClick={() => onNavigateTab('historias', 'direta')}
          className="elly-btn-primary flex-1 min-h-[46px] rounded-xl px-5 py-2.5 text-sm font-semibold"
        >
          Começar pela História direta
        </button>
        <button
          type="button"
          onClick={() => onNavigateTab('historias', 'modelos')}
          className="flex-1 min-h-[46px] rounded-xl border border-[var(--elly-border)] bg-[var(--elly-surface)] px-5 py-2.5 text-sm font-medium text-[var(--elly-text)] hover:border-purple-500/50"
        >
          Ver modelos de escrita
        </button>
      </div>
    </div>
  );
};
