const { test } = require('node:test');
const assert = require('node:assert/strict');
const { formatNominatimPlace, sortBySpecificity } = require('../src/utils/places');

test('reverse geocoding in Accra prioritizes street and suburb over bare city', () => {
  const result = formatNominatimPlace({
    place_id: 101,
    category: 'highway',
    type: 'residential',
    addresstype: 'road',
    name: 'Boundary Road',
    lat: '5.6355',
    lon: '-0.1568',
    display_name: 'Boundary Road, East Legon, Ayawaso West Municipal, Greater Accra Region, Ghana',
    address: {
      road: 'Boundary Road',
      suburb: 'East Legon',
      city_district: 'Ayawaso West Municipal',
      city: 'Accra',
      state: 'Greater Accra Region',
      country: 'Ghana'
    }
  }, { lat: 5.6355, lon: -0.1568, isReverse: true });

  assert.equal(result.label, 'Boundary Road, East Legon, Accra');
  assert.equal(result.featureType, 'street');
  assert.equal(result.isBroadCityOnly, false);
});

test('reverse geocoding for a POI in Accra includes the landmark name and area', () => {
  const result = formatNominatimPlace({
    place_id: 102,
    category: 'shop',
    type: 'mall',
    name: 'Accra Mall',
    lat: '5.6224',
    lon: '-0.1731',
    display_name: 'Accra Mall, Spintex Road, Tetteh Quarshie, Accra, Ghana',
    address: {
      shop: 'Accra Mall',
      road: 'Spintex Road',
      neighbourhood: 'Tetteh Quarshie',
      city: 'Accra',
      state: 'Greater Accra Region',
      country: 'Ghana'
    }
  }, { lat: 5.6224, lon: -0.1731, isReverse: true });

  assert.equal(result.title, 'Accra Mall');
  assert.equal(result.label, 'Accra Mall, Spintex Road, Tetteh Quarshie');
  assert.equal(result.featureType, 'poi');
  assert.equal(result.isBroadCityOnly, false);
});

test('reverse geocoding without street or neighborhood includes coordinates instead of bare Accra', () => {
  const result = formatNominatimPlace({
    place_id: 103,
    category: 'boundary',
    type: 'administrative',
    addresstype: 'city',
    name: 'Accra',
    lat: '5.6037',
    lon: '-0.1870',
    display_name: 'Accra, Greater Accra Region, Ghana',
    address: {
      city: 'Accra',
      state: 'Greater Accra Region',
      country: 'Ghana'
    }
  }, { lat: 5.6037, lon: -0.1870, isReverse: true });

  assert.equal(result.isBroadCityOnly, true);
  assert.equal(result.label, 'Accra (5.6037, -0.1870)');
});

test('search sorting puts landmarks, streets, and neighborhoods ahead of bare city results', () => {
  const cityPlace = formatNominatimPlace({
    place_id: 1,
    category: 'boundary',
    type: 'administrative',
    addresstype: 'city',
    name: 'Accra',
    lat: '5.6037',
    lon: '-0.1870',
    display_name: 'Accra, Greater Accra Region, Ghana',
    address: { city: 'Accra', state: 'Greater Accra Region', country: 'Ghana' }
  });
  const streetPlace = formatNominatimPlace({
    place_id: 2,
    category: 'highway',
    type: 'primary',
    addresstype: 'road',
    name: 'Oxford Street',
    lat: '5.556',
    lon: '-0.182',
    display_name: 'Oxford Street, Osu, Accra, Ghana',
    address: { road: 'Oxford Street', suburb: 'Osu', city: 'Accra', country: 'Ghana' }
  });
  const poiPlace = formatNominatimPlace({
    place_id: 3,
    category: 'amenity',
    type: 'university',
    name: 'University of Ghana',
    lat: '5.6505',
    lon: '-0.1862',
    display_name: 'University of Ghana, Legon, Accra, Ghana',
    address: { amenity: 'University of Ghana', suburb: 'Legon', city: 'Accra', country: 'Ghana' }
  });

  const sorted = sortBySpecificity([cityPlace, streetPlace, poiPlace]);
  assert.deepEqual(sorted.map((item) => item.id), [3, 2, 1]);
});
