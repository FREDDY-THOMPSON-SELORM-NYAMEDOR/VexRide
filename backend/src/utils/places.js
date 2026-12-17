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

function isNonSpecificPlaceName(value, { city, region, country } = {}) {
  const clean = String(value || '').trim().toLowerCase();
  if (!clean) return true;
  if (clean === 'ghana') return true;
  if (country && clean === String(country).trim().toLowerCase()) return true;
  if (region && clean === String(region).trim().toLowerCase()) return true;
  if (city && clean === String(city).trim().toLowerCase()) return true;
  return false;
}

function classifyNominatimFeature(place, address) {
  const category = String(place?.category || '').toLowerCase();
  const type = String(place?.type || '').toLowerCase();
  const addressType = String(place?.addresstype || '').toLowerCase();

  if (
    ['amenity', 'shop', 'building', 'leisure', 'tourism', 'office', 'craft', 'healthcare', 'historic', 'railway', 'aeroway', 'public_transport'].includes(category)
    || address.amenity || address.shop || address.building || address.leisure || address.tourism || address.office
  ) {
    return 'poi';
  }
  if (address.house_number && (address.road || address.pedestrian || address.footway)) {
    return 'address';
  }
  if (category === 'highway' || addressType === 'road' || ['residential', 'tertiary', 'secondary', 'primary', 'trunk', 'unclassified', 'service', 'road'].includes(type)) {
    return 'street';
  }
  if (['neighbourhood', 'suburb', 'quarter', 'residential', 'hamlet', 'village', 'allotments'].includes(addressType)
    || ['neighbourhood', 'suburb', 'quarter', 'village'].includes(type)) {
    return 'neighborhood';
  }
  if (['city_district', 'borough', 'town'].includes(addressType) || ['city_district', 'borough'].includes(type)) {
    return 'locality';
  }
  if (['city', 'municipality', 'county', 'state', 'region', 'country', 'administrative'].includes(addressType)
    || ['city', 'administrative', 'state', 'country'].includes(type)) {
    return 'place';
  }
  if (address.road || address.pedestrian || address.footway) return 'street';
  if (address.neighbourhood || address.suburb || address.quarter || address.residential || address.village) return 'neighborhood';
  return 'place';
}

function formatNominatimPlace(place, { lat, lon, isReverse = false } = {}) {
  const address = place?.address || {};
  const country = address.country || 'Ghana';
  const region = address.state || address.region || '';
  const city = address.city || address.town || address.municipality || address.county || '';
  const area = address.neighbourhood
    || address.suburb
    || address.quarter
    || address.residential
    || address.village
    || address.hamlet
    || address.city_district
    || '';
  const road = address.road || address.pedestrian || address.footway || address.path || '';
  const houseRoad = [address.house_number, road].filter(Boolean).join(' ').trim();
  const featureType = classifyNominatimFeature(place, address);
  const poiName = address.amenity
    || address.shop
    || address.building
    || address.leisure
    || address.tourism
    || address.office
    || (featureType !== 'place' && place?.name && !isNonSpecificPlaceName(place.name, { city, region, country })
      ? String(place.name).trim()
      : '');
  const specificPrimary = poiName || houseRoad || road || area;
  const title = specificPrimary || city || region || String(place?.display_name || '').split(',')[0]?.trim() || 'Pinned location';

  const contextParts = dedupeParts([
    houseRoad && houseRoad.toLowerCase() !== title.toLowerCase() ? houseRoad : '',
    road && road.toLowerCase() !== title.toLowerCase() ? road : '',
    area && area.toLowerCase() !== title.toLowerCase() ? area : '',
    city && city.toLowerCase() !== title.toLowerCase() ? city : '',
    !area && !road && region && region.toLowerCase() !== title.toLowerCase() ? region : ''
  ]).filter((part) => part.toLowerCase() !== 'ghana');

  const conciseParts = dedupeParts([title, ...contextParts]).slice(0, 3);
  let label = conciseParts.join(', ');

  const parsedLat = Number.isFinite(Number(lat)) ? Number(lat) : Number(place?.lat);
  const parsedLon = Number.isFinite(Number(lon)) ? Number(lon) : Number(place?.lon);
  const hasSpecificDetail = Boolean(poiName || houseRoad || road || (area && area.toLowerCase() !== city.toLowerCase()));

  if (isReverse && !hasSpecificDetail && Number.isFinite(parsedLat) && Number.isFinite(parsedLon)) {
    const areaBase = city || region || label || 'Pinned spot';
    label = `${areaBase} (${parsedLat.toFixed(4)}, ${parsedLon.toFixed(4)})`;
  }

  const subtitle = contextParts.join(', ')
    || (region && region.toLowerCase() !== title.toLowerCase() ? region : '')
    || String(place?.display_name || '').replace(/,\s*Ghana$/i, '').trim()
    || 'Ghana';

  const categoryLabels = {
    poi: 'Place',
    address: 'Address',
    street: 'Street',
    neighborhood: 'Area',
    locality: 'Locality',
    place: 'City'
  };

  return {
    id: place?.place_id,
    title,
    label: label || String(place?.display_name || '').trim() || 'Pinned location',
    subtitle,
    category: categoryLabels[featureType] || 'Location',
    featureType,
    isBroadCityOnly: !hasSpecificDetail && featureType === 'place',
    latitude: parsedLat,
    longitude: parsedLon,
    lat: parsedLat,
    lon: parsedLon,
    city: city || null,
    region: region || null,
    country
  };
}

const SPECIFICITY_ORDER = {
  poi: 0,
  address: 1,
  street: 2,
  neighborhood: 3,
  locality: 4,
  place: 5
};

function sortBySpecificity(places) {
  return places.slice().sort((first, second) => {
    const firstRank = SPECIFICITY_ORDER[first?.featureType] ?? 5;
    const secondRank = SPECIFICITY_ORDER[second?.featureType] ?? 5;
    return firstRank - secondRank;
  });
}

module.exports = {
  formatNominatimPlace,
  sortBySpecificity
};
