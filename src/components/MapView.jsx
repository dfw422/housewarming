import { useEffect, useRef } from 'react';
import mapboxgl from 'mapbox-gl';

const MAP_STYLE = 'mapbox://styles/downforwhatever/cmlndod4j000h01qn3d7f9awg';

function MapView({ properties, stress, onSelectProperty }) {
  const mapContainerRef = useRef(null);
  const mapRef = useRef(null);
  const markersRef = useRef([]);
  const onSelectPropertyRef = useRef(onSelectProperty);

  useEffect(() => {
    onSelectPropertyRef.current = onSelectProperty;
  }, [onSelectProperty]);

  useEffect(() => {
    const token = import.meta.env.VITE_MAPBOX_TOKEN;

    if (!token) {
      console.error('Missing VITE_MAPBOX_TOKEN environment variable.');
      return undefined;
    }

    mapboxgl.accessToken = token;

    const map = new mapboxgl.Map({
      container: mapContainerRef.current,
      style: MAP_STYLE,
      center: [-98.5795, 39.8283],
      zoom: 3.5,
      attributionControl: false,
    });

    map.addControl(new mapboxgl.NavigationControl(), 'top-right');
    mapRef.current = map;

    return () => {
      markersRef.current.forEach((marker) => marker.remove());
      markersRef.current = [];

      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) {
      return;
    }

    markersRef.current.forEach((marker) => marker.remove());
    markersRef.current = [];

    properties.forEach((property) => {
      const markerElement = document.createElement('button');
      markerElement.className = 'property-marker';
      markerElement.type = 'button';
      markerElement.setAttribute('aria-label', `Open ${property.name}`);
      markerElement.addEventListener('click', () => {
        if (onSelectPropertyRef.current) {
          onSelectPropertyRef.current(property.id);
        }
      });

      const marker = new mapboxgl.Marker({ element: markerElement })
        .setLngLat([property.lng, property.lat])
        .addTo(map);

      markersRef.current.push(marker);
    });
  }, [properties, stress]);

  return (
    <main className="map-panel">
      <div ref={mapContainerRef} className="map-container" />
      <div className="map-watermark" aria-hidden="true">
        DFW
      </div>
    </main>
  );
}

export default MapView;
