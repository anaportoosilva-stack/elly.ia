import React, { useMemo } from 'react';
import { Character } from '../types/elly';
import { parseNarrativeSegments, parseSpeakerLines } from '../utils/promptBuilder';

interface MessageRendererProps {
  isUser: boolean;
  text: string;
  characters: Character[];
  narratorColor: string;
  thoughtColor: string;
  narratorName?: string;
  className?: string;
}

/** Remove marcações que nunca devem aparecer visualmente no chat. */
export function cleanMessageText(value: string, removeQuotes = true): string {
  let clean = String(value || '').replace(/\*/g, '');
  if (removeQuotes) clean = clean.replace(/["“”]/g, '');
  return clean.replace(/^\s*[—–-]\s*/, '').trim();
}

type TurnPart = { action?: string; speech?: string; fallback?: string };
type RenderBlock =
  | { kind: 'pov'; text: string }
  | { kind: 'text'; text: string }
  | { kind: 'thought'; text: string }
  | { kind: 'turn'; color: string; name: string; part: TurnPart };

function findCharacter(name: string, characters: Character[]): Character | undefined {
  const lower = name.trim().toLocaleLowerCase();
  return characters.find(
    (character) =>
      character.name.toLocaleLowerCase() === lower ||
      Boolean(character.nickname && character.nickname.toLocaleLowerCase() === lower),
  );
}

function safeColor(value: string, fallback: string): string {
  return /^#[0-9a-f]{6}$/i.test(value.trim()) ? value.trim() : fallback;
}

function parseTurnPart(content: string): TurnPart {
  const action = content.match(/\[ACTION\]([\s\S]*?)\[\/ACTION\]/i)?.[1];
  const speech = content.match(/\[SPEECH\]([\s\S]*?)\[\/SPEECH\]/i)?.[1];
  if (action !== undefined || speech !== undefined) return { action, speech };
  return { fallback: content };
}

function addPlainStructuredPart(blocks: RenderBlock[], raw: string) {
  const text = raw.trim();
  if (!text) return;
  const thoughtPattern = /\[THOUGHT\]([\s\S]*?)\[\/THOUGHT\]/gi;
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = thoughtPattern.exec(text)) !== null) {
    const before = text.slice(last, match.index).trim();
    if (before) blocks.push({ kind: 'text', text: before });
    if (match[1].trim()) blocks.push({ kind: 'thought', text: match[1] });
    last = match.index + match[0].length;
  }
  const after = text.slice(last).trim();
  if (after) blocks.push({ kind: 'text', text: after });
}

/** Parses the strict structural output and falls back to the legacy Name: speech — action format. */
export function parseMessageBlocks(
  content: string,
  characters: Pick<Character, 'name' | 'nickname' | 'color'>[],
  narratorColor: string,
): RenderBlock[] {
  const input = String(content || '');
  const blocks: RenderBlock[] = [];
  const structural = /\[POV\][\s\S]*?\[\/POV\]|\[TURN:[^\]|]+\|[^\]]+\][\s\S]*?\[\/TURN\]|\[THOUGHT\][\s\S]*?\[\/THOUGHT\]/gi;
  let last = 0;
  let match: RegExpExecArray | null;
  let foundStructural = false;
  while ((match = structural.exec(input)) !== null) {
    foundStructural = true;
    addPlainStructuredPart(blocks, input.slice(last, match.index));
    const token = match[0];
    const pov = token.match(/^\[POV\]([\s\S]*?)\[\/POV\]$/i);
    const turn = token.match(/^\[TURN:([^|\]]+)\|([^\]]+)\]([\s\S]*?)\[\/TURN\]$/i);
    const thought = token.match(/^\[THOUGHT\]([\s\S]*?)\[\/THOUGHT\]$/i);
    if (pov) {
      blocks.push({ kind: 'pov', text: pov[1] });
    } else if (turn) {
      const requestedColor = safeColor(turn[1], narratorColor);
      const requestedName = cleanMessageText(turn[2]);
      const character = findCharacter(requestedName, characters as Character[]);
      blocks.push({
        kind: 'turn',
        name: character?.name || requestedName,
        color: character?.color || requestedColor,
        part: parseTurnPart(turn[3]),
      });
    } else if (thought) {
      blocks.push({ kind: 'thought', text: thought[1] });
    }
    last = match.index + token.length;
  }
  if (foundStructural) {
    addPlainStructuredPart(blocks, input.slice(last));
    return blocks;
  }

  // Legacy fallback: convert "Nome: fala — ação" into the same visual blocks.
  const legacyLines = parseSpeakerLines(input, characters, narratorColor);
  for (const line of legacyLines) {
    const pov = line.text.match(/^\s*POV\s*[—–:-]\s*(.+)$/i);
    if (pov) {
      blocks.push({ kind: 'pov', text: pov[1] });
      continue;
    }
    if (!line.speakerName) {
      addPlainStructuredPart(blocks, line.text);
      continue;
    }
    const split = line.text.match(/^([\s\S]*?)\s+[—–]\s+([\s\S]+)$/);
    blocks.push({
      kind: 'turn',
      name: line.speakerName,
      color: line.color || narratorColor,
      part: split
        ? { speech: split[1], action: split[2] }
        : { speech: line.text },
    });
  }
  return blocks;
}

function PlainText({ text }: { text: string }) {
  const clean = cleanMessageText(text);
  if (!clean) return null;
  return <p className="whitespace-pre-wrap leading-relaxed text-[#E4E4E7]">{clean}</p>;
}

function Thought({ text, color }: { text: string; color: string }) {
  const clean = cleanMessageText(text);
  if (!clean) return null;
  return <p className="whitespace-pre-wrap leading-relaxed italic text-zinc-300" style={{ color }}>{clean}</p>;
}

function Turn({ name, color, part, thoughtColor }: { name: string; color: string; part: TurnPart; thoughtColor: string }) {
  const fallback = part.fallback || '';
  const fallbackSplit = fallback.match(/^([\s\S]*?)\s+[—–]\s+([\s\S]+)$/);
  const action = part.action ?? fallbackSplit?.[2];
  const speech = part.speech ?? (fallbackSplit ? fallbackSplit[1] : fallback);
  return (
    <section className="space-y-1.5" aria-label={`Fala de ${name}`}>
      <div className="font-bold" style={{ color }}>{cleanMessageText(name)}</div>
      <div className="space-y-1 border-l-2 pl-3" style={{ borderColor: color }}>
        {action && <p className="whitespace-pre-wrap italic leading-relaxed" style={{ color: '#71717A' }}>{cleanMessageText(action)}</p>}
        {speech && <p className="whitespace-pre-wrap not-italic leading-relaxed text-zinc-100">{cleanMessageText(speech)}</p>}
      </div>
    </section>
  );
}

export const MessageRenderer: React.FC<MessageRendererProps> = ({
  isUser,
  text,
  characters,
  narratorColor,
  thoughtColor,
  narratorName,
  className = '',
}) => {
  const blocks = useMemo(
    () => (!isUser ? parseMessageBlocks(text, characters, narratorColor) : []),
    [isUser, text, characters, narratorColor],
  );

  if (isUser) {
    return (
      <div className={className}>
        {String(text || '').split('\n').map((rawLine, index) => (
          <p key={index} className="whitespace-pre-wrap text-[#E4E4E7]">
            {parseNarrativeSegments(rawLine).map((segment, segmentIndex) => {
              const clean = cleanMessageText(segment.text);
              if (segment.kind === 'thought') return <em key={segmentIndex} className="italic" style={{ color: thoughtColor }}>{clean}</em>;
              if (segment.kind === 'action') return <em key={segmentIndex} className="italic" style={{ color: '#71717A' }}>{clean}</em>;
              return <span key={segmentIndex}>{clean}</span>;
            })}
          </p>
        ))}
      </div>
    );
  }

  return (
    <div className={`space-y-3 ${className}`}>
      {narratorName && !blocks.some((block) => block.kind === 'pov') && (
        <div className="text-xs font-medium uppercase tracking-wide text-zinc-400">NARRANDO: {cleanMessageText(narratorName)}</div>
      )}
      {blocks.map((block, index) => {
        if (block.kind === 'pov') return <div key={index} className="text-xs font-medium uppercase tracking-wide text-zinc-400">NARRANDO: {cleanMessageText(block.text)}</div>;
        if (block.kind === 'thought') return <Thought key={index} text={block.text} color={thoughtColor} />;
        if (block.kind === 'turn') return <Turn key={index} {...block} thoughtColor={thoughtColor} />;
        return <PlainText key={index} text={block.text} />;
      })}
    </div>
  );
};

MessageRenderer.displayName = 'MessageRenderer';
