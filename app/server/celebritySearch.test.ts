import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchPublicFigureProfile, searchPublicFigures } from './celebritySearch';

test('searchPublicFigures merges PT and EN Wikipedia results without duplicates and skips disambiguation', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL) => {
    const url = String(input);
    if (url.includes('pt.wikipedia.org/w/api.php')) {
      return new Response(
        JSON.stringify({
          query: {
            search: [
              { title: 'Jungkook', pageid: 1, snippet: 'Cantor sul-coreano' },
              { title: 'Desambiguação Teste', pageid: 2, snippet: 'Página de desambiguação' },
            ],
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }
    if (url.includes('en.wikipedia.org/w/api.php')) {
      return new Response(
        JSON.stringify({
          query: {
            search: [
              { title: 'Jungkook', pageid: 10, snippet: 'South Korean singer' },
              { title: 'Jeon Jung-kook (other)', pageid: 11, snippet: 'Athlete' },
            ],
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }
    if (url.includes('/api/rest_v1/page/summary/Jungkook')) {
      const isPt = url.includes('pt.wikipedia.org');
      return new Response(
        JSON.stringify({
          title: 'Jungkook',
          description: isPt ? 'cantor sul-coreano' : 'South Korean singer',
          extract: 'Integrante do grupo BTS.',
          wikibase_item: 'Q21872509',
          content_urls: { desktop: { page: `https://${isPt ? 'pt' : 'en'}.wikipedia.org/wiki/Jungkook` } },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }
    if (url.includes('Desambigua')) {
      return new Response(
        JSON.stringify({
          title: 'Desambiguação Teste',
          description: 'página de desambiguação da Wikipédia',
          extract: 'Pode referir-se a...',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }
    return new Response(
      JSON.stringify({
        title: 'Jeon Jung-kook (other)',
        description: 'athlete',
        extract: 'Track and field athlete.',
        wikibase_item: 'Q999999',
        content_urls: { desktop: { page: 'https://en.wikipedia.org/wiki/Other' } },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  }) as typeof fetch;

  try {
    const hits = await searchPublicFigures('Jungkook');
    assert.equal(hits.length, 2);
    assert.equal(hits[0].title, 'Jungkook');
    assert.equal(hits[0].qid, 'Q21872509');
    assert.equal(hits.some((h) => h.title.includes('Desambiguação')), false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('fetchPublicFigureProfile extracts verified claims with source links and never fabricates missing fields', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL) => {
    const url = String(input);
    if (url.includes('pt.wikipedia.org/api/rest_v1/page/summary/')) {
      return new Response(
        JSON.stringify({
          title: 'Neymar',
          description: 'futebolista brasileiro',
          extract: 'Neymar da Silva Santos Júnior é um futebolista brasileiro. Atua como atacante.',
          wikibase_item: 'Q142794',
          thumbnail: { source: 'https://upload.wikimedia.org/neymar.jpg' },
          content_urls: { desktop: { page: 'https://pt.wikipedia.org/wiki/Neymar' } },
        }),
        { status: 200 },
      );
    }
    if (url.includes('ids=Q142794')) {
      return new Response(
        JSON.stringify({
          entities: {
            Q142794: {
              id: 'Q142794',
              labels: { pt: { value: 'Neymar' } },
              claims: {
                P31: [{ mainsnak: { datavalue: { type: 'wikibase-entityid', value: { id: 'Q5' } } } }],
                P1477: [{ mainsnak: { datavalue: { type: 'string', value: 'Neymar da Silva Santos Júnior' } } }],
                P569: [{ mainsnak: { datavalue: { type: 'time', value: { time: '+1992-02-05T00:00:00Z' } } } }],
                P19: [{ mainsnak: { datavalue: { type: 'wikibase-entityid', value: { id: 'Q189128' } } } }],
                P27: [{ mainsnak: { datavalue: { type: 'wikibase-entityid', value: { id: 'Q155' } } } }],
                P106: [{ mainsnak: { datavalue: { type: 'wikibase-entityid', value: { id: 'Q937857' } } } }],
                P1412: [{ mainsnak: { datavalue: { type: 'wikibase-entityid', value: { id: 'Q5146' } } } }],
              },
            },
          },
        }),
        { status: 200 },
      );
    }
    if (url.includes('wbgetentities') && url.includes('props=labels')) {
      return new Response(
        JSON.stringify({
          entities: {
            Q189128: { id: 'Q189128', labels: { pt: { value: 'Mogi das Cruzes' } } },
            Q155: { id: 'Q155', labels: { pt: { value: 'Brasil' } } },
            Q937857: { id: 'Q937857', labels: { pt: { value: 'futebolista' } } },
            Q5146: { id: 'Q5146', labels: { pt: { value: 'português' } } },
          },
        }),
        { status: 200 },
      );
    }
    return new Response(null, { status: 404 });
  }) as typeof fetch;

  try {
    const profile = await fetchPublicFigureProfile({ query: 'Neymar', title: 'Neymar', lang: 'pt' });
    assert.equal(profile.verificationStatus, 'verified');
    assert.equal(profile.fullName, 'Neymar da Silva Santos Júnior');
    assert.equal(profile.stageName, 'Neymar');
    assert.equal(profile.birthData, '05/02/1992');
    assert.match(profile.originCountryCity, /Mogi das Cruzes/);
    assert.match(profile.originCountryCity, /Brasil/);
    assert.match(profile.profession, /futebolista/);
    assert.ok(profile.sources.some((s: { url: string }) => s.url === 'https://pt.wikipedia.org/wiki/Neymar'));
    assert.ok(profile.sources.some((s: { url: string }) => s.url === 'https://www.wikidata.org/wiki/Q142794'));
    assert.ok(!Number.isNaN(Date.parse(profile.consultedAt)));
    assert.equal(profile.awards.length, 0);
    assert.ok(profile.unconfirmedNotes.some((n: string) => n.includes('Prêmios')));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('fetchPublicFigureProfile returns unconfirmed without inventing facts when no public record exists', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () => new Response(null, { status: 404 })) as typeof fetch;

  try {
    const profile = await fetchPublicFigureProfile({ query: 'PessoaInexistenteXYZ987' });
    assert.equal(profile.verificationStatus, 'unconfirmed');
    assert.match(profile.fullName, /Não confirmado/);
    assert.equal(profile.sources.length, 0);
    assert.ok(profile.unconfirmedNotes.length > 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('fetchPublicFigureProfile extracts group coworkers via P463 -> P527 with source links and nationality', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL) => {
    const url = String(input);
    if (url.includes('pt.wikipedia.org/api/rest_v1/page/summary/')) {
      return new Response(
        JSON.stringify({
          title: 'Jungkook',
          description: 'cantor sul-coreano',
          extract: 'Jungkook é integrante do grupo sul-coreano BTS.',
          wikibase_item: 'Q21872509',
          content_urls: { desktop: { page: 'https://pt.wikipedia.org/wiki/Jungkook' } },
        }),
        { status: 200 },
      );
    }
    if (url.includes('ids=Q21872509')) {
      return new Response(
        JSON.stringify({
          entities: {
            Q21872509: {
              id: 'Q21872509',
              labels: { pt: { value: 'Jungkook' } },
              claims: {
                P31: [{ mainsnak: { datavalue: { type: 'wikibase-entityid', value: { id: 'Q5' } } } }],
                P27: [{ mainsnak: { datavalue: { type: 'wikibase-entityid', value: { id: 'Q884' } } } }],
                P463: [{ mainsnak: { datavalue: { type: 'wikibase-entityid', value: { id: 'Q13580495' } } } }],
              },
            },
          },
        }),
        { status: 200 },
      );
    }
    if (url.includes('ids=Q13580495') && url.includes('props=claims')) {
      return new Response(
        JSON.stringify({
          entities: {
            Q13580495: {
              id: 'Q13580495',
              claims: {
                P527: [
                  { mainsnak: { datavalue: { type: 'wikibase-entityid', value: { id: 'Q21872509' } } } },
                  { mainsnak: { datavalue: { type: 'wikibase-entityid', value: { id: 'Q19946500' } } } },
                ],
              },
            },
          },
        }),
        { status: 200 },
      );
    }
    if (url.includes('wbgetentities') && url.includes('props=labels')) {
      return new Response(
        JSON.stringify({
          entities: {
            Q884: { id: 'Q884', labels: { pt: { value: 'Coreia do Sul' } } },
            Q13580495: {
              id: 'Q13580495',
              labels: { pt: { value: 'BTS' } },
              sitelinks: { ptwiki: { title: 'BTS' } },
            },
            Q19946500: {
              id: 'Q19946500',
              labels: { pt: { value: 'V' } },
              descriptions: { pt: { value: 'cantor sul-coreano' } },
              sitelinks: { ptwiki: { title: 'V (cantor)' } },
            },
          },
        }),
        { status: 200 },
      );
    }
    return new Response(null, { status: 404 });
  }) as typeof fetch;

  try {
    const profile = await fetchPublicFigureProfile({ query: 'Jungkook', title: 'Jungkook', lang: 'pt' });
    assert.equal(profile.nationality, 'Coreia do Sul');
    const coworker = profile.relatedPeople?.find((r) => r.name === 'V');
    assert.ok(coworker);
    assert.equal(coworker?.category, 'trabalho');
    assert.equal(coworker?.isPublicFigure, true);
    assert.equal(coworker?.confirmed, true);
    assert.match(coworker?.relation || '', /Colega de trabalho \(BTS\)/);
    assert.equal(coworker?.sourceUrl, 'https://www.wikidata.org/wiki/Q19946500');
    // Self must not appear as coworker
    assert.equal(profile.relatedPeople?.some((r) => r.qid === 'Q21872509'), false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
