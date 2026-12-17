import { getJson } from './api';
import { DEFAULT_MAP_CENTER, MAPBOX_ACCESS_TOKEN, toMapCoordinate } from './mapbox';

const SEARCHBOX_BASE = 'https://api.mapbox.com/search/searchbox/v1';
const GEOCODE_V6_BASE = 'https://api.mapbox.com/search/geocode/v6';

const FEATURE_TYPE_LABELS = {
  poi: 'Place',
  address: 'Address',
  street: 'Street',
  neighborhood: 'Area',
  locality: 'Locality',
  place: 'City',
  district: 'District'
};

const SPECIFICITY_RANK = {
  poi: 0,
  address: 1,
  street: 2,
  neighborhood: 3,
  locality: 4,
  place: 5,
  district: 6,
  region: 7,
  country: 8
};

export function createSearchSessionToken() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (char) => {
    const rand = Math.floor(Math.random() * 16);
    const value = char === 'x' ? rand : (rand & 0x3) | 0x8;
    return value.toString(16);
  });
}

function formatCategoryBadge(suggestion) {
  const categories = Array.isArray(suggestion?.poi_category) ? suggestion.poi_category : [];
  const rawCategory = categories.find((entry) => entry && !['point of interest', 'poi'].includes(String(entry).toLowerCase()));
  if (rawCategory) {
    return String(rawCategory)
      .replace(/[_-]+/g, ' ')
      .replace(/\b\w/g, (ch) => ch.toUpperCase());
  }
  return FEATURE_TYPE_LABELS[suggestion?.feature_type] || 'Location';
}

function dedupeParts(parts) {
  const seen = new Set();
  const result = [];
  for (const part of parts) {
    const clean = String(part || '').trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(clean);
  }
  return result;
}

function splitFormattedContext(value) {
  return String(value || '')
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part && part.toLowerCase() !== 'ghana');
}

export function formatSpecificPlaceLabel(name, contextParts = []) {
  const primary = String(name || '').trim();
  const context = dedupeParts(contextParts).filter(
    (part) => part.toLowerCase() !== primary.toLowerCase() && part.toLowerCase() !== 'ghana'
  );
  if (!primary) return context.join(', ');
  const conciseContext = context.slice(0, 2);
  return conciseContext.length ? `${primary}, ${conciseContext.join(', ')}` : primary;
}

function isBroadCityPlace(featureType, title, city, street, neighborhood) {
  const type = String(featureType || '').toLowerCase();
  if (['poi', 'address', 'street', 'neighborhood', 'locality'].includes(type)) return false;
  if (street || neighborhood) return false;
  if (['place', 'district', 'region', 'country'].includes(type)) return true;
  return Boolean(city && title && title.trim().toLowerCase() === city.trim().toLowerCase());
}

export function normalizeMapboxSuggestion(suggestion) {
  const title = suggestion.name_preferred || suggestion.name || suggestion.address || '';
  const street = suggestion.address || suggestion.context?.street?.name || '';
  const neighborhood = suggestion.context?.neighborhood?.name || suggestion.context?.locality?.name || '';
  const city = suggestion.context?.place?.name || suggestion.context?.district?.name || '';
  const region = suggestion.context?.region?.name || '';
  const formattedParts = splitFormattedContext(suggestion.place_formatted || suggestion.full_address || '')
    .filter((part) => part.toLowerCase() !== title.toLowerCase() && (!region || part.toLowerCase() !== region.toLowerCase()));

  const contextParts = dedupeParts([
    street && street.toLowerCase() !== title.toLowerCase() ? street : '',
    neighborhood,
    ...formattedParts,
    city
  ]).filter((part) => part.toLowerCase() !== title.toLowerCase());

  const subtitleParts = dedupeParts([
    ...contextParts,
    !neighborhood && !street && !formattedParts.length ? region : ''
  ]).filter((part) => part.toLowerCase() !== title.toLowerCase());

  const subtitle = subtitleParts.join(', ')
    || String(suggestion.place_formatted || '').replace(/,\s*Ghana$/i, '').trim()
    || 'Ghana';
  const featureType = suggestion.feature_type || 'poi';

  return {
    id: `mbx:${suggestion.mapbox_id}`,
    mapboxId: suggestion.mapbox_id,
    source: 'mapbox',
    title: title || subtitle,
    label: formatSpecificPlaceLabel(title, contextParts),
    subtitle,
    category: formatCategoryBadge(suggestion),
    featureType,
    isBroadCityOnly: isBroadCityPlace(featureType, title, city, street, neighborhood),
    city: city || null,
    region: region || null,
    country: suggestion.context?.country?.name || 'Ghana',
    latitude: null,
    longitude: null
  };
}

export function normalizeFallbackPlace(place) {
  const rawLabel = String(place?.label || '').trim();
  const segments = rawLabel
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part && part.toLowerCase() !== 'ghana');

  const title = String(place?.title || segments[0] || rawLabel || 'Pinned location').trim();
  const remaining = dedupeParts(segments.filter((part) => part.toLowerCase() !== title.toLowerCase()));
  const conciseSubtitle = String(place?.subtitle || '').trim() || remaining.slice(0, 3).join(', ');
  const specificLabel = rawLabel || formatSpecificPlaceLabel(title, remaining.slice(0, 2));
  const featureType = place?.featureType || 'place';

  return {
    id: String(place?.id ?? `${title}:${place?.latitude},${place?.longitude}`),
    source: 'backend',
    title,
    label: specificLabel,
    subtitle: conciseSubtitle || 'Ghana',
    category: place?.category || (remaining.length >= 2 ? 'Area' : 'Location'),
    featureType,
    isBroadCityOnly: Boolean(place?.isBroadCityOnly),
    latitude: Number.isFinite(Number(place?.latitude)) ? Number(place.latitude) : null,
    longitude: Number.isFinite(Number(place?.longitude)) ? Number(place.longitude) : null,
    city: place?.city || remaining[remaining.length - 2] || null,
    region: place?.region || remaining[remaining.length - 1] || null,
    country: place?.country || 'Ghana'
  };
}

function dedupeSuggestions(items) {
  const seen = new Set();
  const unique = [];
  for (const item of items) {
    const key = `${String(item.title || '').toLowerCase()}|${String(item.subtitle || '').toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(item);
  }
  return unique;
}

function rankSuggestionsBySpecificity(items) {
  return items.slice().sort((first, second) => {
    const firstBroad = first.isBroadCityOnly ? 1 : 0;
    const secondBroad = second.isBroadCityOnly ? 1 : 0;
    if (firstBroad !== secondBroad) return firstBroad - secondBroad;
    const firstRank = SPECIFICITY_RANK[first.featureType] ?? 5;
    const secondRank = SPECIFICITY_RANK[second.featureType] ?? 5;
    return firstRank - secondRank;
  });
}

export async function searchSpecificPlaces(query, { proximity, sessionToken, signal } = {}) {
  const trimmed = String(query || '').trim();
  if (trimmed.length < 2) return [];

  const proximityCoord = toMapCoordinate(proximity) || DEFAULT_MAP_CENTER;
  let mapboxSuggestions = [];

  if (MAPBOX_ACCESS_TOKEN) {
    try {
      const params = new URLSearchParams({
        q: trimmed,
        access_token: MAPBOX_ACCESS_TOKEN,
        session_token: sessionToken || createSearchSessionToken(),
        country: 'GH',
        language: 'en',
        limit: '10',
        types: 'poi,address,street,neighborhood,locality,place',
        proximity: `${proximityCoord[0]},${proximityCoord[1]}`
      });
      const response = await fetch(`${SEARCHBOX_BASE}/suggest?${params.toString()}`, { signal });
      if (response.ok) {
        const data = await response.json();
        mapboxSuggestions = rankSuggestionsBySpecificity(
          dedupeSuggestions(
            (data.suggestions || [])
              .filter((item) => item?.mapbox_id && (item.name || item.name_preferred || item.address))
              .map(normalizeMapboxSuggestion)
          )
        );
      }
    } catch (error) {
      if (error?.name === 'AbortError') throw error;
      console.warn('Mapbox Search Box suggest fallback:', error.message || error);
    }
  }

  const specificMapbox = mapboxSuggestions.filter((item) => !item.isBroadCityOnly);
  if (specificMapbox.length >= 2) {
    return specificMapbox.slice(0, 7);
  }

  try {
    const backendResult = await getJson(
      `/places/search?q=${encodeURIComponent(trimmed)}&lat=${encodeURIComponent(proximityCoord[1])}&lon=${encodeURIComponent(proximityCoord[0])}`
    );
    const normalizedBackend = (backendResult.locations || []).map(normalizeFallbackPlace);
    const combined = rankSuggestionsBySpecificity(
      dedupeSuggestions([...mapboxSuggestions, ...normalizedBackend])
    );
    const specificCombined = combined.filter((item) => !item.isBroadCityOnly);
    return (specificCombined.length > 0 ? specificCombined : combined).slice(0, 7);
  } catch (error) {
    if (mapboxSuggestions.length > 0) {
      return (specificMapbox.length > 0 ? specificMapbox : mapboxSuggestions).slice(0, 7);
    }
    throw error;
  }
}

export async function retrieveSpecificPlace(place, { sessionToken } = {}) {
  if (!place) return null;

  if (place.source === 'mapbox' && place.mapboxId && MAPBOX_ACCESS_TOKEN) {
    const params = new URLSearchParams({
      access_token: MAPBOX_ACCESS_TOKEN,
      session_token: sessionToken || createSearchSessionToken()
    });
    const response = await fetch(
      `${SEARCHBOX_BASE}/retrieve/${encodeURIComponent(place.mapboxId)}?${params.toString()}`
    );
    if (response.ok) {
      const data = await response.json();
      const feature = data.features?.[0];
      if (feature) {
        const props = feature.properties || {};
        const routable = props.coordinates?.routable_points?.[0];
        const coords = feature.geometry?.coordinates || [];
        const longitude = Number(routable?.longitude ?? props.coordinates?.longitude ?? coords[0]);
        const latitude = Number(routable?.latitude ?? props.coordinates?.latitude ?? coords[1]);
        const street = props.address || props.context?.street?.name || '';
        const neighborhood = props.context?.neighborhood?.name || props.context?.locality?.name || '';
        const city = props.context?.place?.name || props.context?.district?.name || place.city || null;
        const region = props.context?.region?.name || place.region || null;
        const country = props.context?.country?.name || place.country || 'Ghana';
        const title = props.name_preferred || props.name || place.title;
        const formattedParts = splitFormattedContext(props.place_formatted || '')
          .filter((part) => part.toLowerCase() !== title.toLowerCase() && (!region || part.toLowerCase() !== region.toLowerCase()));

        if (Number.isFinite(latitude) && Number.isFinite(longitude)) {
          return {
            ...place,
            title,
            label: formatSpecificPlaceLabel(title, [street, neighborhood, ...formattedParts, city]),
            subtitle: props.full_address || place.subtitle,
            latitude,
            longitude,
            lat: latitude,
            lon: longitude,
            city,
            region,
            country
          };
        }
      }
    }
  }

  if (Number.isFinite(Number(place.latitude)) && Number.isFinite(Number(place.longitude))) {
    return {
      ...place,
      latitude: Number(place.latitude),
      longitude: Number(place.longitude),
      lat: Number(place.latitude),
      lon: Number(place.longitude)
    };
  }

  return place;
}

export async function resolvePlaceBestEffort(queryText, existingLocation, { proximity, sessionToken } = {}) {
  if (existingLocation && Number.isFinite(Number(existingLocation.latitude)) && Number.isFinite(Number(existingLocation.longitude))) {
    return existingLocation;
  }
  const trimmed = String(queryText || '').trim();
  if (trimmed.length < 2) return existingLocation;

  try {
    const matches = await searchSpecificPlaces(trimmed, { proximity, sessionToken });
    if (!matches.length) return existingLocation;
    const resolved = await retrieveSpecificPlace(matches[0], { sessionToken });
    if (resolved && Number.isFinite(Number(resolved.latitude)) && Number.isFinite(Number(resolved.longitude))) {
      const latitude = Number(resolved.latitude);
      const longitude = Number(resolved.longitude);
      return {
        latitude,
        longitude,
        lat: latitude,
        lon: longitude,
        label: resolved.label || trimmed,
        subtitle: resolved.subtitle,
        city: resolved.city || null,
        region: resolved.region || null,
        country: resolved.country || null
      };
    }
  } catch (error) {
    console.warn('Best-effort place resolution skipped:', error.message || error);
  }
  return existingLocation;
}

function parseMapboxReverseFeature(feature, lat, lon, fallbackLabel) {
  const props = feature?.properties;
  if (!props) return null;

  const featureType = props.feature_type || 'place';
  const primary = props.name_preferred || props.name || props.address || '';
  const street = props.address || props.context?.street?.name || '';
  const neighborhood = props.context?.neighborhood?.name || props.context?.locality?.name || '';
  const city = props.context?.place?.name || props.context?.district?.name || null;
  const region = props.context?.region?.name || null;
  const country = props.context?.country?.name || 'Ghana';
  const formattedParts = splitFormattedContext(props.place_formatted || '')
    .filter((part) => part.toLowerCase() !== primary.toLowerCase() && (!region || part.toLowerCase() !== region.toLowerCase()));
  const contextParts = dedupeParts([
    street && street.toLowerCase() !== primary.toLowerCase() ? street : '',
    neighborhood,
    ...formattedParts,
    city
  ]);
  const isBroadCityOnly = isBroadCityPlace(featureType, primary, city, street, neighborhood);
  const label = formatSpecificPlaceLabel(primary, contextParts) || props.full_address || fallbackLabel;

  return {
    featureType,
    isBroadCityOnly,
    label,
    subtitle: props.full_address || label,
    latitude: lat,
    longitude: lon,
    lat,
    lon,
    city,
    region,
    country
  };
}

function pickMostSpecificReverseResult(features, lat, lon, fallbackLabel) {
  const parsed = (features || [])
    .map((feature) => parseMapboxReverseFeature(feature, lat, lon, fallbackLabel))
    .filter(Boolean);
  if (!parsed.length) return null;
  parsed.sort((first, second) => {
    const firstBroad = first.isBroadCityOnly ? 1 : 0;
    const secondBroad = second.isBroadCityOnly ? 1 : 0;
    if (firstBroad !== secondBroad) return firstBroad - secondBroad;
    return (SPECIFICITY_RANK[first.featureType] ?? 5) - (SPECIFICITY_RANK[second.featureType] ?? 5);
  });
  return parsed[0];
}

export async function reverseSpecificPlace(latitude, longitude) {
  const lat = Number(latitude);
  const lon = Number(longitude);
  const fallbackLabel = `Pinned spot (${lat.toFixed(5)}, ${lon.toFixed(5)})`;

  let mapboxResult = null;

  if (MAPBOX_ACCESS_TOKEN && Number.isFinite(lat) && Number.isFinite(lon)) {
    try {
      const searchBoxParams = new URLSearchParams({
        longitude: String(lon),
        latitude: String(lat),
        types: 'poi,address,street,neighborhood,locality,place',
        limit: '5',
        language: 'en',
        access_token: MAPBOX_ACCESS_TOKEN
      });
      const response = await fetch(`${SEARCHBOX_BASE}/reverse?${searchBoxParams.toString()}`);
      if (response.ok) {
        const data = await response.json();
        mapboxResult = pickMostSpecificReverseResult(data.features, lat, lon, fallbackLabel);
      }
    } catch (error) {
      console.warn('Mapbox Search Box reverse fallback:', error.message || error);
    }

    if (!mapboxResult || mapboxResult.isBroadCityOnly) {
      try {
        const geocodeParams = new URLSearchParams({
          longitude: String(lon),
          latitude: String(lat),
          types: 'address,street,neighborhood,locality,place',
          limit: '5',
          language: 'en',
          access_token: MAPBOX_ACCESS_TOKEN
        });
        const response = await fetch(`${GEOCODE_V6_BASE}/reverse?${geocodeParams.toString()}`);
        if (response.ok) {
          const data = await response.json();
          const geocodeResult = pickMostSpecificReverseResult(data.features, lat, lon, fallbackLabel);
          if (geocodeResult && (!mapboxResult || (mapboxResult.isBroadCityOnly && !geocodeResult.isBroadCityOnly))) {
            mapboxResult = geocodeResult;
          }
        }
      } catch (error) {
        console.warn('Mapbox Geocode reverse fallback:', error.message || error);
      }
    }
  }

  if (mapboxResult && !mapboxResult.isBroadCityOnly) {
    return mapboxResult;
  }

  try {
    const result = await getJson(`/places/reverse?lat=${lat}&lon=${lon}`);
    const location = result.location || {};
    const backendHasSpecific = Boolean(location.label && !location.isBroadCityOnly);
    if (backendHasSpecific || !mapboxResult) {
      return {
        ...location,
        label: location.label || fallbackLabel,
        subtitle: location.subtitle || location.label || fallbackLabel,
        latitude: lat,
        longitude: lon,
        lat,
        lon
      };
    }
  } catch (error) {
    if (!mapboxResult) throw error;
    console.warn('Backend reverse geocode fallback:', error.message || error);
  }

  if (mapboxResult.isBroadCityOnly && Number.isFinite(lat) && Number.isFinite(lon)) {
    return {
      ...mapboxResult,
      label: `${mapboxResult.label} (${lat.toFixed(4)}, ${lon.toFixed(4)})`
    };
  }
  return mapboxResult;
}
