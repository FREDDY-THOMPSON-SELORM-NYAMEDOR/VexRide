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

export function formatSpecificPlaceLabel(name, contextParts = []) {
  const primary = String(name || '').trim();
  const context = dedupeParts(contextParts).filter(
    (part) => part.toLowerCase() !== primary.toLowerCase() && part.toLowerCase() !== 'ghana'
  );
  if (!primary) return context.join(', ');
  const conciseContext = context.slice(0, 2);
  return conciseContext.length ? `${primary}, ${conciseContext.join(', ')}` : primary;
}

export function normalizeMapboxSuggestion(suggestion) {
  const title = suggestion.name_preferred || suggestion.name || suggestion.address || '';
  const street = suggestion.address || suggestion.context?.street?.name || '';
  const neighborhood = suggestion.context?.neighborhood?.name || suggestion.context?.locality?.name || '';
  const city = suggestion.context?.place?.name || suggestion.context?.district?.name || '';
  const region = suggestion.context?.region?.name || '';

  const subtitleParts = dedupeParts([
    street && street.toLowerCase() !== title.toLowerCase() ? street : '',
    neighborhood,
    city,
    !neighborhood && !street ? region : ''
  ]).filter((part) => part.toLowerCase() !== title.toLowerCase());

  const subtitle = subtitleParts.join(', ')
    || String(suggestion.place_formatted || '').replace(/,\s*Ghana$/i, '').trim()
    || 'Ghana';

  return {
    id: `mbx:${suggestion.mapbox_id}`,
    mapboxId: suggestion.mapbox_id,
    source: 'mapbox',
    title: title || subtitle,
    label: formatSpecificPlaceLabel(title, [street, neighborhood, city]),
    subtitle,
    category: formatCategoryBadge(suggestion),
    featureType: suggestion.feature_type || 'poi',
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

  const title = segments[0] || rawLabel || 'Pinned location';
  const remaining = dedupeParts(segments.slice(1));
  const conciseSubtitle = remaining.slice(0, 3).join(', ') || String(place?.subtitle || '').trim();
  const specificLabel = formatSpecificPlaceLabel(title, remaining.slice(0, 2));

  return {
    id: String(place?.id ?? `${title}:${place?.latitude},${place?.longitude}`),
    source: 'backend',
    title,
    label: specificLabel || rawLabel,
    subtitle: conciseSubtitle || 'Ghana',
    category: remaining.length >= 2 ? 'Area' : 'Location',
    featureType: 'place',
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

export async function searchSpecificPlaces(query, { proximity, sessionToken, signal } = {}) {
  const trimmed = String(query || '').trim();
  if (trimmed.length < 2) return [];

  const proximityCoord = toMapCoordinate(proximity) || DEFAULT_MAP_CENTER;

  if (MAPBOX_ACCESS_TOKEN) {
    try {
      const params = new URLSearchParams({
        q: trimmed,
        access_token: MAPBOX_ACCESS_TOKEN,
        session_token: sessionToken || createSearchSessionToken(),
        country: 'GH',
        language: 'en',
        limit: '7',
        types: 'poi,address,street,neighborhood,locality,place',
        proximity: `${proximityCoord[0]},${proximityCoord[1]}`
      });
      const response = await fetch(`${SEARCHBOX_BASE}/suggest?${params.toString()}`, { signal });
      if (response.ok) {
        const data = await response.json();
        const suggestions = (data.suggestions || [])
          .filter((item) => item?.mapbox_id && (item.name || item.name_preferred || item.address))
          .map(normalizeMapboxSuggestion);
        if (suggestions.length > 0) {
          return dedupeSuggestions(suggestions);
        }
      }
    } catch (error) {
      if (error?.name === 'AbortError') throw error;
      console.warn('Mapbox Search Box suggest fallback:', error.message || error);
    }
  }

  const backendResult = await getJson(`/places/search?q=${encodeURIComponent(trimmed)}`);
  const normalized = (backendResult.locations || []).map(normalizeFallbackPlace);
  return dedupeSuggestions(normalized);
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

        if (Number.isFinite(latitude) && Number.isFinite(longitude)) {
          return {
            ...place,
            title,
            label: formatSpecificPlaceLabel(title, [street, neighborhood, city]),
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

export async function reverseSpecificPlace(latitude, longitude) {
  const lat = Number(latitude);
  const lon = Number(longitude);
  const fallbackLabel = `Pinned spot (${lat.toFixed(5)}, ${lon.toFixed(5)})`;

  if (MAPBOX_ACCESS_TOKEN && Number.isFinite(lat) && Number.isFinite(lon)) {
    try {
      const params = new URLSearchParams({
        longitude: String(lon),
        latitude: String(lat),
        types: 'address,street,neighborhood,locality,place',
        limit: '1',
        language: 'en',
        access_token: MAPBOX_ACCESS_TOKEN
      });
      const response = await fetch(`${GEOCODE_V6_BASE}/reverse?${params.toString()}`);
      if (response.ok) {
        const data = await response.json();
        const feature = data.features?.[0];
        const props = feature?.properties;
        if (props) {
          const primary = props.name_preferred || props.name || '';
          const neighborhood = props.context?.neighborhood?.name || props.context?.locality?.name || '';
          const city = props.context?.place?.name || props.context?.district?.name || null;
          const region = props.context?.region?.name || null;
          const country = props.context?.country?.name || 'Ghana';
          const label = formatSpecificPlaceLabel(primary, [neighborhood, city]) || props.full_address || fallbackLabel;
          return {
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
      }
    } catch (error) {
      console.warn('Mapbox reverse geocode fallback:', error.message || error);
    }
  }

  const result = await getJson(`/places/reverse?lat=${lat}&lon=${lon}`);
  const location = result.location || {};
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
