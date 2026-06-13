/**
 * @module maps
 * @description Google Maps JavaScript API + Places API wrapper.
 * Finds nearby grocery stores and renders them on a map modal.
 * Gracefully degrades if Google Maps API key is not provided.
 */

'use strict';

import { getApiKeys } from '../utils/storage.js';

let _mapsLoaded = false;
let _loadPromise = null;

// ─── API Loader ───────────────────────────────────────────────────────────────

/**
 * Dynamically loads the Google Maps JavaScript API.
 * @returns {Promise<boolean>} True if loaded successfully
 */
export async function loadMapsAPI() {
  const keys = getApiKeys();
  if (!keys.maps) return false;
  if (_mapsLoaded) return true;
  if (_loadPromise) return _loadPromise;

  _loadPromise = new Promise((resolve) => {
    if (window.google?.maps) {
      _mapsLoaded = true;
      resolve(true);
      return;
    }

    const script = document.createElement('script');
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(keys.maps)}&libraries=places&loading=async`;
    script.async = true;
    script.defer = true;
    script.onload = () => {
      _mapsLoaded = true;
      resolve(true);
    };
    script.onerror = () => {
      _loadPromise = null;
      resolve(false);
    };
    document.head.appendChild(script);
  });

  return _loadPromise;
}

// ─── Geolocation ──────────────────────────────────────────────────────────────

/**
 * Gets the user's current geolocation.
 * @returns {Promise<{lat: number, lng: number}>}
 * @throws {Error} If geolocation is denied or unavailable
 */
export function getUserLocation() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('GEOLOCATION_UNSUPPORTED'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      (err) => {
        const messages = {
          1: 'PERMISSION_DENIED',
          2: 'POSITION_UNAVAILABLE',
          3: 'TIMEOUT',
        };
        reject(new Error(messages[err.code] ?? 'GEOLOCATION_ERROR'));
      },
      { timeout: 10000, maximumAge: 300000 },
    );
  });
}

// ─── Places Search ────────────────────────────────────────────────────────────

/**
 * Searches for nearby grocery stores using Google Places API.
 * @param {{lat: number, lng: number}} location - Center coordinates
 * @param {number} [radiusMeters=2000] - Search radius in meters
 * @returns {Promise<Array<Object>>} Array of nearby places
 */
export function findNearbyGroceryStores(location, radiusMeters = 2000) {
  return new Promise((resolve, reject) => {
    if (!window.google?.maps?.places) {
      reject(new Error('MAPS_NOT_LOADED'));
      return;
    }

    // Use a temporary hidden div for the PlacesService (required by API)
    const tempDiv = document.createElement('div');
    const service = new window.google.maps.places.PlacesService(tempDiv);

    const request = {
      location: new window.google.maps.LatLng(location.lat, location.lng),
      radius: radiusMeters,
      type: 'grocery_or_supermarket',
      keyword: 'grocery supermarket food store',
    };

    service.nearbySearch(request, (results, status) => {
      if (status === window.google.maps.places.PlacesServiceStatus.OK) {
        resolve(results.slice(0, 10)); // Limit to 10 results
      } else if (status === window.google.maps.places.PlacesServiceStatus.ZERO_RESULTS) {
        resolve([]);
      } else {
        reject(new Error(`PLACES_API_ERROR: ${status}`));
      }
    });
  });
}

// ─── Map Rendering ────────────────────────────────────────────────────────────

/**
 * Renders a Google Map with grocery store markers in the given container.
 * @param {HTMLElement} container - The map div element
 * @param {{lat: number, lng: number}} userLocation - User's coordinates
 * @param {Array<Object>} stores - Array of Places API results
 * @returns {google.maps.Map} The created map instance
 */
export function renderStoreMap(container, userLocation, stores) {
  const mapInstance = new window.google.maps.Map(container, {
    center: userLocation,
    zoom: 14,
    mapTypeId: 'roadmap',
    styles: getDarkMapStyles(),
    disableDefaultUI: false,
    zoomControl: true,
    streetViewControl: false,
    fullscreenControl: true,
  });

  // User location marker (blue pin)
  new window.google.maps.Marker({
    position: userLocation,
    map: mapInstance,
    title: 'Your Location',
    icon: {
      path: window.google.maps.SymbolPath.CIRCLE,
      scale: 10,
      fillColor: '#4ADE80',
      fillOpacity: 1,
      strokeColor: '#ffffff',
      strokeWeight: 2,
    },
  });

  const infoWindow = new window.google.maps.InfoWindow();

  // Store markers
  stores.forEach((store, index) => {
    if (!store.geometry?.location) return;

    const marker = new window.google.maps.Marker({
      position: store.geometry.location,
      map: mapInstance,
      title: store.name,
      label: {
        text: String(index + 1),
        color: '#ffffff',
        fontSize: '12px',
        fontWeight: 'bold',
      },
      icon: {
        path: window.google.maps.SymbolPath.BACKWARD_CLOSED_ARROW,
        scale: 8,
        fillColor: '#FB923C',
        fillOpacity: 1,
        strokeColor: '#ffffff',
        strokeWeight: 1,
      },
    });

    marker.addListener('click', () => {
      const rating = store.rating ? `⭐ ${store.rating} (${store.user_ratings_total ?? 0} reviews)` : '';
      const openNow = store.opening_hours?.open_now === true ? '🟢 Open Now' :
                      store.opening_hours?.open_now === false ? '🔴 Closed' : '';
      infoWindow.setContent(`
        <div style="font-family: Inter, sans-serif; padding: 4px; max-width: 200px;">
          <strong>${store.name}</strong><br>
          <span style="font-size:12px; color:#666;">${store.vicinity ?? ''}</span><br>
          ${rating ? `<span style="font-size:12px;">${rating}</span><br>` : ''}
          ${openNow ? `<span style="font-size:12px;">${openNow}</span>` : ''}
        </div>
      `);
      infoWindow.open(mapInstance, marker);
    });
  });

  return mapInstance;
}

// ─── Map Styles ───────────────────────────────────────────────────────────────

/** @returns {Array} Google Maps dark style configuration */
function getDarkMapStyles() {
  return [
    { elementType: 'geometry', stylers: [{ color: '#1e2235' }] },
    { elementType: 'labels.text.stroke', stylers: [{ color: '#1e2235' }] },
    { elementType: 'labels.text.fill', stylers: [{ color: '#746855' }] },
    { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#2a2f45' }] },
    { featureType: 'road', elementType: 'labels.text.fill', stylers: [{ color: '#9ca5b3' }] },
    { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#17263c' }] },
    { featureType: 'water', elementType: 'labels.text.fill', stylers: [{ color: '#515c6d' }] },
    { featureType: 'poi', elementType: 'labels', stylers: [{ visibility: 'off' }] },
    { featureType: 'transit', elementType: 'labels', stylers: [{ visibility: 'off' }] },
  ];
}

/**
 * Returns true if Google Maps key is configured.
 * @returns {boolean}
 */
export function isMapsAvailable() {
  return Boolean(getApiKeys().maps);
}
