import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, View } from 'react-native';
import type { Source, Browse } from '@nyora/engine';
import { engine } from './engine';
import { store } from './device';
import { filterSources, fromSource, type Title } from './reading';
import type { Open } from './navigation';
import {
  Button,
  Cover,
  Field,
  Loading,
  Problem,
  Row,
  Screen,
  Tile,
  Words,
  failure,
  s,
  useColors,
} from './ui';

export function useLoad<T>(key: string, job: () => Promise<T>) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ key: string; attempt: number; data?: T; error?: string }>();
  useEffect(() => {
    let current = true;
    Promise.resolve()
      .then(job)
      .then(
        (data) => {
          if (current) setResult({ key, attempt, data });
        },
        (e) => {
          if (current) setResult({ key, attempt, error: failure(e) });
        },
      );
    return () => {
      current = false;
    };
  }, [key, attempt]);
  return {
    ...(result?.key === key && result.attempt === attempt ? result : {}),
    retry: () => setAttempt((n) => n + 1),
  };
}
export function Sources({ open }: { open: Open }) {
  const result = useLoad('catalogue', engine.catalogue),
    [query, setQuery] = useState(''),
    [showLanguages, setShowLanguages] = useState(false);
  const prefs = store.preferences,
    all = result.data?.entries ?? [];
  const sources = filterSources(all, { ...prefs, query });
  const languages = [...new Set(all.map((source) => source.lang))].filter(Boolean).sort();
  return (
    <FlatList
      data={sources}
      keyExtractor={(item) => item.id}
      contentContainerStyle={s.page}
      keyboardShouldPersistTaps="handled"
      ListHeaderComponent={
        <View style={{ gap: 13 }}>
          <Words kind="title">Sources</Words>
          <Field value={query} change={setQuery} placeholder="Find a source" id="source-query" />
          <View style={s.wrap}>
            <Button
              label={prefs.lang ? prefs.lang.toUpperCase() : 'All languages'}
              onPress={() => setShowLanguages((v) => !v)}
            />
            <Button
              label="Include adult sources"
              selected={prefs.adult}
              onPress={() => store.setPreferences({ adult: !prefs.adult })}
            />
          </View>
          {showLanguages && (
            <View style={s.wrap}>
              {['', ...languages].map((lang) => (
                <Button
                  key={lang || 'all'}
                  label={lang || 'All'}
                  selected={prefs.lang === lang}
                  onPress={() => {
                    store.setPreferences({ lang });
                    setShowLanguages(false);
                  }}
                />
              ))}
            </View>
          )}
          <Words kind="label">{result.data ? sources.length + ' sources' : 'Catalogue'}</Words>
        </View>
      }
      ListEmptyComponent={
        result.error ? (
          <Problem message={result.error} retry={result.retry} />
        ) : !result.data ? (
          <Loading />
        ) : (
          <Words>No sources match your filters.</Words>
        )
      }
      renderItem={({ item }) => (
        <Row
          title={item.name}
          sub={item.lang.toUpperCase() + (item.domain ? ' · ' + item.domain : '')}
          id={'source-' + item.id}
          action={() => open({ screen: 'Browse', source: item })}
          tail={
            <Button
              label={prefs.pins.includes(item.id) ? 'Unpin' : 'Pin'}
              selected={prefs.pins.includes(item.id)}
              onPress={() =>
                store.setPreferences({
                  pins: prefs.pins.includes(item.id)
                    ? prefs.pins.filter((id) => id !== item.id)
                    : [...prefs.pins, item.id],
                })
              }
            />
          }
        />
      )}
    />
  );
}
export function Discover({ open }: { open: Open }) {
  const result = useLoad('discover-catalogue', engine.catalogue);
  const prefs = store.preferences;
  const sources = filterSources(result.data?.entries ?? [], { ...prefs, query: '' });
  const source =
    sources.find((x) => prefs.pins.includes(x.id)) ??
    sources.find((x) => x.id === 'data:mangadex') ??
    sources[0];
  const listing = useLoad(source?.id ?? '', async () =>
    source
      ? (await engine.popular(source.id)).entries
          .filter((m) => m.url)
          .map((m) => fromSource(source.id, m))
      : [],
  );
  const titles = listing.data ?? [],
    hero = titles[0];
  return (
    <Screen>
      <Words kind="title">Discover</Words>
      {result.error && <Problem message={result.error} retry={result.retry} />}
      {source && (
        <View style={s.inline}>
          <Words kind="label">Popular on {source.name}</Words>
        </View>
      )}
      {hero && (
        <Pressable
          accessibilityRole="button"
          onPress={() => open({ screen: 'Details', manga: hero })}
          style={{ gap: 10 }}
        >
          <Cover manga={hero} style={{ aspectRatio: 1.5 }} />
          <Words kind="title">{hero.title}</Words>
        </Pressable>
      )}
      {listing.error && <Problem message={listing.error} retry={listing.retry} />}
      {!result.error && (!result.data || (source && !listing.data && !listing.error)) && <Loading />}
      {result.data && !source && <Words>No sources match your language settings.</Words>}
      {source && (
        <Button label={'Browse ' + source.name} onPress={() => open({ screen: 'Browse', source })} />
      )}
      {titles.length > 1 && <Words kind="subtitle">More to read</Words>}
      {Array.from({ length: Math.ceil(Math.min(10, titles.length - 1) / 2) }, (_, i) => (
        <View key={i} style={s.inline}>
          {titles.slice(1 + i * 2, 3 + i * 2).map((m) => (
            <Tile key={m.id} manga={m} open={() => open({ screen: 'Details', manga: m })} />
          ))}
        </View>
      ))}
      <Button label="Explore sources" onPress={() => open({ screen: 'Sources' })} />
    </Screen>
  );
}
type Order = 'Popular' | 'Latest' | 'Search';
export function BrowseSource({ source, open }: { source: Source; open: Open }) {
  const [order, setOrder] = useState<Order>('Popular'),
    [text, setText] = useState(''),
    [query, setQuery] = useState('');
  const [verifyError, setVerifyError] = useState('');
  const key = JSON.stringify([source.id, order, query]);
  const load = (page: number): Promise<Browse> =>
    order === 'Latest'
      ? engine.latest(source.id, page)
      : order === 'Search'
        ? engine.search(source.id, query, page)
        : engine.popular(source.id, page);
  const first = useLoad(key, () => load(1));
  const [extra, setExtra] = useState<{ key: string; pages: Browse[] }>({ key: '', pages: [] });
  const pages = extra.key === key ? extra.pages : [];
  const [moreError, setMoreError] = useState(''),
    [loading, setLoading] = useState(false);
  const current = useRef(0),
    busy = useRef(false);
  useEffect(() => {
    current.current++;
    busy.current = false;
    setLoading(false);
    setMoreError('');
    return () => {
      current.current++;
    };
  }, [key]);
  const items = useMemo(() => {
    const entries = [...(first.data?.entries ?? []), ...pages.flatMap((p) => p.entries)];
    return [...new Map(entries.filter((m) => m.url).map((m) => [m.id, m])).values()].map((m) =>
      fromSource(source.id, m),
    );
  }, [first.data, pages, source.id]);
  async function more() {
    if (busy.current) return;
    const token = current.current;
    busy.current = true;
    setLoading(true);
    setMoreError('');
    try {
      const page = await load(pages.length + 2);
      if (token === current.current) setExtra({ key, pages: [...pages, page] });
    } catch (e) {
      if (token === current.current) setMoreError(failure(e));
    } finally {
      if (token === current.current) {
        busy.current = false;
        setLoading(false);
      }
    }
  }
  function search() {
    if (text.trim()) {
      setOrder('Search');
      setQuery(text.trim());
    }
  }
  return (
    <FlatList
      data={items}
      keyExtractor={(m) => m.id}
      numColumns={2}
      columnWrapperStyle={{ gap: 12 }}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={s.page}
      ListHeaderComponent={
        <View style={{ gap: 12 }}>
          <Words kind="label">{source.lang.toUpperCase()} · Source</Words>
          <Words kind="title">{source.name}</Words>
          <Field
            placeholder={'Search ' + source.name}
            value={text}
            change={setText}
            submit={search}
            id="manga-query"
          />
          <View style={s.wrap}>
            {(['Popular', 'Latest'] as const).map((v) => (
              <Button key={v} label={v} selected={v === order} onPress={() => setOrder(v)} />
            ))}
            <Button
              label="Search"
              selected={order === 'Search'}
              disabled={!text.trim()}
              onPress={search}
            />
          </View>
          {order === 'Search' && <Words kind="small">Results for “{query}”</Words>}
        </View>
      }
      renderItem={({ item, index }) => (
        <Tile id={'manga-' + index} manga={item} open={() => open({ screen: 'Details', manga: item })} />
      )}
      ListEmptyComponent={
        first.error ? (
          <View style={{ gap: 8 }}>
            <Problem message={first.error} retry={first.retry} />
            <Button
              label="Open source verification"
              onPress={async () => {
                try {
                  await engine.verifySource(source.id);
                  setVerifyError('');
                  first.retry();
                } catch (e) {
                  setVerifyError(failure(e));
                }
              }}
            />
            {verifyError && <Words>{verifyError}</Words>}
          </View>
        ) : first.data ? (
          <Words>No titles found.</Words>
        ) : (
          <Loading />
        )
      }
      ListFooterComponent={
        <View style={{ gap: 8 }}>
          {!!moreError && <Problem message={moreError} retry={more} />}
          {!!(pages.at(-1) ?? first.data)?.hasNextPage && (
            <Button label={loading ? 'Loading…' : 'Load more'} disabled={loading} onPress={more} />
          )}
        </View>
      }
    />
  );
}
