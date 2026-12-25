# Custom Modifications - pelias/api Fork

This fork contains custom modifications to use a customized version of pelias-query with improved locality boost.

## Repository

- **Upstream**: https://github.com/pelias/api
- **Fork**: https://github.com/dominiktiskel/api

## Version

- **Base version**: pelias/api master (as of December 2025)
- **Custom version**: v3.1.0
- **Docker image**: `tiskel/pelias-api:v3.1.0`

## Changes

### 1. Fixed Admin Locality Boost Values (query/autocomplete_defaults.js)

**Problem**: When searching "Street, City", Pelias did not prioritize results from the specified city. The root cause was that `query/autocomplete_defaults.js` had all admin boost values hardcoded to 1, overriding any values from `pelias-query/defaults.json`.

**Solution**: Updated boost values directly in `query/autocomplete_defaults.js`:

```javascript
// Before (all were 1)
'admin:locality:boost': 1,
'admin:localadmin:boost': 1,
'admin:county:boost': 1,
'admin:region:boost': 1,
'admin:neighbourhood:boost': 1,
'admin:borough:boost': 1,

// After
'admin:locality:boost': 10,     // Highest priority for city matching
'admin:localadmin:boost': 8,
'admin:borough:boost': 10,
'admin:county:boost': 5,
'admin:region:boost': 3,
'admin:neighbourhood:boost': 12, // Most granular
```

**Impact**: When searching "Akacjowa, Wrocław", results from Wrocław now appear first instead of being mixed with other localities.

**Files Modified**:
- `query/autocomplete_defaults.js` (lines 73-111)

**Commits**: 
- `d3d94b9d` - "Fix admin locality boost values in autocomplete defaults"
- `66a8a9cc` - "Remove debug logging, release v1.0.2"

### 2. Always Return Category Field in API Response (v1.0.3)

**Problem**: The `category` field was only included in API responses when the user explicitly passed a `?categories=...` parameter in the query. This was due to a conditional check `condition: checkCategoryParam` in `helper/geojsonify_place_details.js`. The `categories` parameter should be used for **filtering** results, not for **controlling** whether the category field is displayed in the response.

**Impact**: POI type information (e.g., bus_stop, place_of_worship, restaurant) was never visible in API responses, even when present in Elasticsearch, making it impossible to:
- Display appropriate icons for POIs in the UI
- Understand what type of POI a result represents
- Use category data in client applications

**Solution**: Removed the `condition: checkCategoryParam` from the category field definition, making categories always visible in API responses when present in the source data.

**Modified**:
```javascript
// Before (line 60)
{ name: 'category', type: 'array', condition: checkCategoryParam }

// After
{ name: 'category', type: 'array' }
```

**Result**:
- Categories now always appear in API responses when available
- The `?categories=...` parameter still works for **filtering** results
- POI type information is now accessible to client applications

**Example Response (After)**:
```json
{
  "properties": {
    "id": "way/315916061",
    "name": "Kościół św. Stanisława Biskupa i Męczennika",
    "layer": "venue",
    "category": ["religion"]
  }
}
```

**Files Modified**:
- `helper/geojsonify_place_details.js` (line 60, removed condition)
- `helper/geojsonify_place_details.js` (lines 73-75, removed unused `checkCategoryParam` function)

**Commit**: v1.0.3

### 3. Disable Venue Deduplication by Primary Name (v1.0.4)

**Problem**: The Pelias API was deduplicating POIs at the same location if they shared ANY alias in `name.default`, even if their primary names were different. For example:
- "Mercedes-Benz Trucks Grupa Wróbel" (primary name)
- "Tacho & CB Serwis" (primary name)

Both are car repair shops (`car_repair`) at Sułowska 10, so they have the same type aliases ("Mechanik", "Warsztat", "Serwis samochodowy"). The deduplication logic compared ALL names in `name.default` (including aliases) and found a match in the aliases, treating them as duplicates. Only one POI would appear in API results.

**Impact**: Users couldn't see multiple businesses of the same type at the same location, even though they are completely different entities with different names.

**Solution**: Modified `helper/diffPlaces.js` to compare ONLY the primary (first) name for venue layer, not all aliases. If two venues have different primary names, they are considered different POIs regardless of shared type aliases.

**Modified** (`helper/diffPlaces.js`, lines 163-184):
```javascript
// CUSTOM: For venue layer, compare only the primary name (first element)
// not all aliases. This allows multiple venues at the same location
// with the same type (e.g., two car repair shops) to both appear in results.
const isVenue1 = _.get(item1, 'layer') === 'venue' || !_.includes( canonicalLayers, _.get(item1, 'layer') );
const isVenue2 = _.get(item2, 'layer') === 'venue' || !_.includes( canonicalLayers, _.get(item2, 'layer') );

if (isVenue1 && isVenue2) {
  // For venues, only compare the primary (first) name, ignore aliases
  const primaryName1 = field.getArrayValue(names1.default)[0];
  const primaryName2 = field.getArrayValue(names2.default)[0];
  
  if (primaryName1 && primaryName2) {
    const normalized1 = normalizeString(field.getStringValue(primaryName1));
    const normalized2 = normalizeString(field.getStringValue(primaryName2));
    
    // If primary names are different, these are different venues
    if (normalized1 !== normalized2) {
      return true;
    }
  }
}
```

**Result**:
- ✅ Multiple venues at same location with different names now both appear
- ✅ "Mechanik Sułowska" search now returns BOTH Mercedes-Benz and Tacho & CB
- ✅ Legitimate duplicates (same name, same location) still deduplicated
- ✅ Type aliases still work for search, but don't cause false deduplication

**Example Search Result (After)**:

Query: `http://localhost:4000/v1/autocomplete?text=Mechanik%20Sułowska`

```json
{
  "features": [
    {
      "properties": {
        "name": "Tacho & CB Serwis",
        "street": "Sułowska",
        "category": ["retail"],
        "addendum": {
          "osm": {
            "type": "car_repair",
            "type_name": "Warsztat samochodowy"
          }
        }
      }
    },
    {
      "properties": {
        "name": "Mercedes-Benz Trucks Grupa Wróbel",
        "street": "Sułowska",
        "category": ["retail"],
        "addendum": {
          "osm": {
            "type": "car_repair",
            "type_name": "Warsztat samochodowy"
          }
        }
      }
    }
  ]
}
```

**Files Modified**:
- `helper/diffPlaces.js` (lines 163-184, added venue primary name check)

**Commit**: v1.0.4

### 4. Deduplicate OSM Alternative Names (v1.0.4)

**Problem**: OSM POIs with multiple name variants (`name`, `official_name`, `short_name`, `alt_name`) were imported as separate documents with suffixes. For example:
- `way/677719698` - "Publiczne Przedszkole LiPi" (from OSM `name`)
- `way/677719698_official` - "Publiczne Przedszkole \"Lipi\"" (from OSM `official_name`)
- `way/677719698_short` - "LiPi" (from OSM `short_name`)
- `way/677719698_alt1`, `_alt2`, ... (from OSM `alt_name` semicolon-separated)

All variants have the same `original_name` in `addendum.osm`, same coordinates, same address. They should appear as ONE result, preferring the primary name (without any suffix).

**Impact**: Duplicate POIs cluttered search results, confusing users.

**Solution**: 

1. Added `isOsmAlternativeNameDuplicate()` function to detect duplicates:
   - Compares base `source_id` (removing `_official`, `_short`, `_alt1`, `_alt2`, etc.)
   - Checks if `addendum.osm.original_name` is identical
   - Returns `false` (same POI) if both conditions met

2. Modified `isDifferent()` to use this check (similar to Geonames concordance)

3. Modified `isPreferred()` in `middleware/dedupe.js` with priority order:
   - **Priority 0**: No suffix (original `name`)
   - **Priority 1**: `_short` (from `short_name`)
   - **Priority 2**: `_official` (from `official_name`)
   - **Priority 3+**: `_alt1`, `_alt2`, `_alt3`, ... (from `alt_name`)

**Modified** (`helper/diffPlaces.js`, lines 268-318):
```javascript
function isOsmAlternativeNameDuplicate(item1, item2) {
  if (item1.source !== 'openstreetmap' || item2.source !== 'openstreetmap') {
    return false;
  }

  // Remove ALL alternative name suffixes: _official, _short, _alt1, _alt2, etc.
  const getBaseSourceId = (sourceId) => {
    if (!sourceId) return null;
    return sourceId.replace(/_(official|short|alt\d+)$/, '');
  };

  const baseId1 = getBaseSourceId(item1.source_id);
  const baseId2 = getBaseSourceId(item2.source_id);

  if (!baseId1 || !baseId2 || baseId1 !== baseId2) {
    return false;
  }

  const osmData1 = _.get(item1, 'addendum.osm');
  const osmData2 = _.get(item2, 'addendum.osm');
  
  // Decode and compare original_name
  // Returns true if same POI
}
```

**Modified** (`middleware/dedupe.js`, lines 69-91):
```javascript
// CUSTOM: prefer OSM records with primary names over alternative names
// Priority order: no suffix > _short > _official > _alt1 > _alt2 > ...
if (existingHit.source === 'openstreetmap' && candidateHit.source === 'openstreetmap') {
  const getNameTypePriority = (sourceId) => {
    if (!sourceId) return 0;
    if (!sourceId.match(/_(official|short|alt\d+)$/)) return 0; // No suffix = highest
    if (sourceId.endsWith('_short')) return 1;
    if (sourceId.endsWith('_official')) return 2;
    const altMatch = sourceId.match(/_alt(\d+)$/);
    if (altMatch) return 3 + parseInt(altMatch[1]); // alt1=4, alt2=5, ...
    return 999;
  };
  
  const existingPriority = getNameTypePriority(existingHit.source_id);
  const candidatePriority = getNameTypePriority(candidateHit.source_id);
  
  if (candidatePriority < existingPriority) { return true; }
  if (existingPriority < candidatePriority) { return false; }
}
```

**Result**:
- ✅ "Przedszkole Cynamonowa" now shows 2 kindergartens instead of 4+
- ✅ Always shows the primary name (from OSM `name` tag, no suffix)
- ✅ Alternative names (`official_name`, `short_name`, `alt_name`) are hidden but searchable via aliases
- ✅ Preference order ensures best name variant is shown: `name` > `short_name` > `official_name` > `alt_name`

**Example Search Result (After)**:

Query: `http://localhost:4000/v1/autocomplete?text=Przedszkole%20Cynamonowa`

```json
{
  "features": [
    {
      "properties": {
        "id": "way/677719698",
        "name": "Publiczne Przedszkole LiPi",
        "addendum": {
          "osm": {
            "original_name": "Publiczne Przedszkole LiPi"
          }
        }
      }
    }
    // No longer shows way/677719698_official
  ]
}
```

**Files Modified**:
- `helper/diffPlaces.js` (lines 268-331, added OSM alternative name detection)
- `middleware/dedupe.js` (lines 69-79, prefer primary name)

**Commit**: v1.0.4

### 5. Fix Autocomplete Prefix Matching for Addresses and Partial Names (v1.0.5)

**Problem**: Autocomplete did not return results for partial inputs in two key scenarios:
1. **Partial house numbers**: "Gilarska 86, Warszawa" returned nothing, even though "Gilarska 86C" exists. The token "86" was matched exactly against `phrase.default` where it couldn't match "86C".
2. **Partial street/place names with admin**: "Szkut, wrocław" returned nothing, even though "Szkutnicza" exists. The tokenizer marked "Szkut" as a complete token (because admin "wrocław" followed), forcing exact phrase matching instead of prefix ngram matching.

**Root cause**: The tokenizer (`sanitizer/_tokenizer.js`) was overly aggressive in marking tokens as "complete". Complete tokens go through exact phrase matching on `phrase.default`, while only "incomplete" tokens benefit from prefix/ngram matching on `name.default` (which has edge ngrams in the index).

**Solution**: Four changes to the tokenizer and autocomplete query:

1. **Removed forced-complete logic for subject+admin** (`sanitizer/_tokenizer.js`): The `else if (!clean.text.endsWith(text))` branch was marking all subject tokens as complete whenever admin text followed. Removed this so the last token stays incomplete for prefix matching. Fixes "Szkut, wrocław" → "Szkutnicza" and "Wrocła, Polska" → "Wrocław".

2. **Rearranged token order for address queries** (`sanitizer/_tokenizer.js`): When the parser detects both `housenumber` and `street`, the subject text is reconstructed as `street + housenumber` (e.g., "Gilarska 86" instead of "86 Gilarska"). This places the housenumber as the last (incomplete) token, enabling prefix/ngram matching. Fixes "Gilarska 86" → "Gilarska 86C".

3. **Allowed prefix matching for numeric housenumber tokens** (`sanitizer/_tokenizer.js`): Changed `shouldMarkNumericFinalTokenAsComplete` to return `false` when the address layer is requested or when the parser detected a housenumber. Previously it returned `true`, forcing exact matching and preventing "86" from matching "86C".

4. **Added address scoring views to autocomplete** (`query/autocomplete.js`): Added `peliasQuery.view.address('housenumber')` and `peliasQuery.view.address('street')` as `should` (boost) clauses. These boost results where the housenumber and street fields match specifically via `address_parts.*`, improving ranking for address queries.

**Files Modified**:
- `sanitizer/_tokenizer.js` (tokenizer logic: removed else-if, added reorder, fixed numeric complete)
- `query/autocomplete.js` (added address scoring views)
- `test/unit/sanitizer/_tokenizer.js` (updated 4 tests, added 3 new tests)
- `test/unit/fixture/autocomplete_single_character_street.js` (added street address match to fixture)

**Result**:
- "Gilarska 86, Warszawa" → returns "Gilarska 86C" (partial housenumber)
- "Szkut, wrocław" → returns "Szkutnicza" (partial street name)
- "Wrocła, Polska" → returns "Wrocław" (partial city name with admin)
- Existing queries continue to work unchanged

**Commit**: v1.0.5

### 6. Separate Type Aliases into `name.type` Field (v1.0.6)

**Problem**: The OSM importer adds type names (e.g., "Szpital", "Apteka") as aliases into `name.default` via `setNameAlias('default', ...)`. This means searching "Szpital Katowice" matches ALL hospitals in Katowice equally -- venues with "Szpital" in their real name rank the same as those matching only through a type alias. With a 10-result limit, relevant venues like "Wielospecjalistyczny Szpital TOMMED" get pushed out by closer but less relevant matches.

**Root cause**: Type aliases share the same field (`name.default`) as actual venue names, making it impossible to differentiate actual name matches from type-only matches in query scoring.

**Solution**: Cross-cutting change across OSM importer, API queries, and pelias-query:

1. **OSM Importer** (`openstreetmap/stream/pass2_document_generator.js`): Changed `setNameAlias('default', ...)` to `setNameAlias('type', ...)` for type-related aliases (`osm_type_name`, `osm_type_aliases`, and their `+street` combinations). Non-type aliases (`name_with_street`, IATA codes) remain in `name.default`.

2. **Autocomplete must clause** (`query/view/ngrams_strict.js`): Added `name.type` to the multi_match fields so type aliases still enable matching (filter behavior).

3. **Autocomplete phrase clause** (`query/view/phrase_first_tokens_only.js`): Added `phrase.type^0.2` to fields so type alias matches score lower than actual name matches.

4. **New autocomplete should clause** (`query/view/ngrams_name_only_boost.js`): Scores matches on `name.default` only (without `name.type`) with boost 50, giving venues where the search term appears in the actual name a significant ranking advantage.

5. **Admin multi-match** (`query/autocomplete.js`, `query/autocomplete_defaults.js`): Added `name.type` (boost 0.3) as an additional admin multi-match field so admin queries can also match type aliases.

6. **Search query** (`query/search_pelias_parser.js`, `query/search_defaults.js`): Changed must clause from single-field `match` on `phrase.default` to `multi_match` on `['phrase.default', 'phrase.type^0.2']` so search also finds type alias matches.

7. **Fallback queries** (`pelias-query: layout/FallbackQuery.js`, `layout/StructuredFallbackQuery.js`): Added `phrase.type^0.2` to venue search field lists.

**Elasticsearch schema**: No changes needed -- `name.type` and `phrase.type` are automatically created by existing dynamic templates (`nameGram` for `name.*`, `phrase` for `phrase.*`).

**Files Modified**:
- `openstreetmap/stream/pass2_document_generator.js` (type aliases → `setNameAlias('type', ...)`)
- `api/query/autocomplete_defaults.js` (added `ngram:type_field`, `ngram:name_only_boost`, `admin:add_name_type_to_multimatch`)
- `api/query/view/ngrams_strict.js` (added `name.type` to fields)
- `api/query/view/phrase_first_tokens_only.js` (added `phrase.type^0.2`)
- `api/query/view/ngrams_name_only_boost.js` (new file -- should clause for name-only boost)
- `api/query/autocomplete.js` (wired new view, added `add_name_type_to_multimatch`)
- `api/query/search_pelias_parser.js` (match → multi_match)
- `api/query/search_defaults.js` (match:main → multi_match:main)
- `api/query/text_parser_pelias.js` (match:main:input → multi_match:main:input)
- `pelias-query: layout/FallbackQuery.js` (added `phrase.type^0.2`)
- `pelias-query: layout/StructuredFallbackQuery.js` (added `phrase.type^0.2`)

**Deployment**: Requires re-import of OSM data and rebuild of both importer and API Docker images.

**Commit**: v1.0.6

### 7. Custom pelias-query Dependency (package.json)

**Problem**: Default pelias-query uses equal boost weights (1) for all admin fields, resulting in poor city matching in autocomplete.

**Solution**: Changed pelias-query dependency to use custom fork with increased locality boost weights.

**Note**: This change was later found to be ineffective because `query/autocomplete_defaults.js` was overriding the values. Kept for consistency with upstream pelias-query improvements.

**Modified**:
```json
// Before
"pelias-query": "^11.4.0"

// After  
"pelias-query": "git+https://github.com/dominiktiskel/query.git#master"
```

**Files Modified**:
- `package.json` (line 58)

**Commit**: `ee326a62` - "Use custom fork of pelias-query with improved locality boost"

### 8. Fixed Windows Line Endings (CRLF) in Dockerfile

**Problem**: When building on Windows, shell scripts in `bin/` directory contain CRLF line endings, causing "no such file or directory" errors when running on Linux containers.

**Solution**: Modified Dockerfile to convert CRLF to LF and set execute permissions as root user before switching to pelias user.

**Modified**:
```dockerfile
# Fix Windows line endings (CRLF -> LF) for shell scripts as root
RUN find . -type f -name "*.sh" -exec sed -i 's/\r$//' {} \; && \
    find ./bin -type f -exec sed -i 's/\r$//' {} \; && \
    chmod +x ./bin/*

# Fix ownership for pelias user
RUN chown -R pelias:pelias ${WORKDIR}

# Switch to pelias user
USER pelias
```

**Additional changes**:
- Disabled tests in Docker build (tests pass in upstream)
- Fixed ENV format from legacy `ENV WORKDIR /code/pelias/api` to modern `ENV WORKDIR=/code/pelias/api`
- Reorganized Dockerfile to copy files as root first, then fix line endings/permissions, then switch to pelias user

**Files Modified**:
- `Dockerfile` (complete restructure)

**Commits**: 
- `64764e93` - "Disable tests in Dockerfile for custom build"
- `4ed1cd96` - "Fix Windows line endings (CRLF) in shell scripts"
- `8ac92ab2` - "Fix Dockerfile to handle line endings conversion as root user"

### 9. Fuzzy Street Search in Autocomplete (v3.1.0)

**Problem**: One wrong letter in a street name ("Wejgla" for "Rudolfa Weigla") gives an empty list. Speech recognition makes such mistakes often.

**Solution**: Opt-in parameter `fuzzy=1` for `/v1/autocomplete`. When the normal query finds nothing, a second query looks for streets with a similar name. Without the parameter nothing changes. No reindexing is needed.

- Only the street name may differ: the housenumber and the town still have to match.
- Without a town in the text only streets up to 100 km from `focus.point` count.
- Words like "Street", "ulica" or "вулиця" do not count as similarity (Polish, English, Ukrainian, Russian; add more in `helper/streetType.js`).
- When the street exists and only its number is unknown, no other street is offered.

With `fuzzy=1` every result has `match_method` (`exact` or `fuzzy`), and fuzzy ones also `match_similarity` (0 to 1). **A result other than `exact` is a suggestion and has to be confirmed by the customer**: for a street which does not exist the search can return a similar one.

**Files Modified**: `routes/v1.js`, `query/autocomplete.js`, `sanitizer/autocomplete.js`, `helper/geojsonify_place_details.js`

**Files Added**: `query/autocomplete_fuzzy.js`, `middleware/rankFuzzyMatches.js`, `sanitizer/_fuzzy.js`, `helper/textSimilarity.js`, `helper/streetType.js`, `helper/splitStreetAndNumber.js`

### 10. Search for Streets by Sound (v3.2.0)

**Problem**: The fuzzy search (9) compares letters. "Ruzwelta" is five letters away from "Roosevelta" and is not found, although the two sound almost the same.

**Solution**: Under the same `fuzzy=1`, before the fuzzy query, a query for streets that **sound** like the searched one. Only for a text with a town and a housenumber, and only in countries whose language has rules (Polish and Ukrainian). Everything else works as in 9.

- The index gives the candidates: houses in that town with that number whose street shares pieces of its sound with the searched name (`address_parts.street.sound_pl` and `sound_uk`, made by `docker/images/schema`). The names are then compared in the API, so rules and thresholds can change without a new import.
- One street has to stand out: at least 0.75 alike, and 0.06 more than the next one. Otherwise nothing is returned.
- When the street exists and only its number is unknown, no other street is offered.
- Two records of one street are one street (v3.2.1). The map has some Ukrainian addresses twice, in Ukrainian and in Russian: `Дерибасівська вулиця 10` and `Дерибасовская улица 10`. They count as one when the names are more than 0.9 alike, with the same type and number in the name, and the houses are at most 50 m apart. The Ukrainian one is returned. The distance alone is not enough: `1-й` and `2-й Транзитний провулок` have the same housenumbers less than 100 m apart.
- The letters of the searched name choose the language: Latin is Polish, Cyrillic is Ukrainian (with the letters and endings only Russian has).
- In Ukrainian the type and the number of a street count, because many streets differ only in them: `вулиця Миру` and `провулок Миру`, `1-й` and `2-й провулок Кармелюка`.
- With `fuzzy=1` a number the parser cut off a name comes back (`4-й Транзитний провулок`), also for the fuzzy search.
- `match_method` is `phonetic`. `match_similarity` is 1 only for the very same name, at most 0.99 for the same sound with another spelling.
- **On an index without the field nothing changes**: the fuzzy search answers as before. The API can be upgraded before the index is rebuilt.

To add a language: rules in `helper/sound/` here and in `sound.js` of `docker/images/schema`, then a new import.

**Files Modified**: `routes/v1.js`, `middleware/rankFuzzyMatches.js`, `query/autocomplete_fuzzy.js` (hard filters moved to `query/view/hard_filters.js`), `helper/splitStreetAndNumber.js`

**Files Added**: `query/autocomplete_sound.js`, `middleware/rankSoundMatches.js`, `helper/soundSimilarity.js`, `helper/sound/index.js`, `helper/sound/pl.js`, `helper/sound/uk.js`, `query/view/hard_filters.js`

### 11. Streets Starting with a Number (v3.2.0)

Affects `/v1/autocomplete` (and `/v1/search` when libpostal found nothing, it then uses the same parser code), only names which start with a number and a Cyrillic ending: "4-й Транзитний провулок 21", "3-тя Садова вулиця 5", also with the type first: "провулок 4-й Транзитний 21". Every other query is sent to Elasticsearch unchanged.

pelias-parser splits words on the hyphen and takes any number for a housenumber. The street became "й Транзитний провулок" and the 5th or the 7th lane could come first; "3-тя Садова вулиця 5" became the street "тя Садова вулиця", number 3.

- `helper/streetOrdinal.js`: the number is hidden from the parser and put back in the parsed fields. "4й" is read as "4-й", as the map writes it. The housenumber goes last in `parsed_text.subject`, as in the names in the index.
- `query/view/exact_house_boost.js`: house 8 before 8а and 80 on these streets.
- `query/autocomplete.js`: with the type first, `phrase:slop` grows to the number of words. On the map the type is mostly last, and it could not move that far ("4-й" counts as two words), so nothing was found.

Not covered: the number without an ending ("4 Транзитний провулок 21") and the housenumber first ("21 4-й Транзитний провулок"). Abbreviated types ("пров.", "вул.") find nothing on any Ukrainian street, the index has only full words.

## Docker Image Details

**Image name**: `tiskel/pelias-api:v1.0.6`

**Build command**:
```bash
cd api
docker build -t tiskel/pelias-api:v1.0.6 .
docker push tiskel/pelias-api:v1.0.6
```

**Usage in docker-compose.yml**:
```yaml
services:
  api:
    image: tiskel/pelias-api:v1.0.6
    # ... rest of config
```

## Changes Summary

This fork modifies the Pelias API to use a custom version of pelias-query that provides better ranking for autocomplete results when users specify city names in their queries.

**Key improvement**: Searching "Street, City" now prioritizes results from that specific city instead of mixing results from multiple cities.

## Testing

After deployment:

```bash
# Should show Wrocław results first
curl "http://localhost:4000/v1/autocomplete?text=Akacjowa,%20Wrocław&sources=openstreetmap"

# Should show Długołęka results first  
curl "http://localhost:4000/v1/autocomplete?text=Akacjowa,%20Długołęka&sources=openstreetmap"

# Should show best text match (no city preference)
curl "http://localhost:4000/v1/autocomplete?text=Akacjowa&sources=openstreetmap"
```

## Maintenance

### Updating pelias-query boost values

If you need to adjust boost values:

1. Modify `defaults.json` in dominiktiskel/query fork
2. Commit and push changes
3. Rebuild this API image (npm will fetch latest from git)

### Syncing with upstream pelias/api

```bash
git remote add upstream https://github.com/pelias/api.git
git fetch upstream
git merge upstream/master
# Resolve conflicts if needed
# Ensure package.json still points to custom query fork
```

## Related Repositories

- **pelias/query**: https://github.com/dominiktiskel/query - Custom boost weights
- **openstreetmap**: https://github.com/dominiktiskel/openstreetmap - Custom OSM import with street aggregation and range expansion

## Dependencies

This custom API requires:
- Custom pelias-query fork (dominiktiskel/query) - provides improved boost weights
- Standard Pelias infrastructure (Elasticsearch, libpostal, etc.)

