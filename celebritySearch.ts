import {
  PublicFigureCandidate,
  PublicFigureProfile,
  PublicFigureSource,
  RelatedPersonCandidate,
} from '../src/types/elly';

const USER_AGENT = 'ELLYiaStudio/1.0 (https://elly.ia; literary-character-reference)';

interface WikiSearchHit {
  title: string;
  snippet?: string;
  pageid: number;
}

interface WikiSummaryResp {
  title?: string;
  displaytitle?: string;
  description?: string;
  extract?: string;
  wikibase_item?: string;
  thumbnail?: { source?: string };
  content_urls?: { desktop?: { page?: string }; mobile?: { page?: string } };
}

interface WikidataClaim {
  mainsnak?: {
    datavalue?: {
      type?: string;
      value?: unknown;
    };
  };
}

interface WikidataEntity {
  id: string;
  labels?: Record<string, { value: string }>;
  descriptions?: Record<string, { value: string }>;
  sitelinks?: Record<string, { title: string }>;
  claims?: Record<string, WikidataClaim[]>;
}

function stripHtmlTags(raw: string): string {
  return raw
    .replace(/<[^>]+>/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&#039;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function formatWikidataTime(rawTime: string): string {
  // Format like +1997-09-01T00:00:00Z
  const match = rawTime.match(/^[+-]?(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return rawTime;
  const [, year, month, day] = match;
  if (month === '00' || day === '00') return year;
  return `${day}/${month}/${year}`;
}

function getZodiacSignPt(day: number, month: number): string {
  if ((month === 3 && day >= 21) || (month === 4 && day <= 19)) return 'Áries';
  if ((month === 4 && day >= 20) || (month === 5 && day <= 20)) return 'Touro';
  if ((month === 5 && day >= 21) || (month === 6 && day <= 20)) return 'Gêmeos';
  if ((month === 6 && day >= 21) || (month === 7 && day <= 22)) return 'Câncer';
  if ((month === 7 && day >= 23) || (month === 8 && day <= 22)) return 'Leão';
  if ((month === 8 && day >= 23) || (month === 9 && day <= 22)) return 'Virgem';
  if ((month === 9 && day >= 23) || (month === 10 && day <= 22)) return 'Libra';
  if ((month === 10 && day >= 23) || (month === 11 && day <= 21)) return 'Escorpião';
  if ((month === 11 && day >= 22) || (month === 12 && day <= 21)) return 'Sagitário';
  if ((month === 12 && day >= 22) || (month === 1 && day <= 19)) return 'Capricórnio';
  if ((month === 1 && day >= 20) || (month === 2 && day <= 18)) return 'Aquário';
  return 'Peixes';
}

function computeAgeAndZodiacFromRawTime(
  rawTime: string | undefined,
  consultedAtIso: string,
): { ageWithDate?: string; zodiacSign?: string } {
  if (!rawTime) return {};
  const match = rawTime.match(/^[+-]?(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return {};
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!year || month < 1 || month > 12 || day < 1 || day > 31) {
    return {};
  }
  const now = new Date(consultedAtIso);
  const consultDay = String(now.getDate()).padStart(2, '0');
  const consultMonth = String(now.getMonth() + 1).padStart(2, '0');
  const consultYear = now.getFullYear();

  let age = consultYear - year;
  const currentMonth = now.getMonth() + 1;
  const currentDay = now.getDate();
  if (currentMonth < month || (currentMonth === month && currentDay < day)) {
    age -= 1;
  }
  if (age < 0 || age > 130) return {};

  return {
    ageWithDate: `${age} anos (consultado em ${consultDay}/${consultMonth}/${consultYear})`,
    zodiacSign: getZodiacSignPt(day, month),
  };
}

function extractRawTimes(entity: WikidataEntity | undefined, propId: string): string[] {
  const claims = entity?.claims?.[propId] || [];
  const times: string[] = [];
  for (const claim of claims) {
    const dv = claim.mainsnak?.datavalue;
    if (dv?.type === 'time' && dv.value && typeof dv.value === 'object') {
      const time = (dv.value as { time?: string }).time;
      if (time) times.push(time);
    }
  }
  return times;
}

function extractHeightFromClaims(entity: WikidataEntity | undefined): string | undefined {
  const claims = entity?.claims?.P2048 || [];
  for (const claim of claims) {
    const dv = claim.mainsnak?.datavalue;
    if (dv?.type === 'quantity' && dv.value && typeof dv.value === 'object') {
      const qVal = dv.value as { amount?: string; unit?: string };
      const num = Number((qVal.amount || '').replace(/^\+/, ''));
      if (!Number.isFinite(num) || num <= 0) continue;
      const unit = qVal.unit || '';
      if (unit.endsWith('Q11573') || (num > 1 && num < 2.6)) {
        return `${num.toFixed(2).replace('.', ',')} m (fonte pública: Wikidata)`;
      }
      if (unit.endsWith('Q174728') || (num >= 100 && num <= 250)) {
        return `${(num / 100).toFixed(2).replace('.', ',')} m (${Math.round(num)} cm · fonte pública: Wikidata)`;
      }
    }
  }
  return undefined;
}

function extractClaimStrings(entity: WikidataEntity | undefined, propId: string): string[] {
  const claims = entity?.claims?.[propId] || [];
  const results: string[] = [];
  for (const claim of claims) {
    const dv = claim.mainsnak?.datavalue;
    if (!dv) continue;
    if (dv.type === 'string' && typeof dv.value === 'string') {
      results.push(dv.value.trim());
    } else if (dv.type === 'monolingualtext' && dv.value && typeof dv.value === 'object') {
      const text = (dv.value as { text?: string }).text;
      if (text) results.push(text.trim());
    } else if (dv.type === 'time' && dv.value && typeof dv.value === 'object') {
      const time = (dv.value as { time?: string }).time;
      if (time) results.push(formatWikidataTime(time));
    }
  }
  return Array.from(new Set(results)).filter(Boolean);
}

function extractClaimEntityIds(entity: WikidataEntity | undefined, propId: string): string[] {
  const claims = entity?.claims?.[propId] || [];
  const ids: string[] = [];
  for (const claim of claims) {
    const dv = claim.mainsnak?.datavalue;
    if (dv?.type === 'wikibase-entityid' && dv.value && typeof dv.value === 'object') {
      const id = (dv.value as { id?: string }).id;
      if (id && id.startsWith('Q')) ids.push(id);
    }
  }
  return Array.from(new Set(ids));
}

async function fetchJsonSafe<T>(url: string, timeoutMs = 8000): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, {
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    if (!resp.ok) return null;
    return (await resp.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function searchWikipediaLang(
  query: string,
  lang: 'pt' | 'en',
): Promise<PublicFigureCandidate[]> {
  const clean = query.trim();
  if (!clean) return [];

  const searchUrl =
    `https://${lang}.wikipedia.org/w/api.php?` +
    new URLSearchParams({
      action: 'query',
      list: 'search',
      srsearch: clean,
      srlimit: '5',
      format: 'json',
      origin: '*',
    }).toString();

  const data = await fetchJsonSafe<{ query?: { search?: WikiSearchHit[] } }>(searchUrl);
  const hits = data?.query?.search || [];
  if (hits.length === 0) return [];

  const topHits = hits.slice(0, 4);
  const summaries = await Promise.all(
    topHits.map((hit) =>
      fetchJsonSafe<WikiSummaryResp>(
        `https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(hit.title)}`,
        5500,
      ),
    ),
  );

  const candidates: PublicFigureCandidate[] = [];
  for (let i = 0; i < topHits.length; i++) {
    const hit = topHits[i];
    const sum = summaries[i];
    const desc = (sum?.description || '').trim();
    const extract = (sum?.extract || stripHtmlTags(hit.snippet || '')).trim();
    const title = (sum?.title || hit.title).trim();
    const url =
      sum?.content_urls?.desktop?.page ||
      `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(title.replace(/\s+/g, '_'))}`;

    // Skip disambiguation pages unless nothing else matched
    if (desc.toLowerCase().includes('disambiguation') || desc.toLowerCase().includes('desambiguação')) {
      continue;
    }

    candidates.push({
      id: `${lang}:${sum?.wikibase_item || hit.pageid}`,
      title,
      description: desc || (lang === 'pt' ? 'Artigo público em português' : 'Public Wikipedia article'),
      extract,
      lang,
      url,
      thumbnail: sum?.thumbnail?.source,
      qid: sum?.wikibase_item,
    });
  }
  return candidates;
}

export async function searchPublicFigures(rawQuery: string): Promise<PublicFigureCandidate[]> {
  const clean = rawQuery.trim();
  if (!clean) return [];

  const [ptResults, enResults] = await Promise.all([
    searchWikipediaLang(clean, 'pt'),
    searchWikipediaLang(clean, 'en'),
  ]);

  const merged: PublicFigureCandidate[] = [];
  const seenQids = new Set<string>();
  const seenTitles = new Set<string>();

  for (const item of [...ptResults, ...enResults]) {
    if (item.qid && seenQids.has(item.qid)) continue;
    const normTitle = item.title.toLowerCase();
    if (seenTitles.has(normTitle)) continue;
    if (item.qid) seenQids.add(item.qid);
    seenTitles.add(normTitle);
    merged.push(item);
  }

  return merged.slice(0, 8);
}

interface ResolvedEntityMeta {
  label: string;
  description?: string;
  hasPublicWiki: boolean;
}

async function resolveEntityMeta(ids: string[]): Promise<Map<string, ResolvedEntityMeta>> {
  const map = new Map<string, ResolvedEntityMeta>();
  if (ids.length === 0) return map;

  const uniqueIds = Array.from(new Set(ids));
  for (let i = 0; i < uniqueIds.length; i += 45) {
    const chunk = uniqueIds.slice(i, i + 45);
    const url =
      'https://www.wikidata.org/w/api.php?' +
      new URLSearchParams({
        action: 'wbgetentities',
        ids: chunk.join('|'),
        props: 'labels|descriptions|sitelinks',
        languages: 'pt|en',
        format: 'json',
        origin: '*',
      }).toString();

    const data = await fetchJsonSafe<{ entities?: Record<string, WikidataEntity> }>(url, 7000);
    const entities = data?.entities || {};
    for (const [id, ent] of Object.entries(entities)) {
      const label = ent.labels?.pt?.value || ent.labels?.en?.value;
      const description = ent.descriptions?.pt?.value || ent.descriptions?.en?.value;
      const sitelinks = ent.sitelinks || {};
      const hasPublicWiki = Boolean(sitelinks.ptwiki || sitelinks.enwiki || Object.keys(sitelinks).length >= 2);
      if (label) {
        map.set(id, { label, description, hasPublicWiki });
      }
    }
  }
  return map;
}

export async function fetchPublicFigureProfile(params: {
  query: string;
  title?: string;
  lang?: 'pt' | 'en';
  qid?: string;
}): Promise<PublicFigureProfile> {
  const consultedAt = new Date().toISOString();
  const cleanTitle = (params.title || params.query || '').trim();
  const preferredLang: 'pt' | 'en' = params.lang === 'en' ? 'en' : 'pt';

  let ptSummary = await fetchJsonSafe<WikiSummaryResp>(
    `https://pt.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(cleanTitle)}`,
    6500,
  );
  let enSummary =
    preferredLang === 'en' || !ptSummary?.extract
      ? await fetchJsonSafe<WikiSummaryResp>(
          `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(cleanTitle)}`,
          6500,
        )
      : null;

  // If neither direct summary hit, run search first and take top result
  if (!ptSummary?.extract && !enSummary?.extract) {
    const searchHits = await searchPublicFigures(cleanTitle);
    if (searchHits.length > 0) {
      const best = searchHits[0];
      const fetched = await fetchJsonSafe<WikiSummaryResp>(
        `https://${best.lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(best.title)}`,
        6500,
      );
      if (best.lang === 'pt') ptSummary = fetched;
      else enSummary = fetched;
    }
  }

  const primarySummary =
    (preferredLang === 'pt' ? ptSummary : enSummary) || ptSummary || enSummary;
  const qid = params.qid || primarySummary?.wikibase_item;

  let wikidataEntity: WikidataEntity | undefined;
  let entityMetaMap = new Map<string, ResolvedEntityMeta>();
  const groupCoworkers: Array<{ qid: string; groupQid: string }> = [];

  if (qid) {
    const wdUrl =
      'https://www.wikidata.org/w/api.php?' +
      new URLSearchParams({
        action: 'wbgetentities',
        ids: qid,
        props: 'labels|descriptions|claims',
        languages: 'pt|en',
        format: 'json',
        origin: '*',
      }).toString();
    const wdData = await fetchJsonSafe<{ entities?: Record<string, WikidataEntity> }>(wdUrl, 7000);
    wikidataEntity = wdData?.entities?.[qid];

    if (wikidataEntity) {
      const groupIds = Array.from(
        new Set([
          ...extractClaimEntityIds(wikidataEntity, 'P463'), // member of
          ...extractClaimEntityIds(wikidataEntity, 'P54'), // sports team
        ]),
      ).slice(0, 4);

      if (groupIds.length > 0) {
        const groupUrl =
          'https://www.wikidata.org/w/api.php?' +
          new URLSearchParams({
            action: 'wbgetentities',
            ids: groupIds.join('|'),
            props: 'claims',
            languages: 'pt|en',
            format: 'json',
            origin: '*',
          }).toString();
        const groupData = await fetchJsonSafe<{ entities?: Record<string, WikidataEntity> }>(
          groupUrl,
          6500,
        );
        for (const gId of groupIds) {
          const gEnt = groupData?.entities?.[gId];
          if (!gEnt) continue;
          const memberIds = extractClaimEntityIds(gEnt, 'P527').slice(0, 10);
          for (const mId of memberIds) {
            if (mId !== qid) {
              groupCoworkers.push({ qid: mId, groupQid: gId });
            }
          }
        }
      }

      const referencedIds = [
        ...extractClaimEntityIds(wikidataEntity, 'P19'), // birthplace
        ...extractClaimEntityIds(wikidataEntity, 'P27'), // citizenship
        ...extractClaimEntityIds(wikidataEntity, 'P106'), // occupation
        ...extractClaimEntityIds(wikidataEntity, 'P463'), // member of
        ...extractClaimEntityIds(wikidataEntity, 'P361'), // part of
        ...extractClaimEntityIds(wikidataEntity, 'P54'), // sports team
        ...extractClaimEntityIds(wikidataEntity, 'P136'), // genre
        ...extractClaimEntityIds(wikidataEntity, 'P800'), // notable work
        ...extractClaimEntityIds(wikidataEntity, 'P166'), // award received
        ...extractClaimEntityIds(wikidataEntity, 'P1412'), // languages spoken
        ...extractClaimEntityIds(wikidataEntity, 'P103'), // native language
        ...extractClaimEntityIds(wikidataEntity, 'P91'), // sexual orientation (only if publicly documented)
        ...extractClaimEntityIds(wikidataEntity, 'P22'), // father
        ...extractClaimEntityIds(wikidataEntity, 'P25'), // mother
        ...extractClaimEntityIds(wikidataEntity, 'P3373'), // sibling
        ...extractClaimEntityIds(wikidataEntity, 'P40'), // child
        ...extractClaimEntityIds(wikidataEntity, 'P26'), // spouse
        ...extractClaimEntityIds(wikidataEntity, 'P451'), // unmarried partner
        ...extractClaimEntityIds(wikidataEntity, 'P1327'), // partner in business or sport
        ...extractClaimEntityIds(wikidataEntity, 'P108'), // employer / company
        ...extractClaimEntityIds(wikidataEntity, 'P1830'), // owner of
        ...extractClaimEntityIds(wikidataEntity, 'P793'), // significant event
        ...groupCoworkers.map((gc) => gc.qid),
      ];
      entityMetaMap = await resolveEntityMeta(referencedIds);
    }
  }

  // Verify human entity (Wikidata P31 === Q5 when present) to prevent non-person false positives
  const instanceIds = extractClaimEntityIds(wikidataEntity, 'P31');
  const isVerifiedHuman = instanceIds.length === 0 || instanceIds.includes('Q5');

  const resolveList = (propId: string, limit = 8): string[] => {
    const ids = extractClaimEntityIds(wikidataEntity, propId);
    return ids
      .map((id) => entityMetaMap.get(id)?.label)
      .filter((x): x is string => Boolean(x))
      .slice(0, limit);
  };

  const sources: PublicFigureSource[] = [];
  if (ptSummary?.content_urls?.desktop?.page) {
    sources.push({
      title: `Wikipédia (PT): ${ptSummary.title || cleanTitle}`,
      url: ptSummary.content_urls.desktop.page,
      publisher: 'Wikipédia em Português',
    });
  }
  if (enSummary?.content_urls?.desktop?.page) {
    sources.push({
      title: `Wikipedia (EN): ${enSummary.title || cleanTitle}`,
      url: enSummary.content_urls.desktop.page,
      publisher: 'Wikipedia',
    });
  }
  if (qid && wikidataEntity) {
    sources.push({
      title: `Wikidata: ${wikidataEntity.labels?.pt?.value || wikidataEntity.labels?.en?.value || qid}`,
      url: `https://www.wikidata.org/wiki/${qid}`,
      publisher: 'Wikidata (Dados Estruturados Abertos)',
    });
  }

  if (!primarySummary && !wikidataEntity) {
    return {
      query: params.query,
      fullName: 'Não confirmado em fontes públicas consultadas',
      stageName: params.query.trim() || 'Não confirmado',
      birthData: 'Não confirmado em fontes públicas consultadas',
      ageWithDate: 'Não confirmado',
      zodiacSign: 'Não confirmado',
      height: 'Não divulgado publicamente',
      weight: 'Não divulgado publicamente',
      bodyType: 'Não divulgado publicamente',
      appearanceDetails: 'Não divulgado publicamente em fontes estruturadas.',
      publicBehavior: 'Não há registro suficiente em fontes abertas consultadas.',
      businesses: [],
      financialInfo: 'Não divulgado publicamente',
      family: [],
      socialCircle: [],
      relationshipsPublic: [],
      exPartners: [],
      controversies: [],
      difficultiesAndTraumas: [],
      addictionsAndRisks: [],
      sexualityPublic: 'Não divulgado publicamente',
      behavioralSummary:
        'Não há informação confiável suficiente nas fontes consultadas. Os traços usados na história serão elementos fictícios definidos por você.',
      unconfirmedRumors: [],
      relatedPeople: [],
      originCountryCity: 'Não confirmado em fontes públicas consultadas',
      nationality: 'Não confirmado em fontes públicas consultadas',
      profession: 'Não confirmado em fontes públicas consultadas',
      field: 'Não confirmado em fontes públicas consultadas',
      career: 'Não foram encontradas informações suficientes em fontes abertas confiáveis para esta busca.',
      knownWorks: [],
      groupOrOrganization: 'Não confirmado',
      languages: [],
      careerTraits: 'Não confirmado em fontes públicas consultadas',
      artisticStyle: 'Não confirmado em fontes públicas consultadas',
      awards: [],
      curiosities: [],
      summary:
        'Nenhuma fonte pública verificável retornou dados suficientes para este nome. Para evitar invenções sobre uma pessoa real, a ELLY.ia não preencheu fatos não confirmados.',
      sources: [],
      consultedAt,
      verificationStatus: 'unconfirmed',
      unconfirmedNotes: [
        'Os dados não foram confirmados nas fontes abertas consultadas (Wikipédia / Wikidata).',
        'Você pode buscar pelo nome completo ou usar os campos fictícios abaixo para criar livremente.',
      ],
    };
  }

  const birthNames = [
    ...extractClaimStrings(wikidataEntity, 'P1477'),
    ...extractClaimStrings(wikidataEntity, 'P1559'),
  ];
  const stageName =
    primarySummary?.title ||
    wikidataEntity?.labels?.pt?.value ||
    wikidataEntity?.labels?.en?.value ||
    cleanTitle;
  const fullName = birthNames[0] || stageName;

  const rawBirthTimes = extractRawTimes(wikidataEntity, 'P569');
  const birthDates = extractClaimStrings(wikidataEntity, 'P569');
  const { ageWithDate, zodiacSign } = computeAgeAndZodiacFromRawTime(rawBirthTimes[0], consultedAt);
  const height = extractHeightFromClaims(wikidataEntity) || 'Não divulgado publicamente';

  const birthPlaces = resolveList('P19', 3);
  const countries = resolveList('P27', 3);
  const occupations = resolveList('P106', 6);
  const groups = Array.from(
    new Set([
      ...resolveList('P463', 5),
      ...resolveList('P361', 3),
      ...resolveList('P54', 5),
    ]),
  );
  const businesses = Array.from(
    new Set([...resolveList('P108', 5), ...resolveList('P1830', 5)]),
  );
  const genres = resolveList('P136', 5);
  const notableWorks = resolveList('P800', 8);
  const awards = resolveList('P166', 8);
  const languages = Array.from(
    new Set([...resolveList('P1412', 5), ...resolveList('P103', 3)]),
  );

  // Publicly documented family & relationships from Wikidata claims only
  const fathers = resolveList('P22', 2);
  const mothers = resolveList('P25', 2);
  const siblings = resolveList('P3373', 4);
  const children = resolveList('P40', 4);
  const spouses = resolveList('P26', 3);
  const partners = resolveList('P451', 3);
  const businessPartners = resolveList('P1327', 4);
  const sexualOrientation = resolveList('P91', 2);
  const significantEvents = resolveList('P793', 4);

  const family: string[] = [
    ...fathers.map((n) => `Pai: ${n}`),
    ...mothers.map((n) => `Mãe: ${n}`),
    ...siblings.map((n) => `Irmão/Irmã: ${n}`),
    ...children.map((n) => `Filho(a): ${n}`),
  ];

  const relationshipsPublic: string[] = [
    ...spouses.map((n) => `Cônjuge publicamente registrado(a): ${n}`),
    ...partners.map((n) => `Parceiro(a) publicamente registrado(a): ${n}`),
  ];

  const relatedPeopleMap = new Map<string, RelatedPersonCandidate>();
  const addRelated = (
    propId: string,
    relationLabel: string,
    category: RelatedPersonCandidate['category'],
    contextText: string,
  ) => {
    for (const relQid of extractClaimEntityIds(wikidataEntity, propId)) {
      const meta = entityMetaMap.get(relQid);
      if (!meta || relatedPeopleMap.has(relQid)) continue;
      relatedPeopleMap.set(relQid, {
        name: meta.label,
        relation: relationLabel,
        isPublicFigure: meta.hasPublicWiki,
        qid: relQid,
        publicSummary: meta.description,
        category,
        confirmed: true,
        sourceTitle: 'Wikidata (Dados Estruturados Abertos)',
        sourceUrl: `https://www.wikidata.org/wiki/${relQid}`,
        context: contextText,
      });
    }
  };
  addRelated('P22', 'Pai', 'familia', 'Vínculo familiar registrado em fonte estruturada aberta');
  addRelated('P25', 'Mãe', 'familia', 'Vínculo familiar registrado em fonte estruturada aberta');
  addRelated('P3373', 'Irmão / Irmã', 'familia', 'Vínculo familiar registrado em fonte estruturada aberta');
  addRelated('P40', 'Filho(a)', 'familia', 'Vínculo familiar registrado em fonte estruturada aberta');
  addRelated('P26', 'Cônjuge', 'familia', 'Cônjuge registrado em fonte estruturada aberta');
  addRelated('P451', 'Parceiro(a)', 'familia', 'Parceiro(a) registrado em fonte estruturada aberta');
  addRelated('P1327', 'Parceiro(a) profissional', 'trabalho', 'Parceria profissional documentada');

  const coworkerEntries: string[] = [];
  for (const gc of groupCoworkers) {
    const memberMeta = entityMetaMap.get(gc.qid);
    const groupLabel = entityMetaMap.get(gc.groupQid)?.label || 'Grupo / equipe pública';
    if (!memberMeta) continue;
    coworkerEntries.push(`Colega em ${groupLabel}: ${memberMeta.label}`);
    if (!relatedPeopleMap.has(gc.qid)) {
      relatedPeopleMap.set(gc.qid, {
        name: memberMeta.label,
        relation: `Colega de trabalho (${groupLabel})`,
        isPublicFigure: memberMeta.hasPublicWiki,
        qid: gc.qid,
        publicSummary: memberMeta.description,
        category: 'trabalho',
        confirmed: true,
        sourceTitle: `Wikidata · Integrante de ${groupLabel}`,
        sourceUrl: `https://www.wikidata.org/wiki/${gc.qid}`,
        context: `Atuação pública conjunta em ${groupLabel}`,
      });
    }
  }

  const summaryExtract = (primarySummary?.extract || '').trim();
  const descriptionText =
    primarySummary?.description ||
    wikidataEntity?.descriptions?.pt?.value ||
    wikidataEntity?.descriptions?.en?.value ||
    '';

  const unconfirmedNotes: string[] = [];
  if (!isVerifiedHuman) {
    unconfirmedNotes.push(
      'Este verbete não está marcado como biografia individual humana no Wikidata — confirme se corresponde à pessoa pública desejada.',
    );
  }
  if (birthDates.length === 0) unconfirmedNotes.push('Data de nascimento não confirmada nas fontes consultadas.');
  if (awards.length === 0) unconfirmedNotes.push('Prêmios específicos não listados nos metadados estruturados.');
  unconfirmedNotes.push(
    'Peso, patrimônio privado, traumas íntimos, vícios e rumores não divulgados voluntariamente permanecem como "Não divulgado publicamente" sem inferências.',
  );

  const curiosities: string[] = [];
  if (summaryExtract) {
    const sentences = summaryExtract.split(/(?<=[.!?])\s+/).filter(Boolean);
    if (sentences.length > 1) {
      curiosities.push(...sentences.slice(1, 3));
    }
  }

  const originCountryCity = [birthPlaces.join(', '), countries.join(', ')]
    .filter(Boolean)
    .join(' · ') || 'Não confirmado em fontes públicas consultadas';
  const nationality = countries.join(', ') || 'Não confirmado em fontes públicas consultadas';

  const combinedSocialCircle = Array.from(
    new Set([
      ...groups.map((g) => `Grupo/equipe público: ${g}`),
      ...businessPartners.map((p) => `Parceiro(a) profissional: ${p}`),
      ...coworkerEntries.slice(0, 8),
    ]),
  );

  return {
    query: params.query,
    qid,
    fullName,
    stageName,
    birthData: birthDates[0] || 'Não confirmado em fontes públicas consultadas',
    ageWithDate: ageWithDate || 'Não confirmado (data completa indisponível)',
    zodiacSign: zodiacSign || 'Não confirmado (data completa indisponível)',
    height,
    weight: 'Não divulgado publicamente',
    bodyType: 'Não divulgado publicamente',
    appearanceDetails: primarySummary?.thumbnail?.source
      ? 'Imagem de referência pública disponível na Wikipédia; traços pessoais detalhados ou marcas corporais devem ser definidos apenas na ficção quando não houver fonte explícita.'
      : 'Não divulgado publicamente',
    publicBehavior: descriptionText
      ? `Imagem pública associada a: ${descriptionText}. A imagem pública não representa necessariamente a personalidade privada.`
      : 'Segundo registro público consultado; comportamento privado não é inferido.',
    businesses,
    financialInfo: 'Não divulgado publicamente nas fontes abertas consultadas (sem estimativa sem fonte datada).',
    family,
    socialCircle: combinedSocialCircle,
    relationshipsPublic,
    exPartners: [],
    controversies: significantEvents.length > 0 ? significantEvents.map((ev) => `Registro público: ${ev}`) : [],
    difficultiesAndTraumas: [],
    addictionsAndRisks: [],
    sexualityPublic:
      sexualOrientation.length > 0
        ? `Declaração/registro público: ${sexualOrientation.join(', ')}`
        : 'Não divulgado publicamente',
    behavioralSummary: summaryExtract
      ? `Comportamento observado publicamente vinculado à atuação profissional (${occupations.slice(0, 3).join(', ') || 'figura pública'}). Reações íntimas em casa ou situações privadas não confirmadas pertencem ao campo fictício.`
      : 'Não há informação confiável suficiente; defina comportamentos na ficção.',
    unconfirmedRumors: [],
    relatedPeople: Array.from(relatedPeopleMap.values()),
    originCountryCity,
    nationality,
    profession: occupations.join(', ') || descriptionText || 'Não confirmado em fontes públicas consultadas',
    field: genres.join(', ') || occupations.slice(0, 2).join(', ') || descriptionText || 'Não confirmado',
    career: summaryExtract || descriptionText || 'Resumo público não disponível.',
    knownWorks: notableWorks,
    groupOrOrganization: groups.join(', ') || 'Não confirmado / carreira solo',
    languages,
    careerTraits: descriptionText || occupations.join(', ') || 'Conforme registro público consultado.',
    artisticStyle: genres.join(', ') || 'Não especificado nos metadados estruturados.',
    awards,
    curiosities,
    imageUrl: primarySummary?.thumbnail?.source,
    summary: summaryExtract || descriptionText,
    sources,
    consultedAt,
    verificationStatus: sources.length > 0 && summaryExtract ? 'verified' : 'partial',
    unconfirmedNotes,
  };
}
